import { describe, expect, it } from "vitest";
import { parseRequestForm } from "./form";

const RESIDENT = "11111111-1111-4111-8111-111111111111";
const EXC = "22222222-2222-4222-8222-222222222222";

function form(entries: Array<[string, string]>): FormData {
  const fd = new FormData();
  for (const [k, v] of entries) fd.append(k, v);
  return fd;
}

const STAFF = "7d0a5b9e-2f4c-4a63-9d1e-3b8c6f2a4e10";
const common: Array<[string, string]> = [["resident_id", RESIDENT], ["requested_by", STAFF]];
const profile: Array<[string, string]> = [
  ["staple_cooking_type_id", "ct1"],
  ["staple_portion_size_id", "ps1"],
  ["side_form_id", "sf1"],
  ["soup_form_id", "sp1"],
];

describe("parseRequestForm: 共通", () => {
  it("種類・利用者がないと、エラー", () => {
    expect(parseRequestForm(form([["resident_id", RESIDENT]])).ok).toBe(false);
    expect(parseRequestForm(form([["kind", "cancellation"]])).ok).toBe(false);
    expect(parseRequestForm(form([["kind", "hack"], ["resident_id", RESIDENT]])).ok).toBe(false);
    expect(parseRequestForm(form([["kind", "cancellation"], ["resident_id", "not-a-uuid"]])).ok).toBe(false);
  });

  it("伝言と、連絡元（誰から聞いたか）を、読み取る", () => {
    const r = parseRequestForm(
      form([...common, ["kind", "discharge"], ["end_date", "2026-12-22"], ["end_time", "18:00"], ["memo", " 施設を移る "]]),
    );
    expect(r.ok && r.value.memo).toBe("施設を移る");
    expect(r.ok && r.value.requested_by).toBe(STAFF);
  });
});

describe("parseRequestForm: 欠食", () => {
  it("期間の欠食", () => {
    const r = parseRequestForm(
      form([...common, ["kind", "cancellation"], ["start_date", "2026-12-03"], ["start_meal", "hiru"], ["end_date", "2026-12-04"], ["end_meal", "asa"]]),
    );
    expect(r).toMatchObject({ ok: true, value: { start_date: "2026-12-03", start_meal: "hiru", end_date: "2026-12-04", end_meal: "asa" } });
  });

  it("終了未定は、終了を送らない", () => {
    const r = parseRequestForm(
      form([...common, ["kind", "cancellation"], ["start_date", "2026-12-20"], ["start_meal", "asa"], ["indefinite", "on"], ["end_date", "2026-12-25"], ["end_meal", "yoru"]]),
    );
    expect(r.ok && r.value.end_date).toBeNull();
    expect(r.ok && r.value.end_meal).toBeNull();
  });

  it("終了が空で、未定にもチェックがないと、エラー", () => {
    const r = parseRequestForm(form([...common, ["kind", "cancellation"], ["start_date", "2026-12-20"], ["start_meal", "asa"]]));
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toContain("終了未定");
  });

  it("終了が開始より前だと、エラー（食事の単位で比べる）", () => {
    const base: Array<[string, string]> = [...common, ["kind", "cancellation"], ["start_date", "2026-12-04"], ["start_meal", "hiru"], ["end_date", "2026-12-04"]];
    expect(parseRequestForm(form([...base, ["end_meal", "asa"]])).ok).toBe(false);
    expect(parseRequestForm(form([...base, ["end_meal", "hiru"]])).ok).toBe(true); // 同じ食事は、1 食だけの欠食
  });

  it("存在しない日付・食事の指定漏れは、エラー", () => {
    expect(parseRequestForm(form([...common, ["kind", "cancellation"], ["start_date", "2026-02-30"], ["start_meal", "asa"], ["indefinite", "on"]])).ok).toBe(false);
    expect(parseRequestForm(form([...common, ["kind", "cancellation"], ["start_date", "2026-12-03"], ["indefinite", "on"]])).ok).toBe(false);
  });
});

