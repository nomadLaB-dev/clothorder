import { describe, expect, it } from "vitest";
import { diffRequestLines } from "@/lib/requests/describe";
import { describeChange, formatSlotShort, rowToLine } from "./message";

const diff = diffRequestLines(
  ["主食: 軟飯", "副食: 普通", "汁物: 具あり"],
  ["主食: ミキサー食", "副食: 普通", "汁物: 具あり", "食具: スプーン"],
);

describe("formatSlotShort", () => {
  it("「12/1 朝食」（曜日なし・0 埋めなし）。食事が不明なら、日付だけ", () => {
    expect(formatSlotShort("2026-12-01", "asa")).toBe("12/1 朝食");
    expect(formatSlotShort("2026-12-08", "yoru")).toBe("12/8 夕食");
    expect(formatSlotShort("2026-12-08", null)).toBe("12/8");
    expect(formatSlotShort("12/1", "asa")).toBeNull();
  });
});

describe("rowToLine", () => {
  it("変更前があれば「前→後」。なかった項目は（なし）", () => {
    expect(rowToLine(diff[0], true)).toBe("主食：軟飯→ミキサー食");
    expect(rowToLine(diff[3], true)).toBe("食具：（なし）→スプーン");
    expect(rowToLine(diff[0], false)).toBe("主食：ミキサー食");
  });
});

describe("describeChange", () => {
  const dates = { start_date: "2026-12-01", start_meal: "asa", end_date: null, end_meal: null };

  it("基本食箋の変更: 変わった項目だけを「前→後」で出す", () => {
    const c = describeChange({
      kind: "request_received",
      payload: { request_kind: "diet_change", ...dates },
      rows: diff,
      hasBefore: true,
    });
    expect(c).toEqual({
      title: "変更依頼が届きました",
      danger: false,
      changeDate: "12/1 朝食～",
      lines: ["主食：軟飯→ミキサー食", "食具：（なし）→スプーン"],
    });
  });

  it("変更前が分からなければ、変更後を全部出す", () => {
    const c = describeChange({
      kind: "request_received",
      payload: { request_kind: "diet_change", ...dates },
      rows: diffRequestLines([], ["主食: ミキサー食", "副食: 普通"]),
      hasBefore: false,
    });
    expect(c.lines).toEqual(["主食：ミキサー食", "副食：普通"]);
  });

  it("期間限定は、終了まで。欠食は、終了未定も。再開は「まで中止」", () => {
    const temp = describeChange({
      kind: "request_received",
      payload: { request_kind: "temporary_change", ...dates, end_date: "2026-12-03", end_meal: "yoru" },
      rows: diff,
      hasBefore: true,
    });
    expect(temp.changeDate).toBe("12/1 朝食～12/3 夕食");

    const cancel = describeChange({ kind: "request_received", payload: { request_kind: "cancellation", ...dates }, rows: [], hasBefore: false });
    expect(cancel.changeDate).toBe("12/1 朝食～（終了未定）");
    expect(cancel.lines).toEqual(["食事提供の中止"]);

    const resume = describeChange({
      kind: "request_received",
      payload: { request_kind: "resume", end_date: "2026-12-03", end_meal: "yoru" },
      rows: [],
      hasBefore: false,
    });
    expect(resume.changeDate).toBe("12/3 夕食まで中止");
    expect(resume.lines).toEqual(["食事提供の再開"]);
  });

  it("内容を読み取れなかったときも、見出し・変更日は出す", () => {
    const c = describeChange({ kind: "request_received", payload: { request_kind: "diet_change", ...dates }, rows: null, hasBefore: false });
    expect(c.changeDate).toBe("12/1 朝食～");
    expect(c.lines[0]).toContain("アプリで確認");
  });

  it("入所・退所", () => {
    const admitted = describeChange({
      kind: "admitted",
      payload: { is_new: true, request_kind: "admission", ...dates },
      rows: diffRequestLines([], ["主食: 普通", "アレルギー: なし"]),
      hasBefore: false,
    });
    expect(admitted.title).toBe("新規入所を反映しました");
    expect(admitted.lines).toEqual(["主食：普通", "アレルギー：なし"]);
    expect(describeChange({ kind: "admitted", payload: { is_new: false }, rows: [], hasBefore: false }).title).toBe("再入所を反映しました");

    const discharged = describeChange({
      kind: "discharged",
      payload: { end_date: "2026-12-01", end_meal: "yoru", withdrawn_count: 2 },
      rows: null,
      hasBefore: false,
    });
    expect(discharged.title).toBe("退所を反映しました");
    expect(discharged.changeDate).toBe("12/1 夕食（最後の食事）");
    expect(discharged.lines).toEqual(["退所", "取り下げた依頼：2件"]);
  });

  it("アレルギー: 中身を「前→後」で出す。削除だけ警告", () => {
    const rows = diffRequestLines(["アレルギー: あり（卵・えび）"], ["アレルギー: あり（卵）"]);
    const removed = describeChange({ kind: "allergy_changed", payload: { direction: "removed" }, rows, hasBefore: true });
    expect(removed.title).toBe("アレルギー情報が変更されました");
    expect(removed.lines).toEqual(["アレルギー：あり（卵・えび）→あり（卵）"]);
    expect(removed.danger).toBe(true);
    expect(removed.changeDate).toBeNull();
    expect(describeChange({ kind: "allergy_changed", payload: { direction: "added" }, rows, hasBefore: true }).danger).toBe(false);
  });
});
