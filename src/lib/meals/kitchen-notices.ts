import { dateLabel } from "@/lib/dates/label";

/** 調理指示の先頭に出す、注意の文言（画面のバナーと、PDF の注意で、同じものを使う） */
export interface KitchenNotice {
  tone: "info" | "warn" | "error";
  text: string;
  /** 対象の利用者（アレルギー未確認の注意のみ。部屋順）。上限で切ったときは、表示する分だけ */
  residents?: NoticeResident[];
  /** 上限で省略した人数（0 なら、全員を出している） */
  moreCount?: number;
}

export interface NoticeResident {
  id: string;
  name: string;
  room: number | null;
}

/** 「208 利用者 H」（部屋がなければ氏名だけ） */
export function residentLabel(r: { name: string; room: number | null }): string {
  return `${r.room ? `${r.room} ` : ""}${r.name}`;
}

/** アレルギーが「未確認」の利用者を取り出す（並びは、渡された一覧のまま） */
export function pickUnconfirmedResidents(
  roster: readonly { residentId: string; name: string; room: number | null; allergyStatus: string }[],
): NoticeResident[] {
  return roster
    .filter((r) => r.allergyStatus === "unconfirmed")
    .map((r) => ({ id: r.residentId, name: r.name, room: r.room }));
}

export function buildKitchenNotices(input: {
  /** 表示する日 */
  date: string;
  /** 今日（JST） */
  today: string;
  /** 食箋が不完全な人数（表示している食事のうち、最大） */
  issues: number;
  /** アレルギーが「未確認」の利用者（人数は、この長さ） */
  unconfirmed: NoticeResident[];
  /** 氏名を出す人数の上限（省略すると、全員）。PDF は 1 ページに収めるために指定する */
  maxListed?: number;
}): KitchenNotice[] {
  const notices: KitchenNotice[] = [];
  if (input.date !== input.today) {
    notices.push({
      tone: "info",
      text: `${input.date < input.today ? "過去" : "未来"}の日（${dateLabel(input.date)}）を表示しています。`,
    });
  }
  if (input.issues > 0) {
    notices.push({
      tone: "error",
      text: `食箋が不完全な利用者が ${input.issues} 人います（基本食箋がない、または主食の量・提供量が未設定です）。食数に正しく数えられていない可能性があります。`,
    });
  }
  if (input.unconfirmed.length > 0) {
    const listed = input.maxListed === undefined ? input.unconfirmed : input.unconfirmed.slice(0, input.maxListed);
    notices.push({
      tone: "warn",
      text: `アレルギーが「未確認」の利用者が ${input.unconfirmed.length} 人います。配膳前に施設側へ確認してください。`,
      residents: listed,
      moreCount: input.unconfirmed.length - listed.length,
    });
  }
  return notices;
}
