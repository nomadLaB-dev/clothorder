/**
 * ロール（DB の enum user_role と対応）。
 * 権限の本体は DB 側（RLS・RPC）。ここは、画面の表示や案内に使う。
 *
 *   owner    … システム管理者（アカウント・施設の設定・マスタなど）
 *   facility … 介護施設側（利用者の登録、依頼の代理入力）
 *   kitchen  … 厨房側（承認、調理、食札の印刷、調理のマスタ）
 */
export const ROLES = ["owner", "facility", "kitchen"] as const;

export type Role = (typeof ROLES)[number];

/** 所属: 施設側／厨房側／システム */
export type Side = "facility" | "kitchen" | "system";

export const ROLE_LABELS: Record<Role, string> = {
  owner: "システム管理者",
  facility: "介護施設",
  kitchen: "厨房",
};

export const ROLE_SIDES: Record<Role, Side> = {
  owner: "system",
  facility: "facility",
  kitchen: "kitchen",
};

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}
