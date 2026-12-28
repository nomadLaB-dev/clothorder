import { describe, expect, it } from "vitest";
import { resolveRequesterName } from "./requester";

const staffById = new Map([
  ["linked", { name: "看護師 A", profile_id: "p1" }],
  ["unlinked", { name: "退職者 B", profile_id: null }],
  ["missing", { name: "看護師 C", profile_id: "gone" }],
]);
const accountName = new Map([["p1", "佐藤 花子"]]);
const resolve = (staffId: string | null) => resolveRequesterName(staffId, staffById, accountName);

describe("resolveRequesterName", () => {
  it("紐付いたアカウントがあれば、アカウント名", () => {
    expect(resolve("linked")).toBe("佐藤 花子");
  });

  it("紐付けがない、またはアカウントが見つからなければ、職員名", () => {
    expect(resolve("unlinked")).toBe("退職者 B");
    expect(resolve("missing")).toBe("看護師 C");
  });

  it("職員の指定がない依頼（今の依頼）は、null", () => {
    expect(resolve(null)).toBeNull();
    expect(resolve("unknown")).toBeNull();
  });
});
