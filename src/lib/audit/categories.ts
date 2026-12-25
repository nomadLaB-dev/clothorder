/**
 * 操作ログの「区分」。画面の絞り込みと、行の分類（describe.ts）が、同じ定義を使う（食い違いを防ぐ）。
 * 区分は、audit_logs の table_name と action で決まる。
 */
export const AUDIT_CATEGORIES = [
  "auth",
  "request",
  "resident",
  "master",
  "staff",
  "account",
  "settings",
  "leftover",
] as const;
export type AuditCategory = (typeof AUDIT_CATEGORIES)[number];

/** 画面の絞り込みドロップダウンに表示する区分（非表示機能の区分は除外する） */
export const AUDIT_CATEGORY_OPTIONS: readonly AuditCategory[] = AUDIT_CATEGORIES.filter(
  (c) => c !== "leftover",
);

export const AUDIT_CATEGORY_LABELS: Record<AuditCategory, string> = {
  auth: "ログイン・ログアウト",
  request: "依頼（食箋の変更・入所・退所など）",
  resident: "利用者",
  master: "マスタ",
  staff: "職員",
  account: "アカウント",
  settings: "施設の設定・締切・提供時刻・Slack",
  leftover: "余り",
};

interface CategoryRule {
  tables: readonly string[];
  /** 指定があれば、この操作だけ（なければ、すべての操作） */
  actions?: readonly string[];
}

/**
 * 区分 → 当てはまる (table_name, action) の組。
 * auth.users は、ログイン・ログアウト（LOGIN / LOGOUT）と、パスワードの再発行（UPDATE）の両方に使われているので、
 * action で分ける。
 */
export const AUDIT_CATEGORY_RULES: Record<AuditCategory, readonly CategoryRule[]> = {
  auth: [{ tables: ["auth.users"], actions: ["LOGIN", "LOGOUT"] }],
  request: [{ tables: ["requests"] }],
  resident: [{ tables: ["residents"] }],
  master: [
    {
      tables: [
        "cooking_types",
        "portion_sizes",
        "side_forms",
        "soup_forms",
        "utensils",
        "restrictions",
        "allergens",
        "staple_portions",
      ],
    },
  ],
  staff: [{ tables: ["staff"] }],
  account: [{ tables: ["profiles"] }, { tables: ["auth.users"], actions: ["INSERT", "UPDATE", "DELETE"] }],
  settings: [{ tables: ["app_settings", "deadline_rules", "meal_serve_times", "slack_settings"] }],
  leftover: [{ tables: ["leftovers", "leftover_allergens"] }],
};

export function isAuditCategory(value: unknown): value is AuditCategory {
  return typeof value === "string" && (AUDIT_CATEGORIES as readonly string[]).includes(value);
}

/** 行（table_name, action）の区分。どれにも当てはまらなければ null */
export function categoryOf(row: { table_name: string; action: string }): AuditCategory | null {
  for (const category of AUDIT_CATEGORIES) {
    const hit = AUDIT_CATEGORY_RULES[category].some(
      (rule) => rule.tables.includes(row.table_name) && (!rule.actions || rule.actions.includes(row.action)),
    );
    if (hit) return category;
  }
  return null;
}

/**
 * 区分で絞り込むための、PostgREST の `or(...)` の中身（`.or()` に渡す）。
 * 例: `and(table_name.in.(auth.users),action.in.(LOGIN,LOGOUT)),table_name.in.(profiles)`
 * 値は、この定義の固定の文字列だけ（画面から来た文字列を、そのまま入れない）。
 */
export function categoryOrExpression(category: AuditCategory): string {
  return AUDIT_CATEGORY_RULES[category]
    .map((rule) => {
      const tables = `table_name.in.(${rule.tables.join(",")})`;
      return rule.actions ? `and(${tables},action.in.(${rule.actions.join(",")}))` : tables;
    })
    .join(",");
}
