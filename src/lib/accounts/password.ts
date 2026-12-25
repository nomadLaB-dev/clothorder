import { randomInt } from "node:crypto";

/**
 * 初期パスワード・再発行のパスワードを作る。
 * 英大文字・英小文字・数字を必ず含む、16 文字（紛らわしい文字 0/O、1/l/I は、使わない）。
 * Supabase の規則（10 文字以上、大文字・小文字・数字）を満たす。
 */
const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const LOWER = "abcdefghijkmnopqrstuvwxyz";
const DIGITS = "23456789";

export const GENERATED_PASSWORD_LENGTH = 16;

export function generatePassword(): string {
  const all = UPPER + LOWER + DIGITS;
  const pick = (chars: string) => chars[randomInt(chars.length)];
  const chars = [pick(UPPER), pick(LOWER), pick(DIGITS)];
  while (chars.length < GENERATED_PASSWORD_LENGTH) chars.push(pick(all));
  // シャッフル（Fisher-Yates）
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}
