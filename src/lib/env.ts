/**
 * 公開してよい環境変数（ブラウザにも渡る）。
 * 未設定のまま動かさないよう、起動時にエラーにする。
 * サービスロールキー（SUPABASE_SERVICE_ROLE_KEY）は、ここでは扱わない
 * （アカウント管理・初期セットアップ `/setup`・Slack Webhook 設定読み取りの 3 か所のみ、src/lib/supabase/admin.ts 経由で使う）。
 */
function required(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(
      `${name} が設定されていません。.env.local を作成してください（.env.example を参照）。`,
    );
  }
  return value;
}

export const env = {
  supabaseUrl: required("NEXT_PUBLIC_SUPABASE_URL", process.env.NEXT_PUBLIC_SUPABASE_URL),
  supabaseAnonKey: required(
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  ),
};
