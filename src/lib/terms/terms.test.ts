import { describe, expect, it } from "vitest";
import { termsFor } from "./terms";

describe("termsFor", () => {
  it("介護施設は、調理計画・調理依頼", () => {
    expect(termsFor("facility")).toEqual({ instruction: "調理計画", request: "調理依頼", changeRequest: "調理依頼" });
  });
  it("厨房・システム管理者は、これまでどおり（調理指示・依頼）", () => {
    expect(termsFor("kitchen")).toEqual({ instruction: "調理指示", request: "依頼", changeRequest: "変更依頼" });
    expect(termsFor("owner")).toEqual({ instruction: "調理指示", request: "依頼", changeRequest: "変更依頼" });
  });
});