describe("parseRequestForm: 期間限定の変更", () => {
  const dates: Array<[string, string]> = [["start_date", "2026-12-05"], ["start_meal", "asa"], ["end_date", "2026-12-06"], ["end_meal", "yoru"]];

  it("期間中の食箋を、基本食箋と同じ形（profile）で送る", () => {
    const r = parseRequestForm(
      form([
        ...common, ["kind", "temporary_change"], ...dates, ...profile,
        ["card_note", "お粥"], ["utensil_ids", "u1"], ["restriction_ids", "r1"],
        ["meal_yoru_side_form_id", "sf-kizami"], ["skip_asa", "weekdays"], ["skip_asa_days", "6"], ["skip_asa_days", "7"],
      ]),
    );
    expect(r).toMatchObject({
      ok: true,
      value: {
        kind: "temporary_change",
        start_date: "2026-12-05", start_meal: "asa", end_date: "2026-12-06", end_meal: "yoru",
        payload: {
          profile: {
            staple_cooking_type_id: "ct1", staple_portion_size_id: "ps1", side_form_id: "sf1", soup_form_id: "sp1",
            card_note: "お粥", utensil_ids: ["u1"], restriction_ids: ["r1"],
            meals: { yoru: { side_form_id: "sf-kizami" } },
            skips: [{ meal: "asa", weekdays: [6, 7] }],
          },
        },
      },
    });
    expect(r.ok && "override" in r.value.payload).toBe(false);
  });

  it("主食・副食・汁物のどれかがないと、エラー（基本食箋と同じ検査）", () => {
    const r = parseRequestForm(form([...common, ["kind", "temporary_change"], ...dates, ["side_form_id", "sf1"], ["soup_form_id", "sp1"]]));
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toContain("主食の炊き方");
  });

  it("終了が開始より前だと、エラー", () => {
    const r = parseRequestForm(
      form([...common, ["kind", "temporary_change"], ["start_date", "2026-12-06"], ["start_meal", "yoru"], ["end_date", "2026-12-06"], ["end_meal", "asa"], ...profile]),
    );
    expect(r.ok).toBe(false);
  });

  it("終了がないと、エラー（期間限定は、終了が必須）", () => {
    const r = parseRequestForm(form([...common, ["kind", "temporary_change"], ["start_date", "2026-12-05"], ["start_meal", "asa"], ...profile]));
    expect(r.ok).toBe(false);
  });
});

