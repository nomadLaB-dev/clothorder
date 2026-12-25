import { MEAL_LABELS, isMealSlot, type MealSlot } from "@/lib/diet/labels";

export const NOTIFICATION_KINDS = ["request_received", "admitted", "discharged", "allergy_changed"] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export interface NotificationLike {
  kind: NotificationKind;
  payload: unknown;
}

export interface DescribeContext {
  residentId: string;
  residentName: string;
  room: number | null;
  facilityName: string | null;
}

export interface NotificationText {
  /** 通知の見出し。例: 「サンプル施設 301 号室の試験 花子さんの食箋変更依頼が届きました。」 */
  headline: string;
  /** 期間などの 1 行。なければ null。例: 「基本食箋の変更 12/1(火)朝食〜」 */
  detail: string | null;
  /** danger: 目立たせる（アレルゲンを消す・「なし」にする変更） */
  tone: "normal" | "danger";
  /** 詳細を見る画面 */
  href: string;
}

const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];

/** 「12/1(火)朝食」の形。日付が不正なら null */
export function formatSlot(date: unknown, meal: unknown): string | null {
  if (typeof date !== "string") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m || !isMealSlot(meal)) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const weekday = WEEKDAYS[new Date(Date.UTC(y, mo - 1, d)).getUTCDay()];
  return `${mo}/${d}(${weekday})${MEAL_LABELS[meal as MealSlot]}食`;
}

function obj(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

/** 「サンプル施設301号室の」。施設名・部屋が分からなければ、あるものだけ。両方なければ、空 */
export function locationPrefix(facilityName: string | null, room: number | null): string {
  const place = `${facilityName?.trim() ?? ""}${room !== null ? `${room}号室` : ""}`;
  return place ? `${place}の` : "";
}

/** 依頼の種類ごとの、通知での呼び方（「食箋変更依頼」など） */
const REQUEST_LABELS: Record<string, string> = {
  diet_change: "食箋変更依頼",
  temporary_change: "食箋変更依頼（期間限定）",
  cancellation: "食事提供中止の依頼",
  resume: "食事提供再開の依頼",
};

/**
 * 通知を、人が読む文にする。
 * 載せるのは、施設・部屋・氏名・種類・期間（日付と食事）だけ。
 * アレルギーの中身や、食事の形態（軟飯・ミキサーなど）は、載せない（健康に関わる情報のため。詳細は、アプリで見る）。
 * （Slack の通知は、別の形式。src/lib/slack/message.ts。そちらは、変更内容も載せる）
 */
export function describeNotification(n: NotificationLike, ctx: DescribeContext): NotificationText {
  const p = obj(n.payload);
  const who = `${locationPrefix(ctx.facilityName, ctx.room)}${ctx.residentName}さん`;
  const start = formatSlot(p.start_date, p.start_meal);
  const end = formatSlot(p.end_date, p.end_meal);
  const residentHref = `/residents/${ctx.residentId}`;

  switch (n.kind) {
    case "request_received": {
      const requestKind = typeof p.request_kind === "string" ? p.request_kind : "";
      const label = REQUEST_LABELS[requestKind] ?? "依頼";
      let detail: string | null = null;
      switch (requestKind) {
        case "diet_change":
          detail = start ? `基本食箋の変更 ${start}〜` : null;
          break;
        case "temporary_change":
          detail = start && end ? `食事の変更（期間限定） ${start}〜${end}` : null;
          break;
        case "cancellation":
          detail = start ? `食事提供中止 ${start}〜${end ?? "（終了未定）"}` : null;
          break;
        case "resume":
          detail = end ? `食事提供中止の終了 ${end}まで中止` : null;
          break;
      }
      return { headline: `${who}の${label}が届きました。`, detail, tone: "normal", href: "/requests" };
    }

    case "admitted": {
      const isNew = p.is_new === true;
      return {
        headline: `${who}が${isNew ? "新規入所" : "再入所"}しました。`,
        detail: start ? `${isNew ? "新規入所" : "再入所"} ${start}〜` : null,
        tone: "normal",
        href: residentHref,
      };
    }

    case "discharged": {
      const withdrawn = typeof p.withdrawn_count === "number" ? p.withdrawn_count : 0;
      const parts = [end ? `退所（食事を停止） 最後の食事 ${end}` : null, withdrawn > 0 ? `取り下げた依頼 ${withdrawn} 件` : null].filter(
        (x): x is string => x !== null,
      );
      return {
        headline: `${who}が退所しました。`,
        detail: parts.length > 0 ? parts.join(" ／ ") : null,
        tone: "normal",
        href: residentHref,
      };
    }

    case "allergy_changed": {
      const direction = p.direction;
      const verb = direction === "removed" ? "削除" : direction === "added" ? "追加" : "変更";
      return {
        headline: `${who}のアレルギー情報が${verb}されました。`,
        detail: direction === "removed" ? "アレルゲンの削除、または「なし」への変更を含みます。内容を必ず確認してください。" : null,
        tone: direction === "removed" ? "danger" : "normal",
        href: residentHref,
      };
    }
  }
}
