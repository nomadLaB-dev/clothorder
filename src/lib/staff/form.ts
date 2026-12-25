export type StaffParse =
  | { ok: true; value: { name: string; sort_order: number } }
  | { ok: false; error: string };

/** 職員マスタの入力（名前・並び順）を検証する */
export function parseStaffForm(fd: FormData): StaffParse {
  const rawName = fd.get("name");
  const name = typeof rawName === "string" ? rawName.trim() : "";
  if (!name) return { ok: false, error: "職員の名前を入力してください。" };
  if (name.length > 50) return { ok: false, error: "職員の名前が長すぎます（50 文字まで）。" };

  const rawOrder = fd.get("sort_order");
  const orderText = typeof rawOrder === "string" ? rawOrder.trim() : "";
  const sortOrder = orderText === "" ? 0 : Number(orderText);
  if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 9999) {
    return { ok: false, error: "並び順は、0〜9999 の整数で入力してください。" };
  }

  return { ok: true, value: { name, sort_order: sortOrder } };
}