describe("parseRequestForm: おやつの変更", () => {
  const permanent: Array<[string, string]> = [
    ...common,
    ["kind", "snack_change"],
    ["period", "permanent"],
    ["start_date", "2026-12-20"],
  ];
  const limited: Array<[string, string]> = [
    ...common,
    ["kind", "snack_change"],
    ["period", "limited"],
    ["start_date", "2026-12-20"],
    ["end_date", "2026-12-22"],
  ];
  const days = (...d: number[]): Array<[string, string]> => d.map((n) => ["snack_weekdays", String(n)]);

  it("ずっと: 開始日から（終了日は、持たない。食事も、持たない）。あり の曜日が payload になる", () => {
    const r = parseRequestForm(form([...permanent, ...days(5, 1, 3)]));
    expect(r).toMatchObject({
      ok: true,
      value: { kind: "snack_change", start_date: "2026-12-20", start_meal: null, end_date: null, end_meal: null, payload: { weekdays: [1, 3, 5] } },
    });
  });

  it("ずっと: 入力にある終了日は、無視する", () => {
    const r = parseRequestForm(form([...permanent, ["end_date", "2026-12-22"], ...days(1)]));
    expect(r).toMatchObject({ ok: true, value: { end_date: null } });
  });

  it("期間限定: 開始日〜終了日と、あり の曜日", () => {
    const r = parseRequestForm(form([...limited, ...days(2, 4)]));
    expect(r).toMatchObject({ ok: true, value: { start_date: "2026-12-20", end_date: "2026-12-22", end_meal: null, payload: { weekdays: [2, 4] } } });
  });

  it("曜日を 1 つも選ばないと、なし（空の配列）", () => {
    expect(parseRequestForm(form(permanent))).toMatchObject({ ok: true, value: { payload: { weekdays: [] } } });
  });

  it("同じ曜日が重なっても、1 つにまとめる", () => {
    expect(parseRequestForm(form([...permanent, ...days(2, 2, 7)]))).toMatchObject({ ok: true, value: { payload: { weekdays: [2, 7] } } });
  });

  it("期間（ずっと／期間限定）の指定がない・不正だと、エラー", () => {
    expect(parseRequestForm(form([...common, ["kind", "snack_change"], ["start_date", "2026-12-20"]])).ok).toBe(false);
    expect(parseRequestForm(form([...common, ["kind", "snack_change"], ["period", "x"], ["start_date", "2026-12-20"]])).ok).toBe(false);
  });

  it("曜日が 1〜7 の整数でないと、エラー", () => {
    for (const bad of ["0", "8", "1.5", "月", ""]) {
      expect(parseRequestForm(form([...permanent, ["snack_weekdays", bad]])).ok).toBe(false);
    }
  });

  it("開始日がない・存在しない日付だと、エラー", () => {
    expect(parseRequestForm(form([...common, ["kind", "snack_change"], ["period", "permanent"]])).ok).toBe(false);
    expect(parseRequestForm(form([...common, ["kind", "snack_change"], ["period", "permanent"], ["start_date", "2026-02-30"]])).ok).toBe(false);
  });

  it("期間限定: 終了日がない・存在しないと、エラー", () => {
    expect(parseRequestForm(form(limited.filter(([k]) => k !== "end_date"))).ok).toBe(false);
    expect(parseRequestForm(form([...limited.filter(([k]) => k !== "end_date"), ["end_date", "2026-02-30"]])).ok).toBe(false);
  });

  it("期間限定: 終了日が開始日より前だと、エラー（同じ日は、1 日だけの期間限定）", () => {
    const head = limited.filter(([k]) => k !== "end_date");
    expect(parseRequestForm(form([...head, ["end_date", "2026-12-19"]])).ok).toBe(false);
    expect(parseRequestForm(form([...head, ["end_date", "2026-12-20"]])).ok).toBe(true);
  });
});

describe("parseRequestForm: 入所のときの、最初のおやつ", () => {
  const admission: Array<[string, string]> = [...common, ["kind", "admission"], ["start_date", "2026-12-20"], ["start_time", "10:00"], ["allergy_status", "none"], ...profile];

  it("おやつは、基本食箋とは別の項目（snack のチェックが、profile.snack になる）", () => {
    const on = parseRequestForm(form([...admission, ["snack", "on"]]));
    expect(on.ok && (on.value.payload.profile as { snack: boolean }).snack).toBe(true);
    const off = parseRequestForm(form(admission));
    expect(off.ok && (off.value.payload.profile as { snack: boolean }).snack).toBe(false);
  });
});

describe("parseRequestForm: 再開・退所", () => {
  it("再開: 終わらせる欠食と、欠食の最後の食事", () => {
    const r = parseRequestForm(form([...common, ["kind", "resume"], ["exception_id", EXC], ["end_date", "2027-02-10"], ["end_meal", "yoru"]]));
    expect(r).toMatchObject({ ok: true, value: { end_date: "2027-02-10", end_meal: "yoru", payload: { exception_id: EXC } } });
  });

  it("再開: 欠食を選んでいないと、エラー", () => {
    expect(parseRequestForm(form([...common, ["kind", "resume"], ["end_date", "2027-02-10"], ["end_meal", "yoru"]])).ok).toBe(false);
  });

  it("退所: 日付と時刻が必須。食事は、時刻から DB が決める（フォームの食事は、使わない）", () => {
    expect(parseRequestForm(form([...common, ["kind", "discharge"], ["end_date", "2026-12-22"]])).ok).toBe(false);
    expect(parseRequestForm(form([...common, ["kind", "discharge"], ["end_date", "2026-12-22"], ["end_time", "25:00"]])).ok).toBe(false);
    expect(parseRequestForm(form([...common, ["kind", "discharge"], ["end_date", "2026-12-22"], ["end_meal", "yoru"]])).ok).toBe(false);
    const r = parseRequestForm(form([...common, ["kind", "discharge"], ["end_date", "2026-12-22"], ["end_time", "07:30"], ["end_meal", "yoru"]]));
    expect(r).toMatchObject({ ok: true, value: { end_date: "2026-12-22", end_meal: null, payload: { time: "07:30" } } });
  });
});

