import { dateLabel } from "@/lib/dates/label";
import { ALLERGY_STATUS_LABELS } from "@/lib/diet/describe";
import { MEAL_LABELS, MEAL_SLOTS, type MealSlot } from "@/lib/diet/labels";
import { formatFloor } from "@/lib/diet/rooms";
import { countSnackByFloor, groupByFloor, sortRoster } from "@/lib/meals/floors";
import { buildKitchenNotices, pickUnconfirmedResidents, type KitchenNotice } from "@/lib/meals/kitchen-notices";
import type { PlatingRosterRow, PlatingSlotInfo } from "@/lib/meals/queries";
import type { DaySummary, MealSummary } from "@/lib/meals/summary";
import type { PdfToneName } from "@/lib/pdf/theme";
import { focusedMealSlots, type MealFocus, type PdfScope, type RosterSort } from "../kitchen-url";

/**
 * 調理指示 PDF の「何を、どの順で、どの向きの紙に出すか」を決める（純関数。react-pdf には依存しない）。
 * 描画（kitchen-pdf-document.tsx）は、このモデルを、そのまま描くだけにする。
 *
 * 用紙の向き: サマリーは縦。配膳一覧は横。ただし、おやつは情報が少ないので、一覧も縦。
 */

export type PageOrientation = "portrait" | "landscape";

// ---------- サマリー ----------

export interface MealCardModel {
  meal: MealSlot;
  /** 「朝食」 */
  title: string;
  /** 「提供 40 食（検食を含む）」 */
  subtitle: string;
  /** 調理数 */
  cook: number;
  /** 「欠食 2 人」。欠食がなければ null */
  cancelledLabel: string | null;
  staples: Array<{ label: string; color: string; count: number }>;
  rice: Array<{
    name: string;
    gramsLabel: string;
    goLabel: string;
    /** 「7,380 ml」。水が未設定の組が混ざるときは、null */
    waterLabel: string | null;
  }>;
  sides: Array<{ name: string; count: number }>;
  soups: Array<{ name: string; count: number }>;
}

export interface SnackCardModel {
  total: number;
  byFloor: Array<{ label: string; count: number }>;
  /** 階ごとの合計が、おやつの合計と合わないときの注意。合うなら null */
  mismatchNote: string | null;
}

export interface SummaryModel {
  /** "columns": 食事を横に並べる（全食・全体）。"single": 1 枚を全幅に出す（個別の食事・おやつ） */
  layout: "columns" | "single";
  meals: MealCardModel[];
  snack: SnackCardModel | null;
  /** 「配膳対象 52 人 ／ アレルギーあり 7 人」 */
  rosterLine: string;
}

// ---------- 配膳・食箋の一覧 ----------

export interface RosterColumn {
  key: string;
  label: string;
  /** 表の幅に対する割合（全列の合計が 1） */
  width: number;
}

export interface TextRun {
  text: string;
  bold?: boolean;
  tone?: "muted" | "danger";
}

export type CellBlock =
  | { type: "text"; runs: TextRun[]; small?: boolean }
  | { type: "badges"; items: Array<{ text: string; tone: PdfToneName }> }
  | { type: "swatch"; text: string; color: string };

export interface RosterCell {
  /** まとめる列の数（欠食・食箋不完全の表示は、主食・副食・汁物の 3 列をまとめる） */
  span: number;
  blocks: CellBlock[];
  /** 食事ごとの違いがある人の、主食の列の左線（画面の roster-slot-diff） */
  diff?: boolean;
}

export interface RosterRowModel {
  key: string;
  tone: "danger" | "warn" | null;
  cells: RosterCell[];
  /**
   * ページをまたいでよい行か。通常は false（利用者の行は、ページをまたがせない）。
   * 1 ページに収まらないほど長い文字（SPLITTABLE_TEXT_CHARS 超）がある行だけ true にする。
   * またがせない設定のまま、ページより高い行を出すと、はみ出した文字が出力されないため。
   */
  splittable: boolean;
}

