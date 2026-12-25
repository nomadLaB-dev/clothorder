import { describe, expect, it } from "vitest";
import { describeNotification, formatSlot, locationPrefix, type DescribeContext } from "./describe";

const ctx: DescribeContext = { residentId: "r1", residentName: "試験 花子", room: 301, facilityName: "サンプル施設" };

describe("formatSlot / locationPrefix", () => {
  it("日付と食事を、「12/1(火)朝食」の形にする（曜日は、暦から）", () => {
    expect(formatSlot("2026-12-01", "asa")).toBe("12/1(火)朝食");
    expect(formatSlot("2026-12-08", "yoru")).toBe("12/8(火)夕食");
    // 1/1 は、月・日が 1 桁のときの表記（0 埋めなし）と、年をまたいだ曜日を確かめるために、あえて使う
    expect(formatSlot("2027-01-01", "hiru")).toBe("1/1(金)昼食");
  });

  it("不正な日付・食事は、null", () => {
    expect(formatSlot("12/1", "asa")).toBeNull();
    expect(formatSlot("2026-12-01", "midnight")).toBeNull();
    expect(formatSlot(null, "asa")).toBeNull();
  });

  it("施設名と部屋から、「サンプル施設301号室の」を作る。足りなければ、あるものだけ", () => {
    expect(locationPrefix("サンプル施設", 301)).toBe("サンプル施設301号室の");
    expect(locationPrefix("サンプル施設", null)).toBe("サンプル施設の");
    expect(locationPrefix(null, 301)).toBe("301号室の");
    expect(locationPrefix(null, null)).toBe("");
  });
});

describe("describeNotification（承認が要る依頼が、届いた）", () => {
  it("基本食箋の変更: 施設・部屋・氏名・種類・期間", () => {
    const t = describeNotification(
      { kind: "request_received", payload: { request_kind: "diet_change", start_date: "2026-12-01", start_meal: "asa", end_date: null, end_meal: null } },
      ctx,
    );
    expect(t.headline).toBe("サンプル施設301号室の試験 花子さんの食箋変更依頼が届きました。");
    expect(t.detail).toBe("基本食箋の変更 12/1(火)朝食〜");
    expect(t.tone).toBe("normal");
    expect(t.href).toBe("/requests");
  });

  it("食事停止: 期間（終了未定も）", () => {
    const base = { request_kind: "cancellation", start_date: "2026-12-01", start_meal: "asa" };
    expect(describeNotification({ kind: "request_received", payload: { ...base, end_date: "2026-12-08", end_meal: "yoru" } }, ctx).detail).toBe(
      "食事提供中止 12/1(火)朝食〜12/8(火)夕食",
    );
    expect(describeNotification({ kind: "request_received", payload: { ...base, end_date: null, end_meal: null } }, ctx).detail).toBe(
      "食事提供中止 12/1(火)朝食〜（終了未定）",
    );
  });

  it("期間限定の変更と、再開", () => {
    expect(
      describeNotification(
        { kind: "request_received", payload: { request_kind: "temporary_change", start_date: "2026-12-05", start_meal: "asa", end_date: "2026-12-06", end_meal: "yoru" } },
        ctx,
      ).detail,
    ).toBe("食事の変更（期間限定） 12/5(土)朝食〜12/6(日)夕食");
    expect(
      describeNotification({ kind: "request_received", payload: { request_kind: "resume", end_date: "2027-02-10", end_meal: "yoru" } }, ctx).headline,
    ).toContain("食事提供再開の依頼が届きました");
  });

  it("【個人の健康情報を載せない】食事の形態やアレルギーの中身は、通知に出ない", () => {
    const t = describeNotification(
      {
        kind: "request_received",
        payload: { request_kind: "diet_change", start_date: "2026-12-01", start_meal: "asa", profile: { staple: "ミキサー" }, allergy: { status: "present" } },
      },
      ctx,
    );
    expect(JSON.stringify(t)).not.toMatch(/ミキサー|present|アレルゲン/);
  });
});

describe("describeNotification（承認なしで反映された）", () => {
  it("新規入所と再入所", () => {
    const base = { request_kind: "admission", start_date: "2026-12-01", start_meal: "asa" };
    const isNew = describeNotification({ kind: "admitted", payload: { ...base, is_new: true } }, ctx);
    expect(isNew.headline).toBe("サンプル施設301号室の試験 花子さんが新規入所しました。");
    expect(isNew.detail).toBe("新規入所 12/1(火)朝食〜");
    expect(isNew.href).toBe("/residents/r1");
    expect(describeNotification({ kind: "admitted", payload: { ...base, is_new: false } }, ctx).headline).toContain("再入所しました");
  });

  it("退所: 最後の食事と、自動で取り下げた依頼の数", () => {
    const t = describeNotification({ kind: "discharged", payload: { request_kind: "discharge", end_date: "2026-12-08", end_meal: "yoru", withdrawn_count: 2 } }, ctx);
    expect(t.headline).toBe("サンプル施設301号室の試験 花子さんが退所しました。");
    expect(t.detail).toBe("退所（食事を停止） 最後の食事 12/8(火)夕食 ／ 取り下げた依頼 2 件");
    expect(describeNotification({ kind: "discharged", payload: { end_date: "2026-12-08", end_meal: "yoru", withdrawn_count: 0 } }, ctx).detail).toBe(
      "退所（食事を停止） 最後の食事 12/8(火)夕食",
    );
  });

  it("アレルギー: 追加・変更は通常。削除は、目立たせて、確認を促す", () => {
    const added = describeNotification({ kind: "allergy_changed", payload: { direction: "added" } }, ctx);
    expect(added.headline).toBe("サンプル施設301号室の試験 花子さんのアレルギー情報が追加されました。");
    expect(added.tone).toBe("normal");
    expect(added.detail).toBeNull();

    const removed = describeNotification({ kind: "allergy_changed", payload: { direction: "removed" } }, ctx);
    expect(removed.headline).toContain("削除されました");
    expect(removed.tone).toBe("danger");
    expect(removed.detail).toContain("必ず確認");

    expect(describeNotification({ kind: "allergy_changed", payload: { direction: "changed" } }, ctx).headline).toContain("変更されました");
  });

  it("アレルギーの通知に、アレルゲンの名前や数は、出ない", () => {
    const t = describeNotification({ kind: "allergy_changed", payload: { direction: "added", allergen_ids: ["x"], before: {}, after: {} } }, ctx);
    expect(JSON.stringify(t)).not.toMatch(/allergen|卵|乳/);
  });

  it("payload が壊れていても、落ちない（見出しだけ出る）", () => {
    for (const kind of ["request_received", "admitted", "discharged", "allergy_changed"] as const) {
      const t = describeNotification({ kind, payload: null }, ctx);
      expect(t.headline).toContain("試験 花子さん");
    }
  });
});
