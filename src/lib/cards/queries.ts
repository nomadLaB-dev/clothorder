import "server-only";
import { addDays } from "@/lib/dates/jst";
import { loadMasters } from "@/lib/diet/queries";
import { createClient } from "@/lib/supabase/server";
import {
  buildCardContent,
  cardKey,
  pickReference,
  type CardContent,
  type CardLookup,
  type PlanRow,
} from "./content";
import { planReprints, type DayCard, type LastPrint, type ReprintPlan, type ResidentCards } from "./reprint";

/** 「いつまでの札」を調べるか。今日から、この日数ぶん先まで（今日を含めて 7 日） */
export const HORIZON_DAYS = 7;

/** 札の対象の利用者（planReprints が、部屋・氏名を足す） */
export interface CardResident {
  id: string;
}

export interface CardPlan {
  from: string;
  to: string;
  plan: ReprintPlan<CardResident>;
}

function must<T>(result: { data: T | null; error: { message: string } | null }, what: string): T {
  if (result.error || result.data === null) {
    throw new Error(`${what}を読み込めませんでした: ${result.error?.message ?? "データなし"}`);
  }
  return result.data;
}

/**
 * from から HORIZON_DAYS 日ぶんの、食札の要・不要を調べる。
 * 食箋の中身は、食数・炊飯量と同じ、DB の meal_plan() から読む（札だけ別の計算はしない）。
 */
export async function loadCardPlan(options: { from: string }): Promise<CardPlan> {
  const supabase = await createClient();
  const from = options.from;
  const to = addDays(from, HORIZON_DAYS - 1);

  const [masters, residents, plan, profiles, profileUtensils, last] = await Promise.all([
    loadMasters(supabase),
    supabase.from("residents").select("id, name, room"),
    supabase.rpc("meal_plan", { p_from: from, p_to: to }),
    supabase.from("diet_profiles").select("id, card_note"),
    supabase.from("diet_profile_utensils").select("diet_profile_id, utensil_id"),
    supabase.rpc("latest_card_prints"),
  ]);

  const residentRows = must(residents, "利用者");
  const planRows = must(plan, "食箋の計算");
  const profileRows = must(profiles, "基本食箋");
  const utensilLinks = must(profileUtensils, "食具");
  const lastRows = must(last, "印刷の記録");

  const lookup: CardLookup = {
    cooking: new Map(masters.cookingTypes.map((c) => [c.id, c])),
    portion: new Map(masters.portionSizes.map((p) => [p.id, p])),
    side: new Map(masters.sideForms.map((s) => [s.id, s])),
    soup: new Map(masters.soupForms.map((s) => [s.id, s])),
  };
  const utensilName = new Map(masters.utensils.map((u) => [u.id, u.name]));
  const cardNoteOf = new Map(profileRows.map((p) => [p.id, p.card_note]));

  const rowsByResident = new Map<string, Map<string, PlanRow[]>>();
  for (const r of planRows) {
    const byDate = rowsByResident.get(r.resident_id) ?? new Map<string, PlanRow[]>();
    const list = byDate.get(r.plan_date) ?? [];
    list.push({
      meal: r.meal,
      cancelled: r.cancelled,
      diet_profile_id: r.diet_profile_id,
      staple_cooking_type_id: r.staple_cooking_type_id,
      staple_portion_size_id: r.staple_portion_size_id,
      side_form_id: r.side_form_id,
      soup_form_id: r.soup_form_id,
      issue: r.issue,
    });
    byDate.set(r.plan_date, list);
    rowsByResident.set(r.resident_id, byDate);
  }

  const dates = Array.from({ length: HORIZON_DAYS }, (_, i) => addDays(from, i));

  const cards: ResidentCards<{ id: string }>[] = residentRows.flatMap((resident) => {
    const byDate = rowsByResident.get(resident.id);
    if (!byDate) return [];

    const days: DayCard[] = dates.map((date) => {
      const rows = byDate.get(date) ?? [];
      const profileId = pickReference(rows)?.diet_profile_id ?? null;
      const built = buildCardContent({
        name: resident.name,
        rows,
        cardNote: profileId ? (cardNoteOf.get(profileId) ?? null) : null,
        utensils: profileId
          ? utensilLinks
              .filter((u) => u.diet_profile_id === profileId)
              .map((u) => utensilName.get(u.utensil_id))
              .filter((n): n is string => Boolean(n))
          : [],
        lookup,
      });
      return {
        date,
        content: built?.content ?? null,
        key: built ? cardKey(built.content) : null,
        issue: built?.issue ?? null,
      };
    });

    return [{ resident: { id: resident.id, name: resident.name, room: resident.room }, days }];
  });

  const lastPrints = new Map<string, LastPrint>(
    lastRows.map((l) => [l.resident_id, { content_key: l.content_key, printed_at: l.printed_at }]),
  );

  return { from, to, plan: planReprints(cards, lastPrints, (r) => r.id) };
}

/** 印刷する札（選んだ人の分）。要刷り直しの人と、刷り直し不要の人の、両方から選べる。 */
export function pickEntries(plan: ReprintPlan<CardResident>, ids: ReadonlySet<string>) {
  return [...plan.needs, ...plan.same].filter((e) => ids.has(e.resident.id));
}

export type { CardContent };
