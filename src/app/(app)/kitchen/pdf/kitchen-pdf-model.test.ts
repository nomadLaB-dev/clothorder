import { describe, expect, it } from "vitest";
import type { PlatingRosterRow } from "@/lib/meals/queries";
import type { DaySummary } from "@/lib/meals/summary";
import type { MealFocus, PdfScope, RosterSort } from "../kitchen-url";
import { day, meal, row, slot } from "./kitchen-pdf-fixtures";
import { buildKitchenPdfModel, SPLITTABLE_TEXT_CHARS, type KitchenPdfModel, type RosterModel } from "./kitchen-pdf-model";

const roster: PlatingRosterRow[] = [
  row("a", "二階の人", 2, 201),
  row("b", "一階の人", 1, 101),
  row("c", "階なしの人", null, null, { snack: false }),
  row("d", "一階の人２", 1, 102),
];

function build(
  focus: MealFocus,
  opts: { sort?: RosterSort; scope?: PdfScope; roster?: PlatingRosterRow[]; day?: DaySummary; date?: string; today?: string } = {},
): KitchenPdfModel {
  return buildKitchenPdfModel({
    date: opts.date ?? "2026-12-02",
    today: opts.today ?? "2026-12-02",
    focus,
    sort: opts.sort ?? "room",
    scope: opts.scope ?? "view",
    day: opts.day ?? day(),
    roster: opts.roster ?? roster,
  });
}

const labels = (r: RosterModel) => r.columns.map((c) => c.label);

describe("用紙の向きと、ページの構成", () => {
  it("全食: サマリー（縦・3 食を横並び）→ 配膳一覧（横）", () => {
    const m = build("all");
    expect(m.summary.layout).toBe("columns");
    expect(m.summary.meals.map((c) => c.meal)).toEqual(["asa", "hiru", "yoru"]);
    expect(m.summary.snack).toBeNull();
    expect(m.rosters).toHaveLength(1);
    expect(m.rosters[0]).toMatchObject({ kind: "meals", orientation: "landscape" });
  });

  it("朝・昼・夕の個別: その食事だけを全幅で → 配膳一覧（横）", () => {
    for (const focus of ["asa", "hiru", "yoru"] as const) {
      const m = build(focus);
      expect(m.summary.layout, focus).toBe("single");
      expect(m.summary.meals.map((c) => c.meal), focus).toEqual([focus]);
      expect(m.rosters[0].orientation, focus).toBe("landscape");
    }
  });

  it("おやつ: おやつだけのサマリー（縦）→ 配膳一覧も縦", () => {
    const m = build("snack");
    expect(m.summary.layout).toBe("single");
    expect(m.summary.meals).toEqual([]);
    expect(m.summary.snack).not.toBeNull();
    expect(m.rosters).toHaveLength(1);
    expect(m.rosters[0]).toMatchObject({ kind: "snack", orientation: "portrait" });
  });

  it("全体（scope=all）: 食事の指定にかかわらず、全食とおやつを出す。一覧は、全食（横）→ おやつ（縦）", () => {
    for (const focus of ["all", "hiru", "snack"] as const) {
      const m = build(focus, { scope: "all" });
      expect(m.summary.layout, focus).toBe("columns");
      expect(m.summary.meals.map((c) => c.meal), focus).toEqual(["asa", "hiru", "yoru"]);
      expect(m.summary.snack, focus).not.toBeNull();
      expect(m.rosters.map((r) => [r.kind, r.orientation]), focus).toEqual([
        ["meals", "landscape"],
        ["snack", "portrait"],
      ]);
      expect(labels(m.rosters[0]), focus).toContain("朝食");
    }
  });
});

