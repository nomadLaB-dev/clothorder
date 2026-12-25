import { isRole, ROLE_LABELS } from "@/lib/auth/roles";
import { MASTERS } from "@/lib/masters/config";
import { CANCELLATION_FEE_STATUS_LABELS, isCancellationFeeStatus } from "@/lib/requests/cancellation-fee";
import {
  REQUEST_KIND_LABELS,
  REQUEST_STATUS_LABELS,
  type RequestKind,
  type RequestStatus,
} from "@/lib/requests/kinds";
import { AUDIT_CATEGORY_LABELS, categoryOf, type AuditCategory } from "./categories";

/**
 * 操作ログ（audit_logs の 1 行）を、人が読める日本語にする。画面と CSV が、同じ文面を使う。
 * DB の行は、「どの表の・どの行が・どう変わったか」しか持たない。ここで、「何をしたか」の言葉にする。
 */

export interface AuditLogLike {
  table_name: string;
  action: string;
  old_data: unknown;
  new_data: unknown;
}

/** 名前を引くための、いまのデータ（アカウントの表示名など）。なければ、名前なしで出す */
export interface AuditDescribeContext {
  /** アカウント（profiles.id → 表示名）。パスワードの再発行の対象を示すのに使う */
  accountNames?: ReadonlyMap<string, string>;
  recordId?: string | null;
}

export interface AuditChange {
  key: string;
  label: string;
  before: string;
  after: string;
}

export interface AuditDescription {
  category: AuditCategory | null;
  categoryLabel: string;
  /** 「何をしたか」の 1 行 */
  title: string;
  /** UPDATE のとき、変わった項目（前 → 後） */
  changes: AuditChange[];
}

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const obj = (v: unknown): Json => (isObject(v) ? v : {});
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);

/** 変更として数えない項目（自動で変わる・記録の都合の項目） */
const IGNORED_KEYS = new Set([
  "updated_at",
  "updated_by",
  "created_at",
  "cancellation_fee_updated_at",
  "cancellation_fee_updated_by",
]);
const isSecretKey = (key: string) => /password/i.test(key);

const FIELD_LABELS: Record<string, string> = {
  // 共通
  name: "名称",
  sort_order: "並び順",
  is_active: "有効",
  card_label: "食札の表記",
  color: "食札の色",
  is_rice: "米を使う",
  is_none: "「なし」の選択肢",
  category: "区分",
  // アカウント
  display_name: "表示名",
  role: "ロール",
  // 利用者
  family_name: "姓",
  given_name: "名",
  family_furigana: "姓（ふりがな）",
  given_furigana: "名（ふりがな）",
  birth_date: "生年月日",
  floor: "階",
  room: "部屋",
  allergy_status: "アレルギーの確認状況",
  allergy_note: "アレルギーの補足",
  // 依頼
  kind: "種類",
  status: "状態",
  memo: "厨房への伝言",
  review_note: "承認・否認のメモ",
  reviewed_at: "承認・否認の日時",
  withdrawn_at: "取り下げの日時",
  withdrawn_reason: "取り下げの理由",
  start_date: "開始日",
  start_meal: "開始の食事",
  end_date: "終了日",
  end_meal: "終了の食事",
  cancellation_fee_status: "キャンセル料",
  cancellation_fee_meals: "対象食数",
  cancellation_fee_yen: "金額（円）",
  cancellation_fee_note: "キャンセル料メモ",
  // 設定
  facility_name: "施設名",
  kitchen_name: "厨房名",
  grams_per_go: "1 合あたりの米（g）",
  days_before: "締切（何日前）",
  hour: "締切（時）",
  stage: "段階",
  serve_time: "提供時刻",
  meal: "食事",
  grams: "米の量（g）",
  water_ml: "水の量（ml）",
  // 余り
  quantity: "数量",
  expires_on: "期限",
  reason: "理由",
  note: "メモ",
};

const REQUEST_STATUSES = Object.keys(REQUEST_STATUS_LABELS);

function formatValue(key: string, table: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "（なし）";
  if (typeof value === "boolean") return value ? "はい" : "いいえ";
  if (key === "role" && isRole(value)) return ROLE_LABELS[value];
  if (table === "requests" && key === "status" && typeof value === "string" && REQUEST_STATUSES.includes(value)) {
    return REQUEST_STATUS_LABELS[value as RequestStatus];
  }
  if (table === "requests" && key === "kind" && typeof value === "string" && value in REQUEST_KIND_LABELS) {
    return REQUEST_KIND_LABELS[value as RequestKind];
  }
  if (table === "requests" && key === "cancellation_fee_status" && isCancellationFeeStatus(value)) {
    return CANCELLATION_FEE_STATUS_LABELS[value];
  }
  if (typeof value === "string") return truncate(value);
  if (typeof value === "number") return String(value);
  return truncate(JSON.stringify(value));
}

function truncate(text: string, max = 200): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** UPDATE で、変わった項目（前 → 後）。自動で変わる項目と、パスワードに当たる項目は、含めない */
export function diffChanges(table: string, oldData: unknown, newData: unknown): AuditChange[] {
  const before = obj(oldData);
  const after = obj(newData);
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
    (k) => !IGNORED_KEYS.has(k) && !isSecretKey(k),
  );
  const changes: AuditChange[] = [];
  for (const key of keys) {
    if (JSON.stringify(before[key] ?? null) === JSON.stringify(after[key] ?? null)) continue;
    changes.push({
      key,
      label: FIELD_LABELS[key] ?? key,
      before: formatValue(key, table, before[key]),
      after: formatValue(key, table, after[key]),
    });
  }
  return changes;
}

const masterTitle = (table: string): string | null => MASTERS.find((m) => m.table === table)?.title ?? null;

