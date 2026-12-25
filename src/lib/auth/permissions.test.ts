import { describe, expect, it } from "vitest";
import { PERMISSIONS, hasPermission } from "./permissions";
import { ROLES } from "./roles";

const allowed = (permission: Parameters<typeof hasPermission>[1]) =>
  ROLES.filter((r) => hasPermission(r, permission));

describe("hasPermission", () => {
  it("調理のマスタは、厨房とシステム管理者が編集できる", () => {
    expect(allowed("manageCookingMasters")).toEqual(["owner", "kitchen"]);
  });

  it("食具・制限のマスタは、全ロールが編集できる", () => {
    expect(allowed("manageAttributeMasters")).toEqual(["owner", "facility", "kitchen"]);
  });

  it("利用者の登録・変更は、介護施設とシステム管理者", () => {
    expect(allowed("registerResident")).toEqual(["owner", "facility"]);
    expect(allowed("editResident")).toEqual(["owner", "facility"]);
  });

  it("基本食箋を直接変更する権限は、存在しない（依頼・承認の流れだけ）", () => {
    expect(Object.keys(PERMISSIONS)).not.toContain("correctDietProfile");
    expect(Object.keys(PERMISSIONS).filter((k) => /diet/i.test(k))).toEqual([]);
  });

  it("依頼を送れるのは、介護施設とシステム管理者。承認できるのは、厨房とシステム管理者", () => {
    expect(allowed("submitRequest")).toEqual(["owner", "facility"]);
    expect(allowed("reviewRequest")).toEqual(["owner", "kitchen"]);
  });

  it("【承認の担保】依頼を送る人と、承認する人は、別のロール（介護施設は承認できず、厨房は依頼を送れない）", () => {
    expect(hasPermission("facility", "reviewRequest")).toBe(false);
    expect(hasPermission("kitchen", "submitRequest")).toBe(false);
  });

  it("余りの登録・変更・使う・廃棄は、厨房とシステム管理者。介護施設は、閲覧のみ", () => {
    expect(allowed("manageLeftovers")).toEqual(["owner", "kitchen"]);
    expect(hasPermission("facility", "manageLeftovers")).toBe(false);
  });

  it("通知を見られるのは、厨房とシステム管理者。介護施設には、見えない", () => {
    expect(allowed("viewNotifications")).toEqual(["owner", "kitchen"]);
    expect(hasPermission("facility", "viewNotifications")).toBe(false);
  });

  it("施設の設定（表示名など）は、システム管理者だけ", () => {
    expect(allowed("manageSettings")).toEqual(["owner"]);
    expect(hasPermission("facility", "manageSettings")).toBe(false);
    expect(hasPermission("kitchen", "manageSettings")).toBe(false);
  });

  it("アカウント管理は、システム管理者だけ（介護施設・厨房は、できない）", () => {
    expect(allowed("manageAccounts")).toEqual(["owner"]);
    expect(hasPermission("facility", "manageAccounts")).toBe(false);
    expect(hasPermission("kitchen", "manageAccounts")).toBe(false);
  });

  it("職員マスタの登録・変更は、介護施設とシステム管理者。厨房は、閲覧のみ", () => {
    expect(allowed("manageStaff")).toEqual(["owner", "facility"]);
    expect(hasPermission("kitchen", "manageStaff")).toBe(false);
  });

  it("食札の印刷は、厨房とシステム管理者（DB の record_card_prints と同じ）", () => {
    expect(allowed("manageCards")).toEqual(["owner", "kitchen"]);
    expect(hasPermission("facility", "manageCards")).toBe(false);
  });

  it("操作ログ・提供記録を見る・CSV で出せるのは、システム管理者だけ（DB の RLS と同じ）", () => {
    expect(allowed("viewAuditLogs")).toEqual(["owner"]);
    expect(hasPermission("facility", "viewAuditLogs")).toBe(false);
    expect(hasPermission("kitchen", "viewAuditLogs")).toBe(false);
  });

  it("厨房は、利用者の登録・変更ができない（閲覧のみ）", () => {
    expect(hasPermission("kitchen", "registerResident")).toBe(false);
    expect(hasPermission("kitchen", "editResident")).toBe(false);
  });

  it("介護施設は、調理のマスタを編集できない", () => {
    expect(hasPermission("facility", "manageCookingMasters")).toBe(false);
  });

  it("キャンセル料の閲覧は全ロール、記録・更新は厨房とシステム管理者だけ", () => {
    expect(allowed("viewCancellationFees")).toEqual(["owner", "facility", "kitchen"]);
    expect(allowed("manageCancellationFees")).toEqual(["owner", "kitchen"]);
    expect(hasPermission("facility", "manageCancellationFees")).toBe(false);
  });
});