describe("配膳一覧の列", () => {
  it("画面の見出しと同じ列を、同じ順で出す", () => {
    expect(labels(build("all").rosters[0])).toEqual([
      "部屋", "氏名", "アレルギー・制限", "朝食", "昼食", "夕食", "食札特記・食具",
    ]);
    expect(labels(build("hiru").rosters[0])).toEqual([
      "部屋", "氏名", "アレルギー・制限", "主食", "副食", "汁物", "食札特記", "食具",
    ]);
    // おやつは、食札も食具も使わない
    expect(labels(build("snack").rosters[0])).toEqual(["部屋", "氏名", "アレルギー・制限", "おやつ"]);
  });

  it("列の幅の割合は、どのビューでも、合計が 1（表が、用紙の幅に収まる）", () => {
    for (const focus of ["all", "asa", "hiru", "yoru", "snack"] as const) {
      for (const scope of ["view", "all"] as const) {
        for (const r of build(focus, { scope }).rosters) {
          const total = r.columns.reduce((sum, c) => sum + c.width, 0);
          expect(total, `${focus}/${scope}/${r.kind}`).toBeCloseTo(1, 10);
          for (const c of r.columns) expect(c.width).toBeGreaterThan(0);
        }
      }
    }
  });

  it("どの行も、セルの span の合計が、列の数と同じ（欠食・食箋不完全・記録なしの行でも）", () => {
    const tricky: PlatingRosterRow[] = [
      ...roster,
      row("x", "欠食の人", 1, 103, { meals: { asa: slot("asa", { cancelled: true }), hiru: slot("hiru"), yoru: undefined } }),
      row("y", "不完全の人", 1, 104, { hasIssue: true, meals: { asa: slot("asa", { issue: "no_profile" }) } }),
      row("z", "記録のない人", 1, 105, { meals: {} }),
    ];
    for (const focus of ["all", "asa", "hiru", "yoru", "snack"] as const) {
      for (const sort of ["room", "floor"] as const) {
        for (const r of build(focus, { sort, roster: tricky }).rosters) {
          for (const g of r.groups) {
            for (const rr of g.rows) {
              const spans = rr.cells.reduce((sum, c) => sum + c.span, 0);
              expect(spans, `${focus}/${sort}/${rr.key}`).toBe(r.columns.length);
            }
          }
        }
      }
    }
  });
});

describe("並び順", () => {
  it("部屋順: 見出しなしの 1 グループを、部屋の順に出す。階なしは最後", () => {
    const [g, ...rest] = build("all", { sort: "room" }).rosters[0].groups;
    expect(rest).toEqual([]);
    expect(g.heading).toBeNull();
    expect(g.rows.map((r) => r.key)).toEqual(["b", "d", "a", "c"]);
  });

  it("階別: 階の見出し（人数つき）を、階の小さい順に。階なしは最後。階の中は部屋順", () => {
    const groups = build("all", { sort: "floor" }).rosters[0].groups;
    expect(groups.map((g) => g.heading)).toEqual([
      { label: "1階", countLabel: "（2 人）" },
      { label: "2階", countLabel: "（1 人）" },
      { label: "階なし", countLabel: "（1 人）" },
    ]);
    expect(groups.map((g) => g.rows.map((r) => r.key))).toEqual([["b", "d"], ["a"], ["c"]]);
  });

  it("見出しは、画面と同じ文言（部屋順 / 階別）", () => {
    expect(build("all", { sort: "room" }).rosters[0].heading).toBe("本日の配膳・食箋一覧（部屋順）");
    expect(build("all", { sort: "floor" }).rosters[0].heading).toBe("本日の配膳・食箋一覧（階別）");
    expect(build("snack", { sort: "floor" }).rosters[0].heading).toBe("本日の配膳・食箋一覧（階別）");
  });

  it("全体のときは、全食とおやつの見出しを分ける", () => {
    const headings = build("all", { scope: "all", sort: "floor" }).rosters.map((r) => r.heading);
    expect(headings).toEqual(["本日の配膳・食箋一覧 — 全食（階別）", "本日の配膳・食箋一覧 — おやつ（階別）"]);
  });

  it("対象者がいないときは、グループなしで、説明の文言を出す", () => {
    const r = build("all", { roster: [] }).rosters[0];
    expect(r.groups).toEqual([]);
    expect(r.emptyMessage).toBe("この日の配膳対象者はいません。");
    expect(build("all").rosters[0].emptyMessage).toBeNull();
  });
});

