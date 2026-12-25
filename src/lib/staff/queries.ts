import "server-only";
import type { Row } from "@/lib/db-types";
import { createClient } from "@/lib/supabase/server";

export type StaffRow = Row<"staff">;

/** 職員マスタ。並び順 → 名前の順。onlyActive なら、有効な職員だけ（依頼元の選択肢用） */
export async function loadStaff(options: { onlyActive?: boolean } = {}): Promise<StaffRow[]> {
  const supabase = await createClient();
  let query = supabase.from("staff").select("*");
  if (options.onlyActive) query = query.eq("is_active", true);
  const { data, error } = await query.order("sort_order").order("name");
  if (error) throw new Error(`職員を読み込めませんでした: ${error.message}`);
  return data ?? [];
}
