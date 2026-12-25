/**
 * 開発用のワークスペースと、ロールごとのテストユーザーを作る（ローカルの Supabase 専用）。
 *
 *   npm run seed:dev            … 無ければ作る。既にあるユーザーはそのまま
 *   npm run seed:dev -- --reset … 既存の開発ユーザーのパスワードを作り直す
 *
 * ・パスワードは毎回ランダムに生成し、作成時に 1 度だけ表示する（コードにもファイルにも残さない）。
 * ・接続先が localhost / 127.0.0.1 でなければ、実行を拒否する（本番を壊さないため）。
 * ・サービスロールキーを使う。アプリ本体では、アカウント管理（src/lib/supabase/admin.ts）だけが使う。
 */
import { randomInt } from "node:crypto";
import { existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/lib/database.types";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.error(
    [
      "NEXT_PUBLIC_SUPABASE_URL と SUPABASE_SERVICE_ROLE_KEY が必要です。",
      "ローカルの値は、`supabase status -o env` で確認できます（.env.local に書いてください）。",
    ].join("\n"),
  );
  process.exit(1);
}

const host = new URL(url).hostname;
if (!["127.0.0.1", "localhost", "::1", "[::1]"].includes(host)) {
  console.error(`接続先が、ローカルではありません（${host}）。開発用ユーザーは、ローカルにだけ作れます。`);
  process.exit(1);
}

const reset = process.argv.includes("--reset");
const admin = createClient<Database>(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const SITE_NAME = "開発用 施設 × 厨房";

const DEV_USERS: ReadonlyArray<{
  email: string;
  displayName: string;
  role: Database["public"]["Enums"]["user_role"];
}> = [
  { email: "owner@clothorder.test", displayName: "開発 システム管理者", role: "owner" },
  { email: "facility@clothorder.test", displayName: "開発 介護施設", role: "facility" },
  { email: "kitchen@clothorder.test", displayName: "開発 厨房", role: "kitchen" },
];

/** 英大文字・小文字・数字を必ず含む、紛らわしい文字（0/O、1/l/I）を避けた 16 文字 */
function generatePassword(): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const digits = "23456789";
  const all = upper + lower + digits;
  const pick = (chars: string) => chars[randomInt(chars.length)];
  const chars = [pick(upper), pick(lower), pick(digits)];
  while (chars.length < 16) chars.push(pick(all));
  // シャッフル（Fisher-Yates）
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

/** 施設の名前が、初期値（（未設定））のままのときだけ、開発用の名前にする（設定済みの名前は、上書きしない） */
async function ensureSiteNames(): Promise<void> {
  const { error } = await admin
    .from("app_settings")
    .update({ name: SITE_NAME, facility_name: "開発用 施設", kitchen_name: "開発用 厨房" })
    .eq("id", true)
    .eq("name", "（未設定）");
  if (error) throw error;
}

async function findUserIdByEmail(email: string): Promise<string | null> {
  // 開発用なので、先頭の 1000 件から探せば十分
  const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (error) throw error;
  return data.users.find((u) => u.email === email)?.id ?? null;
}

async function main() {
  await ensureSiteNames();
  const created: Array<{ email: string; role: string; password: string }> = [];

  for (const u of DEV_USERS) {
    const existingId = await findUserIdByEmail(u.email);

    if (existingId && !reset) {
      console.log(`既にあります: ${u.email}`);
      continue;
    }

    const password = generatePassword();
    let userId = existingId;

    if (existingId) {
      const { error } = await admin.auth.admin.updateUserById(existingId, { password });
      if (error) throw error;
    } else {
      const { data, error } = await admin.auth.admin.createUser({
        email: u.email,
        password,
        email_confirm: true,
      });
      if (error || !data.user) throw error ?? new Error("ユーザーを作成できませんでした");
      userId = data.user.id;
    }

    const { error: profileError } = await admin.from("profiles").upsert({
      id: userId!,
      display_name: u.displayName,
      role: u.role,
      is_active: true,
    });
    if (profileError) throw profileError;

    created.push({ email: u.email, role: u.role, password });
  }

  if (created.length === 0) {
    console.log("新しく作ったユーザーはありません。（パスワードを作り直すときは --reset）");
    return;
  }

  console.log("\n開発用ユーザー（このパスワードは、今回だけ表示します）");
  console.table(created);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