describe("parseRequestForm: 基本食箋・アレルギー・入所", () => {
  it("基本食箋の変更: 開始と、食箋", () => {
    const r = parseRequestForm(form([...common, ["kind", "diet_change"], ["start_date", "2026-12-10"], ["start_meal", "hiru"], ...profile]));
    expect(r.ok && r.value.start_meal).toBe("hiru");
    expect(r.ok && (r.value.payload.profile as { staple_cooking_type_id: string }).staple_cooking_type_id).toBe("ct1");
  });

  it("基本食箋の変更: 炊き方がないと、エラー", () => {
    expect(parseRequestForm(form([...common, ["kind", "diet_change"], ["start_date", "2026-12-10"], ["start_meal", "hiru"], ["side_form_id", "s"], ["soup_form_id", "o"]])).ok).toBe(false);
  });

  it("アレルギーの変更: 日付は不要。確認状況は、必須", () => {
    expect(parseRequestForm(form([...common, ["kind", "allergy_change"]])).ok).toBe(false);
    const r = parseRequestForm(form([...common, ["kind", "allergy_change"], ["allergy_status", "present"], ["allergen_ids", "a1"]]));
    expect(r.ok && r.value.start_date).toBeNull();
    expect(r.ok && r.value.payload).toEqual({ allergy: { status: "present", allergen_ids: ["a1"], note: null } });
  });

  it("入所: 食箋とアレルギーの両方が必要", () => {
    const entries: Array<[string, string]> = [...common, ["kind", "admission"], ["start_date", "2027-06-01"], ["start_time", "12:00"], ...profile];
    expect(parseRequestForm(form(entries)).ok).toBe(false); // アレルギーがない
    const r = parseRequestForm(form([...entries, ["allergy_status", "none"]]));
    expect(r.ok && Object.keys(r.value.payload).sort()).toEqual(["allergy", "profile", "time"]);
    expect(r.ok && r.value.start_meal).toBeNull(); // 最初の食事は、時刻から DB が決める
  });

  it("入所: 時刻が必須。食事を渡しても、時刻の代わりにならない", () => {
    const entries: Array<[string, string]> = [...common, ["kind", "admission"], ["start_date", "2027-06-01"], ["allergy_status", "none"], ...profile];
    expect(parseRequestForm(form(entries)).ok).toBe(false);
    expect(parseRequestForm(form([...entries, ["start_meal", "asa"]])).ok).toBe(false);
    expect(parseRequestForm(form([...entries, ["start_time", "12:00"]])).ok).toBe(true);
  });

  it("依頼元の職員は、必須（選ばない・UUID でない値は、エラー）", () => {
    const withoutStaff: Array<[string, string]> = [["resident_id", RESIDENT]];
    const base: Array<[string, string]> = [["kind", "cancellation"], ["start_date", "2026-12-03"], ["start_meal", "hiru"], ["end_date", "2026-12-04"], ["end_meal", "asa"]];
    expect(parseRequestForm(form([...withoutStaff, ...base])).ok).toBe(false);
    expect(parseRequestForm(form([...withoutStaff, ["requested_by", "看護師 A"], ...base])).ok).toBe(false);
    expect(parseRequestForm(form([...common, ...base])).ok).toBe(true);
  });
});