export interface RosterGroup {
  /** 階の見出し。部屋順では null */
  heading: { label: string; countLabel: string } | null;
  rows: RosterRowModel[];
}

export interface RosterModel {
  kind: "meals" | "snack";
  /** 「本日の配膳・食箋一覧（部屋順）」 */
  heading: string;
  orientation: PageOrientation;
  columns: RosterColumn[];
  groups: RosterGroup[];
  /** 人がいないときの文言。いるなら null */
  emptyMessage: string | null;
}

export interface KitchenPdfModel {
  /** ページ上部の見出し「調理指示 — 2026年12月2日（水）」 */
  title: string;
  /** PDF のメタデータの題名（ブラウザのタブに出る） */
  documentTitle: string;
  fileName: string;
  /** 「全食・部屋順」 */
  viewLabel: string;
  notices: KitchenNotice[];
  summary: SummaryModel;
  rosters: RosterModel[];
}

/**
 * これを超える長さの文字がある行は、ページをまたいでよいことにする。
 * アプリの入力上限（特記 500 字）の行は、横向き A4 の 1 ページに収まるので、またがせない（実際の PDF で確認した）。
 * 上限を超えるのは、DB に直接入れた場合（DB の上限は 1000 字）だけ。
 */
export const SPLITTABLE_TEXT_CHARS = 700;

function longestText(cells: readonly RosterCell[]): number {
  let longest = 0;
  for (const cell of cells) {
    for (const block of cell.blocks) {
      if (block.type === "text") longest = Math.max(longest, block.runs.reduce((n, r) => n + Array.from(r.text).length, 0));
      else if (block.type === "swatch") longest = Math.max(longest, Array.from(block.text).length);
      else longest = Math.max(longest, ...block.items.map((i) => Array.from(i.text).length));
    }
  }
  return longest;
}

function finishRow(key: string, tone: RosterRowModel["tone"], cells: RosterCell[]): RosterRowModel {
  return { key, tone, cells, splittable: longestText(cells) > SPLITTABLE_TEXT_CHARS };
}

// ---------- 列の定義 ----------

const COLUMNS_ALL: readonly RosterColumn[] = [
  { key: "room", label: "部屋", width: 0.07 },
  { key: "name", label: "氏名", width: 0.12 },
  { key: "allergy", label: "アレルギー・制限", width: 0.21 },
  { key: "asa", label: "朝食", width: 0.14 },
  { key: "hiru", label: "昼食", width: 0.14 },
  { key: "yoru", label: "夕食", width: 0.14 },
  { key: "card", label: "食札特記・食具", width: 0.18 },
];

function columnsSingleMeal(): RosterColumn[] {
  return [
    { key: "room", label: "部屋", width: 0.08 },
    { key: "name", label: "氏名", width: 0.13 },
    { key: "allergy", label: "アレルギー・制限", width: 0.21 },
    { key: "staple", label: "主食", width: 0.11 },
    { key: "side", label: "副食", width: 0.11 },
    { key: "soup", label: "汁物", width: 0.1 },
    { key: "cardNote", label: "食札特記", width: 0.16 },
    { key: "utensils", label: "食具", width: 0.1 },
  ];
}

const COLUMNS_SNACK: readonly RosterColumn[] = [
  { key: "room", label: "部屋", width: 0.13 },
  { key: "name", label: "氏名", width: 0.25 },
  { key: "allergy", label: "アレルギー・制限", width: 0.45 },
  { key: "snack", label: "おやつ", width: 0.17 },
];

// ---------- セルの組み立て ----------

const dash: CellBlock = { type: "text", runs: [{ text: "—", tone: "muted" }] };

function text(runs: TextRun[] | string, small = false): CellBlock {
  return { type: "text", runs: typeof runs === "string" ? [{ text: runs }] : runs, small };
}