const SETTINGS_TITLES: Record<string, string> = {
  app_settings: "施設の設定を変更",
  deadline_rules: "締切の設定を変更",
  meal_serve_times: "提供時刻を変更",
};

function withName(title: string, name: string | null): string {
  return name ? `${title}（${name}）` : title;
}

const CANCELLATION_FEE_KEYS = [
  "cancellation_fee_status",
  "cancellation_fee_meals",
  "cancellation_fee_yen",
  "cancellation_fee_note",
] as const;

function hasCancellationFeeChange(before: Json, after: Json): boolean {
  return CANCELLATION_FEE_KEYS.some(
    (k) => JSON.stringify(before[k] ?? null) !== JSON.stringify(after[k] ?? null),
  );
}

function titleOf(row: AuditLogLike, ctx: AuditDescribeContext): string {
  const { table_name: table, action } = row;
  const row0 = obj(row.new_data ?? row.old_data);
  const before = obj(row.old_data);
  const after = obj(row.new_data);

  if (action === "LOGIN") return "ログイン";
  if (action === "LOGOUT") return "ログアウト";

  switch (table) {
    case "requests": {
      const kind = str(row0.kind);
      const label = kind && kind in REQUEST_KIND_LABELS ? REQUEST_KIND_LABELS[kind as RequestKind] : "依頼";
      if (action === "INSERT") return `${label}の依頼を送信${after.auto_applied === true ? "（承認なしで反映）" : ""}`;
      if (action === "UPDATE") {
        if (before.status !== after.status) {
          if (after.status === "approved") return `${label}の依頼を承認`;
          if (after.status === "rejected") return `${label}の依頼を否認`;
          if (after.status === "withdrawn") return `${label}の依頼を取り下げ`;
        }
        if (hasCancellationFeeChange(before, after)) {
          return "キャンセル料の記録を更新";
        }
        return `${label}の依頼を更新`;
      }
      return `${label}の依頼を削除`;
    }

    case "residents": {
      const name = str(row0.name);
      if (action === "INSERT") return withName("利用者を追加", name);
      if (action === "UPDATE") return withName("利用者の情報を変更", name);
      return withName("利用者を削除", name);
    }

    case "staff": {
      const name = str(row0.name);
      if (action === "INSERT") return withName("職員を追加", name);
      if (action === "UPDATE") {
        if (before.is_active !== after.is_active) {
          return withName(after.is_active === false ? "職員を無効にした" : "職員を有効にした", name);
        }
        return withName("職員を変更", name);
      }
      return withName("職員を削除", name);
    }

    case "profiles": {
      const name = str(row0.display_name);
      if (action === "INSERT") return withName("アカウントを追加", name);
      if (action === "UPDATE") {
        if (before.role !== after.role) return withName("ロールを変更", name);
        if (before.is_active !== after.is_active) {
          return withName(after.is_active === false ? "アカウントを無効にした" : "アカウントを有効にした", name);
        }
        return withName("アカウントの情報を変更", name);
      }
      return withName("アカウントを削除", name);
    }

    case "auth.users": {
      const target = ctx.recordId ? (ctx.accountNames?.get(ctx.recordId) ?? null) : null;
      if (str(after.event) === "password_reset") return withName("パスワードを再発行", target);
      return withName("アカウント（認証）を変更", target);
    }

    case "leftovers": {
      const name = str(row0.name);
      if (action === "INSERT") return withName("余りを登録", name);
      if (action === "UPDATE") {
        if (before.status !== after.status) {
          if (after.status === "used_up") return withName("余りを使い切った", name);
          if (after.status === "discarded") return withName("余りを廃棄", name);
        }
        return withName("余りを変更", name);
      }
      return withName("余りを削除", name);
    }

    case "leftover_allergens":
      return action === "INSERT" ? "余りのアレルゲンを追加" : action === "DELETE" ? "余りのアレルゲンを外した" : "余りのアレルゲンを変更";

    case "slack_settings":
      return action === "DELETE" ? "Slack 通知の設定を解除" : "Slack 通知の設定を変更";

    default: {
      const settings = SETTINGS_TITLES[table];
      if (settings) return settings;

      const master = masterTitle(table);
      if (master) {
        const name = str(row0.name);
        const verb = action === "INSERT" ? "追加" : action === "DELETE" ? "削除" : "変更";
        if (action === "UPDATE" && before.is_active !== after.is_active) {
          return withName(`マスタ「${master}」を${after.is_active === false ? "無効にした" : "有効にした"}`, name);
        }
        return withName(`マスタ「${master}」を${verb}`, name);
      }
      if (table === "staple_portions") {
        return action === "INSERT" ? "主食の提供量を追加" : action === "DELETE" ? "主食の提供量を削除" : "主食の提供量を変更";
      }
      return `${table} を ${action}`;
    }
  }
}

export function describeAuditLog(row: AuditLogLike, ctx: AuditDescribeContext = {}): AuditDescription {
  const category = categoryOf(row);
  return {
    category,
    categoryLabel: category ? AUDIT_CATEGORY_LABELS[category] : "その他",
    title: titleOf(row, ctx),
    changes: row.action === "UPDATE" ? diffChanges(row.table_name, row.old_data, row.new_data) : [],
  };
}

/** 詳細の表示・CSV 用に、JSON を、短い文字列にする（なければ空）。パスワードに当たるキーは、除く */
export function stringifyAuditData(data: unknown): string {
  if (data === null || data === undefined) return "";
  if (!isObject(data)) return JSON.stringify(data);
  const safe = Object.fromEntries(Object.entries(data).filter(([k]) => !isSecretKey(k)));
  return JSON.stringify(safe);
}
