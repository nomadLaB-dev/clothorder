/**
 * マスタ画面の項目の定義（画面と、保存処理で共有する）。
 * 保存できるテーブルと列は、ここに書いたものだけ（画面から送られた値を、そのまま使わない）。
 */
export type FieldType = "text" | "color" | "int" | "bool" | "select";

export interface FieldDef {
  name: string;
  label: string;
  type: FieldType;
  /** 必須か（text のみ。空欄を許さない） */
  required?: boolean;
  /** 新規作成のときだけ指定できる（is_rice など、作成後に変えられない項目） */
  createOnly?: boolean;
  /** 選択式（select）の選択肢。先頭の value が、新規作成の初期値になる */
  options?: SelectOption[];
}

export interface SelectOption {
  value: string;
  label: string;
}

export type MasterTable =
  | "cooking_types"
  | "portion_sizes"
  | "side_forms"
  | "soup_forms"
  | "utensils"
  | "restrictions"
  | "allergens";

export interface MasterDef {
  table: MasterTable;
  title: string;
  description: string;
  /** 編集に必要な権限 */
  permission: "manageCookingMasters" | "manageAttributeMasters";
  fields: FieldDef[];
}

const sortField: FieldDef = { name: "sort_order", label: "並び順", type: "int" };

export const MASTERS: MasterDef[] = [
  {
    table: "cooking_types",
    title: "主食の炊き方",
    description:
      "普通・軟飯・粥・ミキサーなど。「米を使う」を外すと、量の指定が不要になります（洋食セット、パンのみ など）。",
    permission: "manageCookingMasters",
    fields: [
      { name: "name", label: "名称", type: "text", required: true },
      { name: "card_label", label: "食札の表記", type: "text", required: true },
      { name: "color", label: "食札の色", type: "color" },
      { name: "is_rice", label: "米を使う", type: "bool", createOnly: true },
      sortField,
    ],
  },
  {
    table: "portion_sizes",
    title: "量",
    description: "少なめ・普通・大盛りなど。食札の略称は、「軟飯（大）」のように括弧の中に出ます（普通は空欄）。",
    permission: "manageCookingMasters",
    fields: [
      { name: "name", label: "名称", type: "text", required: true },
      { name: "card_label", label: "食札の略称", type: "text" },
      sortField,
    ],
  },
  {
    table: "side_forms",
    title: "副食の形態",
    description: "普通・乱・きざみ・ミキサーなど。",
    permission: "manageCookingMasters",
    fields: [
      { name: "name", label: "名称", type: "text", required: true },
      { name: "card_label", label: "食札の表記", type: "text", required: true },
      { name: "color", label: "食札の色", type: "color" },
      sortField,
    ],
  },
  {
    table: "soup_forms",
    title: "汁物の形態",
    description: "具あり・乱きざみ・具無しなど。「具あり」は、食札に「普通」と表示します。",
    permission: "manageCookingMasters",
    fields: [
      { name: "name", label: "名称", type: "text", required: true },
      { name: "card_label", label: "食札の表記", type: "text", required: true },
      { name: "color", label: "食札の色", type: "color" },
      sortField,
    ],
  },
  {
    table: "utensils",
    title: "食具",
    description: "はし・スプーン・フォークなど。",
    permission: "manageAttributeMasters",
    fields: [{ name: "name", label: "名称", type: "text", required: true }, sortField],
  },
  {
    table: "restrictions",
    title: "制限",
    description: "魚禁・肉禁など。形態とは別に、タグとして付けます。",
    permission: "manageAttributeMasters",
    fields: [{ name: "name", label: "名称", type: "text", required: true }, sortField],
  },
  {
    table: "allergens",
    title: "アレルゲン",
    description:
      "卵・乳・小麦など。利用者（人）に、チェックで付けます（自由記述のメモにはしません）。国が指定している品目を、初期値として入れています。国の区分は、入力画面のグループ分けに使います。国の改正があったら、区分を直してください（確認先: 消費者庁「アレルギー表示について」）。施設独自の品目は、「施設で追加」で追加できます。",
    permission: "manageAttributeMasters",
    fields: [
      { name: "name", label: "名称", type: "text", required: true },
      {
        name: "category",
        label: "国の区分",
        type: "select",
        // 先頭が、新規追加の初期値。区分は、入力画面のグループ分けにだけ使う（アレルギーの安全判定には使わない）
        options: [
          { value: "custom", label: "施設で追加" },
          { value: "mandatory", label: "表示義務" },
          { value: "recommended", label: "表示を推奨" },
        ],
      },
      sortField,
    ],
  },
];

export function findMaster(table: unknown): MasterDef | undefined {
  return MASTERS.find((m) => m.table === table);
}

export type ParseResult =
  | { ok: true; value: Record<string, string | number | boolean> }
  | { ok: false; error: string };

const COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

/**
 * マスタ 1 行のフォームを読み取る。
 * @param mode create: 新規作成 / update: 更新（createOnly の項目は読み取らない）
 */
export function parseMasterForm(
  def: MasterDef,
  formData: FormData,
  mode: "create" | "update",
): ParseResult {
  const value: Record<string, string | number | boolean> = {};

  for (const field of def.fields) {
    if (field.createOnly && mode === "update") continue;

    const raw = formData.get(field.name);

    switch (field.type) {
      case "text": {
        const v = typeof raw === "string" ? raw.trim() : "";
        if (field.required && !v) return { ok: false, error: `「${field.label}」を入力してください。` };
        value[field.name] = v;
        break;
      }
      case "color": {
        const v = typeof raw === "string" ? raw.trim() : "";
        if (v && !COLOR_RE.test(v)) return { ok: false, error: `「${field.label}」は、#RRGGBB の形式で指定してください。` };
        if (v) value[field.name] = v.toUpperCase();
        break;
      }
      case "int": {
        const v = typeof raw === "string" ? raw.trim() : "";
        if (v === "") break;
        const n = Number(v);
        if (!Number.isInteger(n) || Math.abs(n) > 100000) {
          return { ok: false, error: `「${field.label}」は、整数で入力してください。` };
        }
        value[field.name] = n;
        break;
      }
      case "select": {
        const v = typeof raw === "string" ? raw : "";
        if (!field.options?.some((o) => o.value === v)) {
          return { ok: false, error: `「${field.label}」の値が正しくありません。` };
        }
        value[field.name] = v;
        break;
      }
      case "bool": {
        // チェックボックス: チェックがあれば "on"。作成時のデフォルトは、フォームが決める
        value[field.name] = raw === "on";
        break;
      }
    }
  }

  return { ok: true, value };
}

/** 提供量（g）の入力を読み取る。空欄は、未入力として扱う（null）。 */
export function parseGrams(raw: FormDataEntryValue | null): number | null | "invalid" {
  if (typeof raw !== "string" || raw.trim() === "") return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0 || n > 2000) return "invalid";
  // 小数第 1 位まで
  return Math.round(n * 10) / 10;
}

/** 水の量（ml）の入力を読み取る。空欄は、未設定として扱う（null）。 */
export function parseWaterMl(raw: FormDataEntryValue | null): number | null | "invalid" {
  if (typeof raw !== "string" || raw.trim() === "") return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0 || n > 5000) return "invalid";
  // 小数第 1 位まで
  const rounded = Math.round(n * 10) / 10;
  return rounded > 0 ? rounded : "invalid";
}
