import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Row } from "@/lib/db-types";
import type { CandidateRow } from "./eligibility";

export interface LeftoverView {
  leftover: Row<"leftovers">;
  allergenIds: string[];
}

/** 余りの一覧。status を指定すると、その状態だけ（保管中: active、履歴: それ以外） */
export async function loadLeftovers(options: { active: boolean }): Promise<LeftoverView[]> {
  const supabase = await createClient();

  let query = supabase.from("leftovers").select("*");
  query = options.active ? query.eq("status", "active") : query.neq("status", "active");
  const { data, error } = await query.order("expires_on").order("name").limit(300);
  if (error) throw new Error(`余りを読み込めませんでした: ${error.message}`);
  if (!data || data.length === 0) return [];

  const { data: links, error: linkError } = await supabase
    .from("leftover_allergens")
    .select("leftover_id, allergen_id")
    .in("leftover_id", data.map((l) => l.id));
  if (linkError) throw new Error(`アレルゲンを読み込めませんでした: ${linkError.message}`);

  return data.map((leftover) => ({
    leftover,
    allergenIds: (links ?? []).filter((x) => x.leftover_id === leftover.id).map((x) => x.allergen_id),
  }));
}

export interface UseRecord {
  id: string;
  residentId: string;
  residentName: string;
  quantity: number;
  usedAt: string;
  recordedByName: string | null;
  note: string | null;
}

export interface LeftoverDetail extends LeftoverView {
  uses: UseRecord[];
  candidates: CandidateRow[];
  residents: Array<{ id: string; name: string; room: number | null }>;
  createdByName: string | null;
  closedByName: string | null;
}

export async function loadLeftoverDetail(id: string): Promise<LeftoverDetail | null> {
  const supabase = await createClient();

  const { data: leftover, error } = await supabase.from("leftovers").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`余りを読み込めませんでした: ${error.message}`);
  if (!leftover) return null;

  const [links, uses, candidates, residents, profiles] = await Promise.all([
    supabase.from("leftover_allergens").select("allergen_id").eq("leftover_id", id),
    supabase.from("leftover_uses").select("*").eq("leftover_id", id).order("used_at", { ascending: false }),
    leftover.status === "active"
      ? supabase.rpc("leftover_candidates", { p_leftover_id: id })
      : Promise.resolve({ data: [] as CandidateRow[], error: null }),
    supabase.from("residents").select("id, name, room"),
    supabase.from("profiles").select("id, display_name"),
  ]);

  for (const r of [links, uses, candidates, residents, profiles]) {
    if (r.error) throw new Error(`読み込めませんでした: ${r.error.message}`);
  }

  const residentList = residents.data ?? [];
  const residentName = new Map(residentList.map((r) => [r.id, r.name]));
  const staffName = new Map((profiles.data ?? []).map((p) => [p.id, p.display_name]));

  return {
    leftover,
    allergenIds: (links.data ?? []).map((l) => l.allergen_id),
    uses: (uses.data ?? []).map((u) => ({
      id: u.id,
      residentId: u.resident_id,
      residentName: residentName.get(u.resident_id) ?? "（不明）",
      quantity: u.quantity,
      usedAt: u.used_at,
      recordedByName: u.recorded_by ? (staffName.get(u.recorded_by) ?? null) : null,
      note: u.note,
    })),
    candidates: (candidates.data ?? []) as CandidateRow[],
    residents: residentList,
    createdByName: leftover.created_by ? (staffName.get(leftover.created_by) ?? null) : null,
    closedByName: leftover.closed_by ? (staffName.get(leftover.closed_by) ?? null) : null,
  };
}

/** 保管中の余りのうち、賞味期限が切れているもの・近いものの数（一覧の上の表示用） */
export async function loadActiveLeftoverDates(): Promise<Array<{ expires_on: string }>> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("leftovers").select("expires_on").eq("status", "active");
  if (error) return [];
  return data ?? [];
}