describe("セルの内容", () => {
  const cellsOf = (m: KitchenPdfModel, key: string) => m.rosters[0].groups.flatMap((g) => g.rows).find((r) => r.key === key)!;

  it("アレルゲンは赤、未確認は黄、制限は灰のバッジ。未確認の行は黄色の行", () => {
    const m = build("all", {
      roster: [
        row("p", "あり", 1, 1, { allergyStatus: "present", allergens: ["卵", "乳"], restrictions: ["塩分制限"], allergyNote: "微量なら可" }),
        row("u", "未確認", 1, 2, { allergyStatus: "unconfirmed" }),
        row("n", "なし", 1, 3),
      ],
    });
    const p = cellsOf(m, "p").cells[2];
    expect(p.blocks[0]).toEqual({
      type: "badges",
      items: [
        { text: "卵", tone: "danger" },
        { text: "乳", tone: "danger" },
        { text: "塩分制限", tone: "plain" },
      ],
    });
    expect(p.blocks[1]).toMatchObject({ type: "text", small: true });
    const u = cellsOf(m, "u");
    expect(u.tone).toBe("warn");
    expect(u.cells[2].blocks[0]).toEqual({ type: "badges", items: [{ text: "アレルギー未確認", tone: "warn" }] });
    expect(cellsOf(m, "n").cells[2].blocks).toEqual([{ type: "text", runs: [{ text: "—", tone: "muted" }] }]);
  });

  it("食箋不完全の行は、赤い行", () => {
    const m = build("all", { roster: [row("i", "不完全", 1, 1, { hasIssue: true })] });
    expect(cellsOf(m, "i").tone).toBe("danger");
  });

  it("個別ビュー: 欠食・食箋不完全は、主食〜汁物の 3 列をまとめて 1 つのセルに出す", () => {
    const m = build("asa", {
      roster: [
        row("c", "欠食", 1, 1, { meals: { asa: slot("asa", { cancelled: true }) } }),
        row("i", "不完全", 1, 2, { meals: { asa: slot("asa", { issue: "no_profile" }) } }),
      ],
    });
    const c = cellsOf(m, "c").cells[3];
    expect(c.span).toBe(3);
    expect(c.blocks).toEqual([{ type: "badges", items: [{ text: "欠食", tone: "off" }] }]);
    expect(cellsOf(m, "i").cells[3].blocks).toEqual([{ type: "badges", items: [{ text: "食箋不完全", tone: "danger" }] }]);
  });

  it("全食ビュー: 主食は色見本、その下に「副食 ／ 汁物」。食事違いのある人だけ、左線（diff）", () => {
    const m = build("all", {
      roster: [row("d", "違いあり", 1, 1, { hasMealDiff: true }), row("s", "同じ", 1, 2)],
    });
    const d = cellsOf(m, "d");
    expect(d.cells[3].blocks[0]).toEqual({ type: "swatch", text: "普通", color: "#ffffff" });
    expect(d.cells[3].blocks[1]).toEqual({
      type: "text",
      runs: [{ text: "普" }, { text: " ／ 具あり", tone: "muted" }],
      small: false,
    });
    expect(d.cells[3].diff).toBe(true);
    expect(d.cells[1].blocks[1]).toEqual({ type: "badges", items: [{ text: "食事違い", tone: "info" }] });
    expect(cellsOf(m, "s").cells[3].diff).toBeFalsy();
  });

  it("食札特記は赤の太字、食具は「・」でつなぐ。ないときは「—」", () => {
    const m = build("hiru", {
      roster: [
        row("a", "あり", 1, 1, { cardNote: "刻み注意", utensils: ["スプーン", "フォーク"] }),
        row("b", "なし", 1, 2, { cardNote: null, utensils: [] }),
      ],
    });
    const a = cellsOf(m, "a").cells;
    expect(a[6].blocks).toEqual([
      { type: "text", runs: [{ text: "刻み注意", bold: true, tone: "danger" }], small: false },
    ]);
    expect(a[7].blocks).toEqual([{ type: "text", runs: [{ text: "スプーン・フォーク" }], small: false }]);
    const b = cellsOf(m, "b").cells;
    expect(b[6].blocks).toEqual([{ type: "text", runs: [{ text: "—", tone: "muted" }] }]);
    expect(b[7].blocks).toEqual([{ type: "text", runs: [{ text: "—", tone: "muted" }] }]);
  });

  it("長い特記は、モデルでは省かない（折り返しは、描画が列の幅で行う）", () => {
    const long = "特記事項の長文テスト。".repeat(45);
    const ascii = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789abcdefghijklmnopqrstuvwxyz0123456789ABCD";
    const m = build("all", { roster: [row("l", "長文", 1, 1, { cardNote: long }), row("w", "英数", 1, 2, { cardNote: ascii })] });
    const noteOf = (key: string) => {
      const block = cellsOf(m, key).cells[6].blocks[0];
      return block.type === "text" ? block.runs[0].text : "";
    };
    expect(noteOf("l")).toBe(long);
    expect(noteOf("w")).toBe(ascii);
  });

  it("行は、ページをまたがせない。ただし、1 ページに収まらないほど長い文字がある行だけ、またいでよい", () => {
    const text = (n: number) => "特記事項の長文テスト。".repeat(Math.ceil(n / 11)).slice(0, n);
    const m = build("hiru", {
      roster: [
        row("short", "短い", 1, 1, { cardNote: "刻み注意" }),
        row("input-limit", "入力上限", 1, 2, { cardNote: text(500) }),
        row("edge", "境界", 1, 3, { cardNote: text(SPLITTABLE_TEXT_CHARS) }),
        row("over", "超過", 1, 4, { cardNote: text(SPLITTABLE_TEXT_CHARS + 1) }),
        row("note", "アレルギー注記", 1, 5, { allergyNote: text(1000) }),
      ],
    });
    const splittable = (key: string) => cellsOf(m, key).splittable;
    expect(splittable("short")).toBe(false);
    // アプリの入力上限（500 字）は、1 ページに収まるので、またがせない
    expect(splittable("input-limit")).toBe(false);
    expect(splittable("edge")).toBe(false);
    expect(splittable("over")).toBe(true);
    expect(splittable("note")).toBe(true);
  });

  it("おやつ: あり（緑のバッジ）／なし（灰）", () => {
    const m = build("snack", { roster: [row("y", "あり", 1, 1), row("n", "なし", 1, 2, { snack: false })] });
    expect(cellsOf(m, "y").cells[3].blocks).toEqual([{ type: "badges", items: [{ text: "あり", tone: "ok" }] }]);
    expect(cellsOf(m, "n").cells[3].blocks).toEqual([{ type: "text", runs: [{ text: "なし", tone: "muted" }], small: false }]);
  });

  it("部屋は、数値と（階）。未設定は「—」", () => {
    const m = build("all");
    expect(cellsOf(m, "a").cells[0].blocks[0]).toEqual({
      type: "text",
      runs: [{ text: "201", bold: true }, { text: "（2階）", tone: "muted" }],
      small: false,
    });
    expect(cellsOf(m, "c").cells[0].blocks[0]).toEqual({ type: "text", runs: [{ text: "—", bold: true }], small: false });
  });
});

