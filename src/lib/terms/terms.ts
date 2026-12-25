import type { Role } from "@/lib/auth/roles";

/**
 * 画面に出す、一部の言葉。介護施設ロールの画面だけ、厨房の用語ではなく、施設の言葉にする。
 *   厨房・システム管理者: 「調理指示」「依頼」
 *   介護施設:             「調理計画」「調理依頼」
 * 名前（kind・URL の /kitchen /requests など）は、コード上は変えない。画面の文言だけ。
 */
export interface Terms {
  /** 調理指示（/kitchen の画面と、その PDF） */
  instruction: string;
  /** 依頼（/requests と、依頼の入力） */
  request: string;
  /** 「厨房への変更依頼になります」の言葉（保存すると、データが直接変わるのではなく、依頼になる） */
  changeRequest: string;
}

const KITCHEN_TERMS: Terms = { instruction: "調理指示", request: "依頼", changeRequest: "変更依頼" };
const FACILITY_TERMS: Terms = { instruction: "調理計画", request: "調理依頼", changeRequest: "調理依頼" };

export function termsFor(role: Role): Terms {
  return role === "facility" ? FACILITY_TERMS : KITCHEN_TERMS;
}