function roomCell(row: PlatingRosterRow): RosterCell {
  const runs: TextRun[] = [{ text: row.room === null ? "—" : String(row.room), bold: true }];
  if (row.floor !== null) runs.push({ text: `（${formatFloor(row.floor)}）`, tone: "muted" });
  return { span: 1, blocks: [text(runs)] };
}

function nameCell(row: PlatingRosterRow): RosterCell {
  const blocks: CellBlock[] = [text([{ text: row.name }])];
  if (row.hasMealDiff) blocks.push({ type: "badges", items: [{ text: "食事違い", tone: "info" }] });
  return { span: 1, blocks };
}

function allergyCell(row: PlatingRosterRow): RosterCell {
  const items: Array<{ text: string; tone: PdfToneName }> = [];
  if (row.allergyStatus === "present") {
    for (const name of row.allergens) items.push({ text: name, tone: "danger" });
  } else if (row.allergyStatus === "unconfirmed") {
    items.push({ text: `アレルギー${ALLERGY_STATUS_LABELS.unconfirmed}`, tone: "warn" });
  }
  for (const name of row.restrictions) items.push({ text: name, tone: "plain" });

  const blocks: CellBlock[] = [];
  if (items.length > 0) blocks.push({ type: "badges", items });
  else if (row.allergyStatus === "none") blocks.push(dash);
  if (row.allergyNote) blocks.push(text([{ text: row.allergyNote, tone: "muted" }], true));
  return { span: 1, blocks };
}

/** 欠食・食箋不完全・記録なし（これらは、主食〜汁物をまとめて 1 つのセルで示す） */
function slotStatusBlocks(info: PlatingSlotInfo | undefined): CellBlock[] | null {
  if (!info) return [dash];
  if (info.cancelled) return [{ type: "badges", items: [{ text: "欠食", tone: "off" }] }];
  if (info.issue) return [{ type: "badges", items: [{ text: "食箋不完全", tone: "danger" }] }];
  return null;
}

/** 全食ビュー: 1 食を 1 セルに（主食の色見本、その下に「副食 ／ 汁物」） */
function slotCell(info: PlatingSlotInfo | undefined, hasMealDiff: boolean): RosterCell {
  const status = slotStatusBlocks(info);
  if (status) return { span: 1, blocks: status };
  const i = info!;
  return {
    span: 1,
    diff: hasMealDiff,
    blocks: [
      { type: "swatch", text: i.staple, color: i.stapleColor },
      text([{ text: i.side }, { text: ` ／ ${i.soup}`, tone: "muted" }]),
    ],
  };
}

/** 個別ビュー: 主食・副食・汁物を、別々のセルに（3 列ぶん） */
function splitSlotCells(info: PlatingSlotInfo | undefined, hasMealDiff: boolean): RosterCell[] {
  const status = slotStatusBlocks(info);
  if (status) return [{ span: 3, blocks: status }];
  const i = info!;
  return [
    { span: 1, diff: hasMealDiff, blocks: [{ type: "swatch", text: i.staple, color: i.stapleColor }] },
    { span: 1, blocks: [text(i.side)] },
    { span: 1, blocks: [text(i.soup)] },
  ];
}

function cardNoteRuns(row: PlatingRosterRow): TextRun[] {
  return [{ text: row.cardNote ?? "", bold: true, tone: "danger" }];
}

function rowTone(row: PlatingRosterRow): RosterRowModel["tone"] {
  if (row.hasIssue) return "danger";
  if (row.allergyStatus === "unconfirmed") return "warn";
  return null;
}

