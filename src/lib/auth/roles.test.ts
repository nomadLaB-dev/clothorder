import { describe, expect, it } from "vitest";
import { ROLES, ROLE_LABELS, ROLE_SIDES, isRole } from "./roles";

describe("roles", () => {
  it("全てのロールに、表示名と所属がある", () => {
    for (const role of ROLES) {
      expect(ROLE_LABELS[role]).toBeTruthy();
      expect(ROLE_SIDES[role]).toBeTruthy();
    }
  });

  it("ロールは、システム管理者・介護施設・厨房の 3 つ", () => {
    expect([...ROLES]).toEqual(["owner", "facility", "kitchen"]);
  });

  it("所属: facility は介護施設側、kitchen は厨房側", () => {
    expect(ROLE_SIDES.facility).toBe("facility");
    expect(ROLE_SIDES.kitchen).toBe("kitchen");
    expect(ROLE_SIDES.owner).toBe("system");
  });

  it("表示名", () => {
    expect(ROLE_LABELS).toEqual({ owner: "システム管理者", facility: "介護施設", kitchen: "厨房" });
  });

  it("isRole は、未知の値を拒否する", () => {
    expect(isRole("owner")).toBe(true);
    expect(isRole("admin")).toBe(false);
    // 以前のロール名は、もう使えない
    expect(isRole("soup_admin")).toBe(false);
    expect(isRole("hub_staff")).toBe(false);
    expect(isRole(undefined)).toBe(false);
    expect(isRole(1)).toBe(false);
  });
});
