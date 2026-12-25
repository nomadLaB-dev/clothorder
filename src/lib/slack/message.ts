import { MEAL_LABELS, isMealSlot } from "@/lib/diet/labels";
import type { NotificationKind } from "@/lib/notifications/describe";
import type { DiffRow } from "@/lib/requests/describe";

/** 「12/1 朝食」。食事が分からなければ「12/1」。日付が不正なら null（曜日は、付けない） */
export function formatSlotShort(date: unknown, meal: unknown): string | null {
  if (typeof date !== "string") return null;
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return null;
  const day = `${Number(m[1])}/${Number(m[2])}`;
  return isMealSlot(meal) ? `${day} ${MEAL_LABELS[meal]}食` : day;
}

export interface ChangeContent {
  title: string;
  danger: boolean;
  changeDate: string | null;
  lines: string[];
}

export interface ChangeContentInput {
  kind: NotificationKind;
  /** notifications.payload（request_kind・日付・食事・is_new・withdrawn_count・direction） */
  payload: unknown;
  /**
   * 変更内容の行。null は、読み取れなかったとき。
   * hasBefore: true なら、変わった項目だけを「前→後」で出す。false なら、変更後だけを出す。
   */
  rows: readonly DiffRow[] | null;
  hasBefore: boolean;
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** 「主食：軟飯→ミキサー食」。変更前・後が、なかった項目は、（なし）と書く */
export function rowToLine(row: DiffRow, hasBefore: boolean): string {
  if (!hasBefore) return row.after === null ? row.label : `${row.label}：${row.after}`;
  return `${row.label}：${row.before ?? "（なし）"}→${row.after ?? "（なし）"}`;
}

/** 通知 1 件を、見出し・変更日・変更内容にする */
export function describeChange(input: ChangeContentInput): ChangeContent {
  const p = obj(input.payload);
  const start = formatSlotShort(p.start_date, p.start_meal);
  const end = formatSlotShort(p.end_date, p.end_meal);
  const requestKind = typeof p.request_kind === "string" ? p.request_kind : "";

  const rowLines = input.rows
    ? input.rows.filter((r) => !input.hasBefore || r.changed).map((r) => rowToLine(r, input.hasBefore))
    : null;
  const UNREADABLE = ["内容を読み取れませんでした。詳細は、アプリで確認してください。"];

  switch (input.kind) {
    case "request_received": {
      let changeDate: string | null;
      let fallback: string[] = [];
      switch (requestKind) {
        case "temporary_change":
          changeDate = start && end ? `${start}～${end}` : start ? `${start}～` : null;
          break;
        case "cancellation":
          changeDate = start ? `${start}～${end ?? "（終了未定）"}` : null;
          fallback = ["食事提供の中止"];
          break;
        case "resume":
          changeDate = end ? `${end}まで中止` : null;
          fallback = ["食事提供の再開"];
          break;
        default:
          changeDate = start ? `${start}～` : null;
      }
      return {
        title: "変更依頼が届きました",
        danger: false,
        changeDate,
        lines: rowLines === null ? UNREADABLE : rowLines.length > 0 ? rowLines : fallback,
      };
    }

    case "admitted": {
      const isNew = p.is_new === true;
      return {
        title: isNew ? "新規入所を反映しました" : "再入所を反映しました",
        danger: false,
        changeDate: start ? `${start}～` : null,
        lines: rowLines === null ? UNREADABLE : rowLines,
      };
    }

    case "discharged": {
      const withdrawn = typeof p.withdrawn_count === "number" ? p.withdrawn_count : 0;
      return {
        title: "退所を反映しました",
        danger: false,
        changeDate: end ? `${end}（最後の食事）` : null,
        lines: ["退所", ...(withdrawn > 0 ? [`取り下げた依頼：${withdrawn}件`] : [])],
      };
    }

    case "allergy_changed":
      return {
        title: "アレルギー情報が変更されました",
        danger: p.direction === "removed",
        changeDate: null,
        lines: rowLines === null ? UNREADABLE : rowLines,
      };
  }
}
