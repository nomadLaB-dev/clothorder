import "server-only";
import { createClient } from "@/lib/supabase/server";

/**
 * 初回設定が、まだ必要か（プロファイルが、まだ無いか）。
 * DB の is_setup_needed() に聞く（返すのは、真偽だけ。未ログインでも呼べる）。
 * DB に繋がらないなど、分からないときは、false（設定画面へ、むやみに、案内しない）。
 */
export async function isSetupNeeded(): Promise<boolean> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("is_setup_needed");
    if (error) return false;
    return data === true;
  } catch {
    return false;
  }
}