describe("サマリー", () => {
  it("食事のカードは、調理数・提供・欠食・主食・炊飯量・副食・汁物", () => {
    const d = day();
    d.meals.hiru = meal("hiru", { cancelled: 2, served: 38, cook: 39 });
    const card = build("hiru", { day: d }).summary.meals[0];
    expect(card).toMatchObject({
      title: "昼食",
      subtitle: "提供 38 食（検食を含む）",
      cook: 39,
      cancelledLabel: "欠食 2 人",
      staples: [{ label: "普通", color: "#ffffff", count: 40 }],
      sides: [{ name: "普", count: 40 }],
      soups: [{ name: "具あり", count: 40 }],
      rice: [
        {
          name: "白飯",
          gramsLabel: "6,150 g",
          goLabel: "（約 41 合）",
          waterLabel: "7,380 ml",
        },
      ],
    });
    expect(build("asa").summary.meals[0].cancelledLabel).toBeNull();
  });

  it("水が未設定なら、水の量は null（0 ml と書かない）", () => {
    const d = day();
    d.meals.asa = meal("asa", {
      rice: [{ cookingName: "白飯", servings: 41, grams: 6150, go: 41, waterMl: null }],
    });
    const [rice] = build("asa", { day: d }).summary.meals[0].rice;
    expect(rice.waterLabel).toBeNull();
  });

  it("誰も食べない食事は、0 食と数える", () => {
    const d = day();
    d.meals.asa = meal("asa", { served: 0, cook: 0 });
    expect(build("asa", { day: d }).summary.meals[0].subtitle).toBe("提供 0 食（検食を含む）");
  });

  it("おやつは、階ごとの内訳（階なしは最後）を出す", () => {
    const snack = build("snack", { day: day({ snack: 3 }) }).summary.snack!;
    expect(snack.total).toBe(3);
    expect(snack.byFloor).toEqual([
      { label: "1階", count: 2 },
      { label: "2階", count: 1 },
    ]);
    expect(snack.mismatchNote).toBeNull();
  });

  it("階ごとの合計が、おやつの合計と合わないときは、注意を出す", () => {
    const snack = build("snack", { day: day({ snack: 9 }) }).summary.snack!;
    expect(snack.mismatchNote).toBe("※ 階ごとの合計（3 食）が、おやつの合計（9 食）と合いません。");
  });

  it("配膳対象の人数と、アレルギーありの人数", () => {
    const r = [row("p", "あり", 1, 1, { allergyStatus: "present", allergens: ["卵"] }), row("n", "なし", 1, 2)];
    expect(build("all", { roster: r }).summary.rosterLine).toBe("配膳対象 2 人 ／ アレルギーあり 1 人");
  });
});

