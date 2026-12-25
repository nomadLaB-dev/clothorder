import { describe, expect, it } from "vitest";
import { csvRow } from "@/lib/csv/format";
import { LOG_CSV_HEADER, MEAL_CSV_HEADER, logCsvRow, mealCsvRow, mealLabel } from "./csv";

const ctx = {
  residentNames: new Map([["r1", "山田 太郎"]]),
  accountNames: new Map([["u1", "施設花子"]]),
  archive: false,
};

describe("logCsvRow", () => {
  it("見出しと、列の数が合う", () => {
    const cells = logCsvRow(
      { created_at: "2026-12-17T00:30:05Z", table_name: "auth.users", action: "LOGIN", old_data: null, new_data: null },
      ctx,
    );
    expect(cells).toHaveLength(LOG_CSV_HEADER.length);
  });

  it("ユーザー名・ロール・職員名・利用者・操作内容・変更の前後が、1 行に出る", () => {
    const cells = logCsvRow(
      {
        created_at: "2026-12-17T00:30:05Z",
        table_name: "residents",
        action: "UPDATE",
        actor_name: "施設花子",
        actor_role: "facility",
        staff_name: "職員 A",
        resident_id: "r1",
        record_id: "r1",
        old_data: { name: "山田 太郎", room: 101 },
        new_data: { name: "山田 太郎", room: 105 },
      },
      ctx,
    );
    expect(cells).toEqual([
      "2026-12-17 09:30:05",
      "施設花子",
      "介護施設",
      "職員 A",
      "利用者",
      "利用者の情報を変更（山田 太郎）",
      "山田 太郎",
      "residents",
      "UPDATE",
      "直近",
      "部屋: 101 → 105",
      '{"name":"山田 太郎","room":101}',
      '{"name":"山田 太郎","room":105}',
    ]);
  });

  it("名前のない行（ログインなど）は、空欄。アーカイブは、保存先に出る。利用者が見つからなければ「（不明）」", () => {
    const cells = logCsvRow(
      { created_at: "2026-12-17T00:00:00Z", table_name: "auth.users", action: "LOGIN", resident_id: "gone" },
      { ...ctx, archive: true },
    );
    expect(cells[1]).toBeNull();
    expect(cells[3]).toBeNull();
    expect(cells[6]).toBe("（不明）");
    expect(cells[9]).toBe("アーカイブ");
  });

  it("パスワードの再発行は、対象のアカウント名が出る", () => {
    const cells = logCsvRow(
      { created_at: "2026-12-17T00:00:00Z", table_name: "auth.users", action: "UPDATE", record_id: "u1", new_data: { event: "password_reset" } },
      ctx,
    );
    expect(cells[5]).toBe("パスワードを再発行（施設花子）");
  });

  it("【CSV インジェクション】数式で始まる名前も、行にしたとき、無害化される", () => {
    const cells = logCsvRow(
      { created_at: "2026-12-17T00:00:00Z", table_name: "staff", action: "INSERT", actor_name: "=cmd|' /C calc'!A0", new_data: { name: "x" } },
      ctx,
    );
    expect(cells[1]).toBe("=cmd|' /C calc'!A0"); // 行の値は、そのまま
    expect(csvRow(cells).split(",")[1]).toBe("'=cmd|' /C calc'!A0"); // CSV にしたとき、先頭に ' が付く
  });
});

describe("mealCsvRow", () => {
  it("見出しと、列の数が合う", () => {
    expect(mealCsvRow({ meal_date: "2026-12-16", meal: "asa", status: "served" }, { archive: false })).toHaveLength(MEAL_CSV_HEADER.length);
  });

  it("朝昼夕・おやつを、日本語で出す。欠食は「欠食」", () => {
    expect(mealLabel("asa")).toBe("朝");
    expect(mealLabel("hiru")).toBe("昼");
    expect(mealLabel("yoru")).toBe("夕");
    expect(mealLabel("snack")).toBe("おやつ");
    expect(mealLabel("other")).toBe("other");
  });

  it("食事の内容・アレルギーが、1 行に出る", () => {
    const cells = mealCsvRow(
      {
        meal_date: "2026-12-16",
        meal: "asa",
        resident_name: "山田 太郎",
        floor: 1,
        room: 105,
        status: "served",
        staple_cooking: "軟飯",
        staple_portion: "普通",
        staple_grams: 150,
        side_form: "きざみ",
        soup_form: "具あり",
        utensils: ["スプーン", "太柄"],
        restrictions: [],
        allergy_status: "present",
        allergens: ["卵"],
        allergy_note: "加熱すれば可",
        card_note: null,
        issue: null,
      },
      { archive: true },
    );
    expect(cells).toEqual([
      "2026-12-16", "朝", "山田 太郎", 1, 105, "提供", "軟飯", "普通", 150, "きざみ", "具あり",
      "スプーン、太柄", "", "あり", "卵", "加熱すれば可", null, null, "アーカイブ",
    ]);
  });

  it("おやつの行・欠食の行・食箋が不完全な行", () => {
    const snack = mealCsvRow({ meal_date: "2026-12-16", meal: "snack", status: "served", resident_name: "A" }, { archive: false });
    expect(snack.slice(1, 2)).toEqual(["おやつ"]);
    expect(snack[6]).toBeNull();

    const cancelled = mealCsvRow({ meal_date: "2026-12-16", meal: "hiru", status: "cancelled", resident_name: "A" }, { archive: false });
    expect(cancelled[5]).toBe("欠食");

    const issue = mealCsvRow({ meal_date: "2026-12-16", meal: "yoru", status: "served", resident_name: "A", issue: "no_grams" }, { archive: false });
    expect(issue[17]).toBe("提供量が未設定です");
  });
});
