import type { Role } from "./roles";

/**
 * 画面で「ボタンを出すか」を決めるための権限表。
 * 本当の権限チェックは DB 側（RLS・関数）で行う。ここは、DB の設定と同じ内容を、画面の案内に使うだけ。
 * 食い違うと、押せるのに失敗するボタンが出るため、DB を変えたら、ここも合わせる（テストあり）。
 */
export const PERMISSIONS = {
  /** 炊き方・量・提供量・副食・汁物のマスタを編集する */
  manageCookingMasters: ["kitchen", "owner"],
  /** 食具・制限のマスタを編集する */
  manageAttributeMasters: ["facility", "kitchen", "owner"],
  /** 利用者を登録する */
  registerResident: ["facility", "owner"],
  /** 利用者の氏名・部屋などを変更する */
  editResident: ["facility", "owner"],
  /** 依頼を送る・取り下げる（基本食箋・アレルギーの変更、欠食、退所、入所など） */
  submitRequest: ["facility", "owner"],
  /** 依頼を承認・否認する */
  reviewRequest: ["kitchen", "owner"],
  /** 余りを登録・変更・使う・廃棄する（介護施設は閲覧のみ） */
  manageLeftovers: ["kitchen", "owner"],
  /** 通知を見る・既読にする（厨房・システム管理者。DB の通知の RLS と同じ） */
  viewNotifications: ["kitchen", "owner"],
  /** 施設の設定（表示名・施設名・厨房名・Slack の通知）を変更する。システム管理者だけ（DB の app_settings の更新ポリシーと同じ） */
  manageSettings: ["owner"],
  /** アカウント（介護施設・厨房・システム管理者のログイン）を、追加・変更する。システム管理者だけ */
  manageAccounts: ["owner"],
  /** 職員マスタ（依頼元の職員）を登録・変更する。厨房は閲覧のみ */
  manageStaff: ["facility", "owner"],
  /** 食札を印刷する・印刷したと記録する（介護施設は使わない） */
  manageCards: ["kitchen", "owner"],
  /** キャンセル料の月次見直し一覧・CSV・利用者別明細 PDF を閲覧する */
  viewCancellationFees: ["owner", "facility", "kitchen"],
  /** キャンセル料の区分・食数・金額・メモを記録・更新する */
  manageCancellationFees: ["owner", "kitchen"],
  /** 操作ログ・食事の提供記録を、見る・CSV で出す。システム管理者だけ（DB の audit_logs・meal_records などの RLS と同じ） */
  viewAuditLogs: ["owner"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function hasPermission(role: Role, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}
