/**
 * 取り返しのつかない操作（退所）の確認で、入力された名前が、利用者の名前と合っているかを調べる。
 * 空白の違い（半角・全角・間の有無）と、全角・半角の違い（NFKC）は、同じとみなす。
 * 空の入力は、合わない。
 */
function normalize(value: string): string {
  return value.normalize("NFKC").replace(/\s+/g, "");
}

export function namesMatch(typed: unknown, actual: string): boolean {
  if (typeof typed !== "string") return false;
  const t = normalize(typed);
  return t.length > 0 && t === normalize(actual);
}