function buildMealsRow(row: PlatingRosterRow, focus: MealFocus): RosterRowModel {
  const split = focus !== "all";
  const slots = focusedMealSlots(focus);
  const cells: RosterCell[] = [roomCell(row), nameCell(row), allergyCell(row)];

  for (const slot of slots) {
    if (split) cells.push(...splitSlotCells(row.meals[slot], row.hasMealDiff));
    else cells.push(slotCell(row.meals[slot], row.hasMealDiff));
  }

  if (split) {
    cells.push({ span: 1, blocks: [row.cardNote ? text(cardNoteRuns(row)) : dash] });
    cells.push({ span: 1, blocks: [row.utensils.length > 0 ? text(row.utensils.join("・")) : dash] });
  } else {
    const blocks: CellBlock[] = [];
    if (row.cardNote) blocks.push(text(cardNoteRuns(row), true));
    if (row.utensils.length > 0) blocks.push(text([{ text: row.utensils.join("・"), tone: "muted" }], true));
    cells.push({ span: 1, blocks: blocks.length > 0 ? blocks : [dash] });
  }

  return finishRow(row.residentId, rowTone(row), cells);
}

function buildSnackRow(row: PlatingRosterRow): RosterRowModel {
  return finishRow(row.residentId, rowTone(row), [
    roomCell(row),
    nameCell(row),
    allergyCell(row),
    {
      span: 1,
      blocks: [row.snack ? { type: "badges", items: [{ text: "あり", tone: "ok" }] } : text([{ text: "なし", tone: "muted" }])],
    },
  ]);
}

// ---------- 一覧の組み立て ----------

function floorLabel(floor: number | null): string {
  return floor === null ? "階なし" : formatFloor(floor);
}

function buildGroups(
  roster: readonly PlatingRosterRow[],
  sort: RosterSort,
  toRow: (row: PlatingRosterRow) => RosterRowModel,
): RosterGroup[] {
  if (roster.length === 0) return [];
  if (sort === "floor") {
    return groupByFloor(roster).map((g) => ({
      heading: { label: floorLabel(g.floor), countLabel: `（${g.rows.length} 人）` },
      rows: g.rows.map(toRow),
    }));
  }
  return [{ heading: null, rows: sortRoster(roster, "room").map(toRow) }];
}

function sortLabel(sort: RosterSort): string {
  return sort === "floor" ? "階別" : "部屋順";
}

const EMPTY_MESSAGE = "この日の配膳対象者はいません。";

function buildMealsRoster(
  roster: readonly PlatingRosterRow[],
  focus: MealFocus,
  sort: RosterSort,
  heading: string,
): RosterModel {
  return {
    kind: "meals",
    heading,
    orientation: "landscape",
    columns: focus === "all" ? [...COLUMNS_ALL] : columnsSingleMeal(),
    groups: buildGroups(roster, sort, (r) => buildMealsRow(r, focus)),
    emptyMessage: roster.length === 0 ? EMPTY_MESSAGE : null,
  };
}

function buildSnackRoster(roster: readonly PlatingRosterRow[], sort: RosterSort, heading: string): RosterModel {
  return {
    kind: "snack",
    heading,
    orientation: "portrait",
    columns: [...COLUMNS_SNACK],
    groups: buildGroups(roster, sort, buildSnackRow),
    emptyMessage: roster.length === 0 ? EMPTY_MESSAGE : null,
  };
}

// ---------- サマリーの組み立て ----------

const fmt = (n: number) => n.toLocaleString("ja-JP");

function buildMealCard(meal: MealSlot, m: MealSummary): MealCardModel {
  return {
    meal,
    title: `${MEAL_LABELS[meal]}食`,
    subtitle: `提供 ${m.served} 食（検食を含む）`,
    cook: m.cook,
    cancelledLabel: m.cancelled > 0 ? `欠食 ${m.cancelled} 人` : null,
    staples: m.staples.map((s) => ({ label: s.label, color: s.color, count: s.count })),
    rice: m.rice.map((r) => ({
      name: r.cookingName,
      gramsLabel: `${fmt(r.grams)} g`,
      goLabel: `（約 ${r.go} 合）`,
      // 水が未設定なら null（文書側で「未設定」と出す。0 ml とは書かない）
      waterLabel: r.waterMl !== null ? `${fmt(r.waterMl)} ml` : null,
    })),
    sides: m.sides.map((s) => ({ name: s.name, count: s.count })),
    soups: m.soups.map((s) => ({ name: s.name, count: s.count })),
  };
}