describe("注意（バナー）", () => {
  it("食箋不完全の人数は、表示している食事だけで数える（おやつは数えない）", () => {
    const d = day({ issues: { asa: 0, hiru: 3, yoru: 1 } });
    const errorOf = (m: KitchenPdfModel) => m.notices.find((n) => n.tone === "error")?.text ?? "";
    expect(errorOf(build("all", { day: d }))).toContain("3 人");
    expect(errorOf(build("yoru", { day: d }))).toContain("1 人");
    expect(errorOf(build("asa", { day: d }))).toBe("");
    expect(errorOf(build("snack", { day: d }))).toBe("");
    // 全体は、全食が対象
    expect(errorOf(build("snack", { day: d, scope: "all" }))).toContain("3 人");
  });

  it("アレルギー未確認の人数と、過去・未来の日を知らせる", () => {
    const r = [row("u", "未確認", 1, 1, { allergyStatus: "unconfirmed" })];
    const m = build("all", { roster: r, date: "2026-12-03", today: "2026-12-02" });
    expect(m.notices.map((n) => n.tone)).toEqual(["info", "warn"]);
    expect(m.notices[0].text).toContain("未来の日");
    expect(m.notices[1].residents).toEqual([{ id: "u", name: "未確認", room: 1 }]);
  });

  it("未確認が 20 人でも、氏名は 10 人まで。残りは「ほか」。どのタブでも同じ", () => {
    const r = Array.from({ length: 20 }, (_, i) => row(`u${i}`, `未確認${i}`, 1, 201 + i, { allergyStatus: "unconfirmed" }));
    for (const f of ["all", "asa", "hiru", "yoru", "snack"] as const) {
      const warn = build(f, { roster: r }).notices.find((n) => n.tone === "warn");
      expect(warn?.text).toContain("20 人");
      expect(warn?.residents).toHaveLength(10);
      expect(warn?.moreCount).toBe(10);
    }
  });
});

describe("題名・ファイル名", () => {
  it("日付と、表示の種類が入る", () => {
    const m = build("all");
    expect(m.title).toBe("調理指示 — 2026年12月2日（水）");
    expect(m.fileName).toBe("調理指示_2026-12-02.pdf");
    expect(m.viewLabel).toBe("全食・部屋順");
    expect(m.documentTitle).toBe("調理指示 2026-12-02（全食・部屋順）");
  });

  it("書類の名前を渡すと、題名・ファイル名が変わる（介護施設の画面は、調理計画）", () => {
    const m = buildKitchenPdfModel({
      date: "2026-12-02",
      today: "2026-12-02",
      focus: "all",
      sort: "room",
      scope: "view",
      day: day(),
      roster,
      documentName: "調理計画",
    });
    expect(m.title).toBe("調理計画 — 2026年12月2日（水）");
    expect(m.fileName).toBe("調理計画_2026-12-02.pdf");
    expect(m.documentTitle).toBe("調理計画 2026-12-02（全食・部屋順）");
  });

  it("食事・おやつ・全体で、ファイル名を分ける", () => {
    expect(build("hiru").fileName).toBe("調理指示_2026-12-02_昼食.pdf");
    expect(build("snack").fileName).toBe("調理指示_2026-12-02_おやつ.pdf");
    expect(build("all", { scope: "all" }).fileName).toBe("調理指示_2026-12-02_全体.pdf");
    expect(build("all", { scope: "all", sort: "floor" }).viewLabel).toBe("全体（全食・おやつ）・階別");
  });
});
