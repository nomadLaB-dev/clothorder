import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Row } from "@/lib/db-types";
import { toJstDateString } from "@/lib/dates/jst";
import { pickProfileForDate, sortVersionsNewestFirst } from "./profile";
import type { AllergyLike, MasterLookup, ProfileLike } from "./describe";
import { toMap } from "./describe";
import { maskToWeekdays } from "./skips";

type Supabase = Awaited<ReturnType<typeof createClient>>;

function must<T>(result: { data: T | null; error: { message: string } | null }, what: string): T {
  if (result.error || result.data === null) {
    throw new Error(`${what}を読み込めませんでした: ${result.error?.message ?? "データなし"}`);
  }
  return result.data;
}

// ------------------------------------------------------------
// マスタ
// ------------------------------------------------------------
export interface Masters {
  cookingTypes: Row<"cooking_types">[];
  portionSizes: Row<"portion_sizes">[];
  staplePortions: Row<"staple_portions">[];
  sideForms: Row<"side_forms">[];
  soupForms: Row<"soup_forms">[];
  utensils: Row<"utensils">[];
  restrictions: Row<"restrictions">[];
  allergens: Row<"allergens">[];
}

export async function loadMasters(supabase?: Supabase): Promise<Masters> {
  const db = supabase ?? (await createClient());
  const order = { ascending: true } as const;

  const [ct, ps, sp, sf, so, ut, rs, al] = await Promise.all([
    db.from("cooking_types").select("*").order("sort_order", order).order("name", order),
    db.from("portion_sizes").select("*").order("sort_order", order).order("name", order),
    db.from("staple_portions").select("*"),
    db.from("side_forms").select("*").order("sort_order", order).order("name", order),
    db.from("soup_forms").select("*").order("sort_order", order).order("name", order),
    db.from("utensils").select("*").order("sort_order", order).order("name", order),
    db.from("restrictions").select("*").order("sort_order", order).order("name", order),
    db.from("allergens").select("*").order("sort_order", order).order("name", order),
  ]);

  return {
    cookingTypes: must(ct, "炊き方"),
    portionSizes: must(ps, "量"),
    staplePortions: must(sp, "提供量"),
    sideForms: must(sf, "副食の形態"),
    soupForms: must(so, "汁物の形態"),
    utensils: must(ut, "食具"),
    restrictions: must(rs, "制限"),
    allergens: must(al, "アレルゲン"),
  };
}

export function toLookup(m: Masters): MasterLookup {
  return {
    cooking: toMap(m.cookingTypes),
    portion: toMap(m.portionSizes),
    side: toMap(m.sideForms),
    soup: toMap(m.soupForms),
    utensil: toMap(m.utensils),
    restriction: toMap(m.restrictions),
    allergen: toMap(m.allergens),
  };
}

// ------------------------------------------------------------
// 利用者
// ------------------------------------------------------------
export type ProfileVersion = Row<"diet_profiles"> & ProfileLike;

export type ResidencyStatus = "resident" | "upcoming" | "left" | "pending" | "never";

export interface ResidentView {
  resident: Row<"residents">;
  periods: Array<Pick<
      Row<"residency_periods">,
      "id" | "start_date" | "start_meal" | "start_time" | "end_date" | "end_meal" | "end_time"
    >>;
  /** アレルギー（人に付く情報） */
  allergy: AllergyLike;
  /** 新しい版が先頭 */
  versions: ProfileVersion[];
  /** 今日の時点で使う版（簡易な選び方。食数の計算には使わない） */
  current: ProfileVersion | null;
  status: ResidencyStatus;
}

function statusOn(periods: ResidentView["periods"], today: string, pendingAdmission: boolean): ResidencyStatus {
  // 入所期間が 1 つもない: 入所の依頼が承認待ちか、まだ入所していない（依頼が否認・取り下げされた）
  if (periods.length === 0) return pendingAdmission ? "pending" : "never";
  const active = periods.some(
    (p) => p.start_date <= today && (p.end_date === null || today <= p.end_date),
  );
  if (active) return "resident";
  if (periods.some((p) => p.start_date > today)) return "upcoming";
  return "left";
}

/** 利用者の一覧（id を指定すると、その 1 人だけ）。部屋順の並べ替えは、呼び出し側で行う。 */
export async function loadResidentViews(options: { id?: string; ids?: string[] } = {}): Promise<ResidentView[]> {
  const supabase = await createClient();

  let residentsQuery = supabase.from("residents").select("*");
  if (options.id) residentsQuery = residentsQuery.eq("id", options.id);
  if (options.ids) residentsQuery = residentsQuery.in("id", options.ids);
  const residents = must(await residentsQuery, "利用者");
  if (residents.length === 0) return [];

  const ids = residents.map((r) => r.id);

  const [periods, profiles, utensils, restrictions, allergens, meals, skips, pendingAdmissions] = await Promise.all([
    supabase
      .from("residency_periods")
      .select("id, resident_id, start_date, start_meal, start_time, end_date, end_meal, end_time")
      .in("resident_id", ids),
    // 期間限定の食箋（exception_id あり）は、基本食箋の版ではないので、除く
    supabase.from("diet_profiles").select("*").in("resident_id", ids).is("exception_id", null),
    supabase.from("diet_profile_utensils").select("diet_profile_id, utensil_id"),
    supabase.from("diet_profile_restrictions").select("diet_profile_id, restriction_id"),
    supabase.from("resident_allergens").select("resident_id, allergen_id").in("resident_id", ids),
    supabase.from("diet_profile_meals").select("*"),
    supabase.from("diet_profile_skips").select("diet_profile_id, meal, weekday_mask"),
    supabase.from("requests").select("resident_id").eq("kind", "admission").eq("status", "pending"),
  ]);

  const periodRows = must(periods, "入所期間");
  const profileRows = must(profiles, "基本食箋");
  const utensilRows = must(utensils, "食具");
  const restrictionRows = must(restrictions, "制限");
  const allergenRows = must(allergens, "アレルゲン");
  const mealRows = must(meals, "食事ごとの上書き");
  const skipRows = must(skips, "提供しない食事");
  const pendingAdmissionIds = new Set(must(pendingAdmissions, "入所の依頼").map((r) => r.resident_id));

  const today = toJstDateString();

  return residents.map((resident) => {
    const residentPeriods = periodRows
      .filter((p) => p.resident_id === resident.id)
      .sort((a, b) => (a.start_date < b.start_date ? -1 : 1));

    const versions: ProfileVersion[] = sortVersionsNewestFirst(
      profileRows.filter((p) => p.resident_id === resident.id),
    ).map((p) => ({
      ...p,
      utensil_ids: utensilRows.filter((u) => u.diet_profile_id === p.id).map((u) => u.utensil_id),
      restriction_ids: restrictionRows
        .filter((r) => r.diet_profile_id === p.id)
        .map((r) => r.restriction_id),
      meals: mealRows.filter((m) => m.diet_profile_id === p.id),
      skips: skipRows
        .filter((k) => k.diet_profile_id === p.id)
        .map((k) => ({ meal: k.meal, weekdays: maskToWeekdays(k.weekday_mask) })),
    }));

    return {
      resident,
      allergy: {
        allergy_status: resident.allergy_status,
        allergy_note: resident.allergy_note,
        allergen_ids: allergenRows.filter((a) => a.resident_id === resident.id).map((a) => a.allergen_id),
      },
      periods: residentPeriods,
      versions,
      current: pickProfileForDate(versions, today),
      status: statusOn(residentPeriods, today, pendingAdmissionIds.has(resident.id)),
    };
  });
}