function buildSnackCard(day: DaySummary, roster: readonly PlatingRosterRow[]): SnackCardModel {
  const byFloor = countSnackByFloor(roster);
  const sum = byFloor.reduce((acc, f) => acc + f.count, 0);
  return {
    total: day.snack,
    byFloor: byFloor.map((f) => ({ label: floorLabel(f.floor), count: f.count })),
    mismatchNote: sum !== day.snack ? `※ 階ごとの合計（${sum} 食）が、おやつの合計（${day.snack} 食）と合いません。` : null,
  };
}

// ---------- 全体 ----------

export interface KitchenPdfInput {
  date: string;
  /** 今日（JST） */
  today: string;
  focus: MealFocus;
  sort: RosterSort;
  scope: PdfScope;
  day: DaySummary;
  roster: readonly PlatingRosterRow[];
  /** 書類の名前（見出し・ファイル名）。省略は「調理指示」。介護施設の画面では「調理計画」 */
  documentName?: string;
}

function viewName(focus: MealFocus, scope: PdfScope): string {
  if (scope === "all") return "全体（全食・おやつ）";
  if (focus === "all") return "全食";
  if (focus === "snack") return "おやつ";
  return `${MEAL_LABELS[focus]}食`;
}

function fileSuffix(focus: MealFocus, scope: PdfScope): string {
  if (scope === "all") return "_全体";
  if (focus === "all") return "";
  if (focus === "snack") return "_おやつ";
  return `_${MEAL_LABELS[focus]}食`;
}

/** サマリーを 1 ページに収めるため、注意に氏名を出す人数の上限（超えた分は「ほか N 人」） */
export const PDF_UNCONFIRMED_MAX = 10;

export function buildKitchenPdfModel(input: KitchenPdfInput): KitchenPdfModel {
  const { date, today, focus, sort, scope, day, roster, documentName = "調理指示" } = input;
  const full = scope === "all";
  const view = viewName(focus, scope);

  // 表示する食事。全体のときは、朝・昼・夕すべて
  const visibleMeals: readonly MealSlot[] = full ? MEAL_SLOTS : focusedMealSlots(focus);
  const issues = Math.max(0, ...visibleMeals.map((m) => day.meals[m].issues));
  const allergyCount = roster.filter((r) => r.allergyStatus === "present").length;
  const unconfirmed = pickUnconfirmedResidents(roster);

  const showSnack = full || focus === "snack";
  const summary: SummaryModel = {
    layout: full || focus === "all" ? "columns" : "single",
    meals: visibleMeals.map((m) => buildMealCard(m, day.meals[m])),
    snack: showSnack ? buildSnackCard(day, roster) : null,
    rosterLine: `配膳対象 ${roster.length} 人 ／ アレルギーあり ${allergyCount} 人`,
  };

  const sortName = sortLabel(sort);
  const rosters: RosterModel[] = [];
  if (full) {
    rosters.push(buildMealsRoster(roster, "all", sort, `本日の配膳・食箋一覧 — 全食（${sortName}）`));
    rosters.push(buildSnackRoster(roster, sort, `本日の配膳・食箋一覧 — おやつ（${sortName}）`));
  } else if (focus === "snack") {
    rosters.push(buildSnackRoster(roster, sort, `本日の配膳・食箋一覧（${sortName}）`));
  } else {
    rosters.push(buildMealsRoster(roster, focus, sort, `本日の配膳・食箋一覧（${sortName}）`));
  }

  return {
    title: `${documentName} — ${dateLabel(date)}`,
    documentTitle: `${documentName} ${date}（${view}・${sortName}）`,
    fileName: `${documentName}_${date}${fileSuffix(focus, scope)}.pdf`,
    viewLabel: `${view}・${sortName}`,
    notices: buildKitchenNotices({ date, today, issues, unconfirmed, maxListed: PDF_UNCONFIRMED_MAX }),
    summary,
    rosters,
  };
}
