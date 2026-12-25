import { jstMidnight } from "@/lib/dates/jst";
import { parseAllergyForm } from "@/lib/diet/form";

export type LeftoverReason = "cancellation" | "vendor_allergen" | "other";

export const LEFTOVER_REASON_LABELS: Record<LeftoverReason, string> = {
  cancellation: "欠食で余った",
  vendor_allergen: "業者の食事にアレルゲンが入っていた",
  other: "その他",
};

export function isLeftoverReason(value: unknown): value is LeftoverReason {
  return value === "cancellation" || value === "vendor_allergen" || value === "other";
}

export interface LeftoverArgs {
  name: string;
  quantity: number;
  expires_on: string;
  reason: LeftoverReason;
  note: string | null;
  allergy: { status: "unconfirmed" | "none" | "present"; allergen_ids: string[] };
}

export type LeftoverParse = { ok: true; value: LeftoverArgs } | { ok: false; error: string };

function text(fd: FormData, name: string): string {
  const v = fd.get(name);
  return typeof v === "string" ? v.trim() : "";
}

/** 余りの登録・変更のフォーム。アレルギーの確認状況（未確認・なし・あり）は、必ず明示させる。 */
export function parseLeftoverForm(fd: FormData): LeftoverParse {
  const name = text(fd, "name");
  if (!name) return { ok: false, error: "商品名を入力してください。" };

  const quantity = Number(text(fd, "quantity"));
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 9999) {
    return { ok: false, error: "数量（食数）は、1 以上の整数で入力してください。" };
  }

  const expires = text(fd, "expires_on");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(expires)) return { ok: false, error: "賞味期限を入力してください。" };
  try {
    jstMidnight(expires);
  } catch {
    return { ok: false, error: "賞味期限の日付が存在しません。" };
  }

  const reasonRaw = text(fd, "reason");
  const reason: LeftoverReason = isLeftoverReason(reasonRaw) ? reasonRaw : "other";

  const allergy = parseAllergyForm(fd);
  if (!allergy.ok) return allergy;

  return {
    ok: true,
    value: {
      name,
      quantity,
      expires_on: expires,
      reason,
      note: text(fd, "note") || null,
      allergy: { status: allergy.value.status, allergen_ids: allergy.value.allergen_ids },
    },
  };
}

export interface UseArgs {
  leftover_id: string;
  resident_id: string;
  quantity: number;
  note: string | null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 余りを使うフォーム（誰に・何食） */
export function parseUseForm(fd: FormData): { ok: true; value: UseArgs } | { ok: false; error: string } {
  const leftoverId = text(fd, "leftover_id");
  if (!UUID_RE.test(leftoverId)) return { ok: false, error: "対象の余りが正しくありません。" };

  const residentId = text(fd, "resident_id");
  if (!UUID_RE.test(residentId)) return { ok: false, error: "誰に使うか、利用者を選んでください。" };

  const quantity = Number(text(fd, "quantity") || "1");
  if (!Number.isInteger(quantity) || quantity < 1) {
    return { ok: false, error: "使う数量（食数）は、1 以上の整数で入力してください。" };
  }

  return { ok: true, value: { leftover_id: leftoverId, resident_id: residentId, quantity, note: text(fd, "note") || null } };
}
