import "server-only";
import { loadMasters } from "@/lib/diet/queries";
import { createClient } from "@/lib/supabase/server";
import { buildOnboarding, type OnboardingInput, type OnboardingItem } from "./checklist";

/**
 * 「はじめの設定」の進み具合を読み込む。システム管理者だけが呼ぶこと
 * （アカウント一覧 list_accounts() は、DB が、システム管理者にだけ行を返す）。
 */
export async function loadOnboarding(): Promise<OnboardingItem[]> {
  const supabase = await createClient();

  const [ws, staff, accounts, residents, masters] = await Promise.all([
    supabase.from("app_settings").select("facility_name, kitchen_name").single(),
    supabase.from("staff").select("id", { count: "exact", head: true }).eq("is_active", true),
    supabase.rpc("list_accounts"),
    // 検食の行（migration が作る）は、登録した利用者として数えない
    supabase.from("residents").select("id", { count: "exact", head: true }).eq("is_tasting", false),
    loadMasters(supabase),
  ]);

  if (ws.error || !ws.data) throw new Error("施設の設定を読み込めませんでした。");
  if (staff.error) throw new Error(`職員を数えられませんでした: ${staff.error.message}`);
  if (accounts.error) throw new Error(`アカウントを読み込めませんでした: ${accounts.error.message}`);
  if (residents.error) throw new Error(`利用者を数えられませんでした: ${residents.error.message}`);

  const input: OnboardingInput = {
    facilityName: ws.data.facility_name,
    kitchenName: ws.data.kitchen_name,
    activeStaffCount: staff.count ?? 0,
    activeAccountRoles: (accounts.data ?? []).filter((a) => a.is_active).map((a) => a.role),
    riceCookingIds: masters.cookingTypes.filter((c) => c.is_rice && c.is_active).map((c) => c.id),
    portionIds: masters.portionSizes.filter((p) => p.is_active).map((p) => p.id),
    staplePairs: masters.staplePortions.map((s) => ({ cookingId: s.cooking_type_id, portionId: s.portion_size_id })),
    residentCount: residents.count ?? 0,
  };
  return buildOnboarding(input);
}
