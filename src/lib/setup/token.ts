import { createHash, timingSafeEqual } from "node:crypto";

/**
 * 初回設定の「合言葉」（サーバーの環境変数 SETUP_TOKEN）の検証。
 *   ・短すぎる合言葉（16 文字未満）・未設定は、設定ミスとして、使わせない（推測されやすいため）。
 *   ・比較は、入力の長さによらず、一定時間で行う（時間の差から、推測されないように）。
 */
export const MIN_SETUP_TOKEN_LENGTH = 16;

export type SetupTokenCheck = "ok" | "not_configured" | "invalid";

export function checkSetupToken(input: string, expected: string | undefined): SetupTokenCheck {
  const configured = expected?.trim() ?? "";
  if (configured.length < MIN_SETUP_TOKEN_LENGTH) return "not_configured";

  const a = createHash("sha256").update(input.trim()).digest();
  const b = createHash("sha256").update(configured).digest();
  return timingSafeEqual(a, b) ? "ok" : "invalid";
}

/** 設定画面に出す、「合言葉が設定されているか」（値は、出さない） */
export function isSetupTokenConfigured(expected: string | undefined): boolean {
  return (expected?.trim().length ?? 0) >= MIN_SETUP_TOKEN_LENGTH;
}
