import { describe, expect, it } from "vitest";
import { parseDietProfileForm } from "./form";
import {
  allServedMealsSame,
  decodeMealPlan,
  encodeMealPlan,
  servedMeals,
  unifyMealValues,
  withCooking,
  type MealPlanContext,
  type MealPlanState,
} from "./meal-plan";

const NON_RICE = new Set(["western"]);
const ctx: MealPlanContext = {
  riceOf: (id) => !NON_RICE.has(id),
  defaultPortionId: "normal",
  firstCookingId: "rice",
  firstSideId: "side1",
  firstSoupId: "soup1",
};

const ALL = [1, 2, 3, 4, 5, 6, 7];
const v = (cooking = "rice", portion = "normal", side = "side1", soup = "soup1") => ({ cooking, portion, side, soup });

function state(patch: Partial<MealPlanState> = {}): MealPlanState {
  return {
    served: { asa: ALL, hiru: ALL, yoru: ALL },
    values: { asa: v(), hiru: v(), yoru: v() },
    ...patch,
  };
}

function toForm(fields: Array<[string, string]>): FormData {
  const fd = new FormData();
  for (const [k, val] of fields) fd.append(k, val);
  return fd;
}

describe("encodeMealPlan", () => {
  it("3 食とも同じ・毎日なら、共通だけ（上書きも、提供しない食事も、なし）", () => {
    expect(encodeMealPlan(state(), ctx.riceOf)).toEqual([
      ["staple_cooking_type_id", "rice"],
      ["staple_portion_size_id", "normal"],
      ["side_form_id", "side1"],
      ["soup_form_id", "soup1"],
    ]);
  });

  it("昼だけ副食が違えば、昼の副食だけを上書きする", () => {
    const fields = encodeMealPlan(state({ values: { asa: v(), hiru: v("rice", "normal", "side2"), yoru: v() } }), ctx.riceOf);
    expect(fields.filter(([k]) => k.startsWith("meal_"))).toEqual([["meal_hiru_side_form_id", "side2"]]);
  });

  it("炊き方が違えば、炊き方と量を上書きする。米を使わないなら、量は送らない", () => {
    const fields = encodeMealPlan(
      state({ values: { asa: v("western", ""), hiru: v("rice", "large"), yoru: v() } }),
      ctx.riceOf,
    );
    // 共通は、朝（米を使わない）。昼は、炊き方と量。夕は、共通と違う（米を使う）ので、炊き方と量
    expect(fields).toContainEqual(["staple_cooking_type_id", "western"]);
    expect(fields.some(([k]) => k === "staple_portion_size_id")).toBe(false);
    expect(fields).toContainEqual(["meal_hiru_staple_cooking_type_id", "rice"]);
    expect(fields).toContainEqual(["meal_hiru_staple_portion_size_id", "large"]);
    expect(fields).toContainEqual(["meal_yoru_staple_portion_size_id", "normal"]);
  });

  it("炊き方が同じで量だけ違えば、量だけを上書きする", () => {
    const fields = encodeMealPlan(state({ values: { asa: v(), hiru: v(), yoru: v("rice", "large") } }), ctx.riceOf);
    expect(fields.filter(([k]) => k.startsWith("meal_"))).toEqual([["meal_yoru_staple_portion_size_id", "large"]]);
  });

  it("朝を毎日提供しないなら、共通は、提供する最初の食事（昼）の内容", () => {
    const fields = encodeMealPlan(
      state({
        served: { asa: [], hiru: ALL, yoru: ALL },
        values: { asa: v("rice", "large"), hiru: v("rice", "normal", "side2"), yoru: v() },
      }),
      ctx.riceOf,
    );
    expect(fields).toContainEqual(["side_form_id", "side2"]);
    expect(fields).toContainEqual(["skip_asa", "daily"]);
    // 提供しない朝の内容は、送らない
    expect(fields.some(([k]) => k.startsWith("meal_asa"))).toBe(false);
    expect(fields).toContainEqual(["meal_yoru_side_form_id", "side1"]);
  });

  it("曜日を限るなら、提供しない曜日（補集合）を、weekdays で送る", () => {
    const fields = encodeMealPlan(state({ served: { asa: ALL, hiru: [1, 3, 4, 5, 6, 7], yoru: ALL } }), ctx.riceOf);
    expect(fields.filter(([k]) => k.startsWith("skip_"))).toEqual([
      ["skip_hiru", "weekdays"],
      ["skip_hiru_days", "2"],
    ]);
  });

  it("1 日も提供しない食事は、daily。提供する食事が 1 つもなくても、共通は、朝の内容で送る", () => {
    const fields = encodeMealPlan(state({ served: { asa: [], hiru: [], yoru: [] } }), ctx.riceOf);
    expect(fields).toContainEqual(["staple_cooking_type_id", "rice"]);
    expect(fields.filter(([k]) => k.startsWith("skip_"))).toEqual([
      ["skip_asa", "daily"],
      ["skip_hiru", "daily"],
      ["skip_yoru", "daily"],
    ]);
  });

  it("parseDietProfileForm に通すと、期待する JSON になる", () => {
    const r = parseDietProfileForm(
      toForm(
        encodeMealPlan(
          state({
            served: { asa: [], hiru: [1, 3, 4, 5, 6, 7], yoru: ALL },
            values: { asa: v(), hiru: v("rice", "normal", "side2"), yoru: v("western", "") },
          }),
          ctx.riceOf,
        ),
      ),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toMatchObject({
      staple_cooking_type_id: "rice",
      staple_portion_size_id: "normal",
      side_form_id: "side2",
      soup_form_id: "soup1",
      meals: { yoru: { staple_cooking_type_id: "western", side_form_id: "side1" } },
      skips: [
        { meal: "asa", weekdays: ALL },
        { meal: "hiru", weekdays: [2] },
      ],
    });
  });
});

describe("decodeMealPlan", () => {
  it("何もなければ、選択肢の先頭・量は普通・毎日で、3 食とも同じ", () => {
    const s = decodeMealPlan(undefined, ctx);
    expect(s.served).toEqual({ asa: ALL, hiru: ALL, yoru: ALL });
    expect(s.values.asa).toEqual(v());
    expect(allServedMealsSame(s)).toBe(true);
  });

  it("食事ごとの上書きは、共通に重ねる（炊き方を変えたら、量は共通から引き継がない）", () => {
    const s = decodeMealPlan(
      {
        cooking: "rice",
        portion: "large",
        side: "side1",
        soup: "soup1",
        meals: { asa: { cooking: "western" }, hiru: { side: "side2" }, yoru: { portion: "small" } },
      },
      ctx,
    );
    expect(s.values.asa).toEqual(v("western", ""));
    expect(s.values.hiru).toEqual(v("rice", "large", "side2"));
    expect(s.values.yoru).toEqual(v("rice", "small"));
    expect(allServedMealsSame(s)).toBe(false);
  });

  it("提供しない曜日は、提供する曜日の補集合になる。毎日提供しない食事は、空", () => {
    const s = decodeMealPlan({ skips: { asa: ALL, hiru: [2] } }, ctx);
    expect(s.served).toEqual({ asa: [], hiru: [1, 3, 4, 5, 6, 7], yoru: ALL });
    expect(servedMeals(s)).toEqual(["hiru", "yoru"]);
  });

  it("提供しない食事の内容が違っても、提供する食事が同じなら、同じ扱い", () => {
    const s = decodeMealPlan({ meals: { asa: { side: "side2" } }, skips: { asa: ALL } }, ctx);
    expect(allServedMealsSame(s)).toBe(true);
  });

  it("往復しても、意味が変わらない（既存の食箋 → 画面 → 送る項目 → JSON）", () => {
    const defaults = {
      cooking: "rice",
      portion: "normal",
      side: "side1",
      soup: "soup1",
      meals: { asa: { cooking: "western" }, yoru: { soup: "soup2" } },
      skips: { hiru: [2, 5] },
    };
    const r = parseDietProfileForm(toForm(encodeMealPlan(decodeMealPlan(defaults, ctx), ctx.riceOf)));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // 共通は、提供する最初の食事（朝）の内容に変わるが、食事ごとの実際の内容は、同じ
    expect(r.value.staple_cooking_type_id).toBe("western");
    expect(r.value.staple_portion_size_id).toBeNull();
    expect(r.value.meals.hiru).toEqual({ staple_cooking_type_id: "rice", staple_portion_size_id: "normal" });
    expect(r.value.meals.yoru).toEqual({ staple_cooking_type_id: "rice", staple_portion_size_id: "normal", soup_form_id: "soup2" });
    expect(r.value.skips).toEqual([{ meal: "hiru", weekdays: [2, 5] }]);
  });
});

describe("withCooking / unifyMealValues", () => {
  it("米を使わない炊き方にすると量が空になり、米を使う炊き方に戻すと、量は初期値になる", () => {
    const western = withCooking(v("rice", "large"), "western", ctx);
    expect(western.portion).toBe("");
    expect(withCooking(western, "rice", ctx).portion).toBe("normal");
    // 米を使う炊き方どうしなら、量は、そのまま
    expect(withCooking(v("rice", "large"), "rice2", ctx).portion).toBe("large");
  });

  it("そろえるときは、提供する最初の食事の内容を、全食に写す", () => {
    const s = unifyMealValues(
      state({
        served: { asa: [], hiru: ALL, yoru: ALL },
        values: { asa: v("rice", "large"), hiru: v("rice", "normal", "side2"), yoru: v() },
      }),
    );
    expect(s.values.asa).toEqual(v("rice", "normal", "side2"));
    expect(s.values.yoru).toEqual(v("rice", "normal", "side2"));
  });
});
