import "server-only";
import type { AllergyStatus } from "@/lib/diet/describe";
import { MEAL_SLOTS, stapleLabel, type MealSlot } from "@/lib/diet/labels";
import { loadMasters } from "@/lib/diet/queries";
import { compareRooms } from "@/lib/diet/rooms";
import { createClient } from "@/lib/supabase/server";
import { buildDaySummary, type CountRow, type DaySummary, type RiceRow } from "./summary";

/**
 * ある日の食数・炊飯量を、DB の計算（meal_counts / rice_requirements）から読み込む。
 * 食数・炊飯量は、画面ごとに計算せず、必ず DB の同じ計算結果を使う。
 */
export async function loadDaySummary(date: string): Promise<DaySummary> {
  const supabase = await createClient();

  const [counts, rice, settings, masters] = await Promise.all([
    supabase.rpc("meal_counts", { p_date: date }),
    supabase.rpc("rice_requirements", { p_date: date }),
    supabase.from("app_settings").select("grams_per_go").maybeSingle(),
    loadMasters(supabase),
  ]);

  if (counts.error) throw new Error(`食数を計算できませんでした: ${counts.error.message}`);
  if (rice.error) throw new Error(`炊飯量を計算できませんでした: ${rice.error.message}`);
  if (settings.error) throw new Error(`設定を読み込めませんでした: ${settings.error.message}`);

  return buildDaySummary({
    counts: counts.data as unknown as CountRow[],
    rice: rice.data as unknown as RiceRow[],
    masters: {
      cookingTypes: masters.cookingTypes,
      portionSizes: masters.portionSizes,
      sideForms: masters.sideForms,
      soupForms: masters.soupForms,
    },
    gramsPerGo: Number(settings.data?.grams_per_go ?? 150),
  });
}

export interface PlatingSlotInfo {
  meal: MealSlot;
  cancelled: boolean;
  issue: string | null;
  staple: string;
  stapleColor: string;
  side: string;
  soup: string;
  signature: string;
}

export interface PlatingRosterRow {
  residentId: string;
  name: string;
  furigana: string | null;
  room: number | null;
  floor: number | null;
  allergyStatus: AllergyStatus;
  allergens: string[];
  allergyNote: string | null;
  restrictions: string[];
  utensils: string[];
  cardNote: string | null;
  meals: Partial<Record<MealSlot, PlatingSlotInfo>>;
  snack: boolean;
  hasCancelled: boolean;
  hasIssue: boolean;
  hasMealDiff: boolean;
}

/**
 * 指定日の利用者別 配膳・食箋一覧を DB の meal_plan() から読み込む。
 * 食数サマリーと同じ DB 計算結果を使うため、集計と個票が食い違わない。
 */
export async function loadDayPlatingRoster(date: string): Promise<PlatingRosterRow[]> {
  const supabase = await createClient();

  const [planRes, snackRes, masters] = await Promise.all([
    supabase.rpc("meal_plan", { p_from: date, p_to: date }),
    // おやつは、基本食箋とは別のデータ（入所中の日ごとの、あり/なし）
    supabase.rpc("snack_plan", { p_from: date, p_to: date }),
    loadMasters(supabase),
  ]);

  if (planRes.error) throw new Error(`配膳一覧を読み込めませんでした: ${planRes.error.message}`);
  if (snackRes.error) throw new Error(`おやつの一覧を読み込めませんでした: ${snackRes.error.message}`);
  const snackByResident = new Map((snackRes.data ?? []).map((r) => [r.resident_id, r.snack]));
  const planRows = planRes.data ?? [];
  if (planRows.length === 0) return [];

  const residentIds = [...new Set(planRows.map((r) => r.resident_id))];
  const profileIds = [
    ...new Set(planRows.map((r) => r.diet_profile_id).filter((id): id is string => Boolean(id))),
  ];

  const [residentsRes, allergensRes, profilesRes, restrictionsRes, utensilsRes] = await Promise.all([
    supabase
      .from("residents")
      .select("id, name, furigana, room, floor, allergy_status, allergy_note")
      .in("id", residentIds),
    supabase.from("resident_allergens").select("resident_id, allergen_id").in("resident_id", residentIds),
    profileIds.length > 0
      ? supabase.from("diet_profiles").select("id, card_note").in("id", profileIds)
      : Promise.resolve({ data: [] as Array<{ id: string; card_note: string | null }>, error: null }),
    profileIds.length > 0
      ? supabase
          .from("diet_profile_restrictions")
          .select("diet_profile_id, restriction_id")
          .in("diet_profile_id", profileIds)
      : Promise.resolve({ data: [] as Array<{ diet_profile_id: string; restriction_id: string }>, error: null }),
    profileIds.length > 0
      ? supabase
          .from("diet_profile_utensils")
          .select("diet_profile_id, utensil_id")
          .in("diet_profile_id", profileIds)
      : Promise.resolve({ data: [] as Array<{ diet_profile_id: string; utensil_id: string }>, error: null }),
  ]);

  for (const res of [residentsRes, allergensRes, profilesRes, restrictionsRes, utensilsRes]) {
    if (res.error) throw new Error(`配膳詳細を読み込めませんでした: ${res.error.message}`);
  }

  const cookingMap = new Map(masters.cookingTypes.map((c) => [c.id, c]));
  const portionMap = new Map(masters.portionSizes.map((p) => [p.id, p]));
  const sideMap = new Map(masters.sideForms.map((s) => [s.id, s]));
  const soupMap = new Map(masters.soupForms.map((s) => [s.id, s]));
  const allergenMap = new Map(masters.allergens.map((a) => [a.id, a.name]));
  const restrictionMap = new Map(masters.restrictions.map((r) => [r.id, r.name]));
  const utensilMap = new Map(masters.utensils.map((u) => [u.id, u.name]));

  const residentMap = new Map((residentsRes.data ?? []).map((r) => [r.id, r]));
  const cardNoteMap = new Map((profilesRes.data ?? []).map((p) => [p.id, p.card_note]));

  const residentAllergens = new Map<string, string[]>();
  for (const row of allergensRes.data ?? []) {
    const list = residentAllergens.get(row.resident_id) ?? [];
    list.push(allergenMap.get(row.allergen_id) ?? "（不明）");
    residentAllergens.set(row.resident_id, list);
  }

  const profileRestrictions = new Map<string, string[]>();
  for (const row of restrictionsRes.data ?? []) {
    const list = profileRestrictions.get(row.diet_profile_id) ?? [];
    const name = restrictionMap.get(row.restriction_id);
    if (name) list.push(name);
    profileRestrictions.set(row.diet_profile_id, list);
  }

  const profileUtensils = new Map<string, string[]>();
  for (const row of utensilsRes.data ?? []) {
    const list = profileUtensils.get(row.diet_profile_id) ?? [];
    const name = utensilMap.get(row.utensil_id);
    if (name) list.push(name);
    profileUtensils.set(row.diet_profile_id, list);
  }

  const planByResident = new Map<string, typeof planRows>();
  for (const row of planRows) {
    const list = planByResident.get(row.resident_id) ?? [];
    list.push(row);
    planByResident.set(row.resident_id, list);
  }

  const roster: PlatingRosterRow[] = [];

  for (const residentId of residentIds) {
    const resident = residentMap.get(residentId);
    if (!resident) continue;
    const rows = planByResident.get(residentId) ?? [];

    const meals: Partial<Record<MealSlot, PlatingSlotInfo>> = {};
    let hasCancelled = false;
    let hasIssue = false;

    const refRow =
      rows.find((r) => r.meal === "hiru" && !r.cancelled && r.diet_profile_id) ??
      rows.find((r) => !r.cancelled && r.diet_profile_id) ??
      rows.find((r) => r.diet_profile_id);
    const refProfileId = refRow?.diet_profile_id ?? null;

    for (const slot of MEAL_SLOTS) {
      const r = rows.find((item) => item.meal === slot);
      if (!r) continue;
      if (r.cancelled) hasCancelled = true;
      if (r.issue) hasIssue = true;

      const cooking = r.staple_cooking_type_id ? cookingMap.get(r.staple_cooking_type_id) : undefined;
      const portion = r.staple_portion_size_id ? portionMap.get(r.staple_portion_size_id) : undefined;
      const staple = cooking ? stapleLabel(cooking.card_label, portion?.card_label) : "—";
      const side = r.side_form_id ? (sideMap.get(r.side_form_id)?.name ?? "—") : "—";
      const soup = r.soup_form_id ? (soupMap.get(r.soup_form_id)?.name ?? "—") : "—";

      meals[slot] = {
        meal: slot,
        cancelled: r.cancelled,
        issue: r.issue,
        staple,
        stapleColor: cooking?.color ?? "#FFFFFF",
        side,
        soup,
        signature: `${staple}|${side}|${soup}`,
      };
    }

    const activeSignatures = new Set(
      MEAL_SLOTS.map((s) => meals[s])
        .filter((info): info is PlatingSlotInfo => Boolean(info && !info.cancelled && !info.issue))
        .map((info) => info.signature),
    );

    roster.push({
      residentId: resident.id,
      name: resident.name,
      furigana: resident.furigana,
      room: resident.room,
      floor: resident.floor,
      allergyStatus: resident.allergy_status,
      allergens: residentAllergens.get(resident.id) ?? [],
      allergyNote: resident.allergy_note,
      restrictions: refProfileId ? (profileRestrictions.get(refProfileId) ?? []) : [],
      utensils: refProfileId ? (profileUtensils.get(refProfileId) ?? []) : [],
      cardNote: refProfileId ? (cardNoteMap.get(refProfileId) ?? null) : null,
      meals,
      snack: snackByResident.get(resident.id) === true,
      hasCancelled,
      hasIssue,
      hasMealDiff: activeSignatures.size > 1,
    });
  }

  roster.sort((a, b) => compareRooms(a.room, b.room) || a.name.localeCompare(b.name, "ja"));
  return roster;
}
