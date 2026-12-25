"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/profile";
import { hasPermission } from "@/lib/auth/permissions";
import { ROLE_LABELS, type Role } from "@/lib/auth/roles";
import { generatePassword } from "@/lib/accounts/password";
import { parseAccountId, parseCreateAccountForm, parseRoleChange } from "@/lib/accounts/form";
import { mapDbErrorToCode, resolveErrorMessage, type ErrorCode, type SavedCode } from "@/lib/flash-messages";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/** 画面に返す結果。パスワードは、この 1 回だけ返す（ログ・URL・DB には、残さない） */
export interface AccountFormState {
  error: string | null;
  issued?: { email: string; displayName: string; roleLabel: string; password: string; kind: "created" | "reset" };
}

const ADMIN_UNAVAILABLE: ErrorCode = "admin_unavailable";
const BAN_FOREVER = "876000h"; // 約 100 年（= ログインを停止する）

function failure(code: ErrorCode): AccountFormState {
  return { error: resolveErrorMessage(code) ?? "処理できませんでした。" };
}

function backSaved(code: SavedCode): never {
  redirect(`/accounts?saved=${code}`);
}

function backError(code: ErrorCode): never {
  redirect(`/accounts?error=${code}`);
}

/**
 * 呼び出した人が、有効なシステム管理者であることを、DB に確認する（強い権限の鍵を使う前に、必ず通る）。
 * 画面の権限表だけに頼らない: list_accounts() は、DB が、システム管理者にだけ、行を返す。
 * 返すのは、アカウント（対象が、存在するかの確認にも使う）。
 */
async function authorizeOwner() {
  const auth = await requireAuth();
  if (!hasPermission(auth.profile.role, "manageAccounts")) return null;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_accounts");
  if (error || !data || !data.some((a) => a.id === auth.profile.id)) return null;
  return { supabase, accounts: data, selfId: auth.profile.id };
}

/** アカウントの追加。認証側にユーザーを作り、プロファイル（ロール）を付ける。初期パスワードは、自動で作って、1 回だけ見せる */
export async function createAccountAction(_prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const ctx = await authorizeOwner();
  if (!ctx) return failure("forbidden");

  const parsed = parseCreateAccountForm(formData);
  if (!parsed.ok) return { error: parsed.error };
  const { email, displayName, role } = parsed.value;

  const password = generatePassword();

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return failure(ADMIN_UNAVAILABLE);
  }

  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error || !created.data.user) {
    const status = created.error?.status;
    const code = created.error?.code;
    if (code === "email_exists" || code === "user_already_exists" || status === 422) return failure("email_taken");
    return failure(ADMIN_UNAVAILABLE);
  }
  const userId = created.data.user.id;

  const { error } = await ctx.supabase.rpc("create_account_profile", {
    p_user_id: userId,
    p_display_name: displayName,
    p_role: role,
  });
  if (error) {
    // プロファイルを付けられなかったら、作ったユーザーを取り消す（ログインだけできて、何も見えない状態を残さない）
    await admin.auth.admin.deleteUser(userId);
    return failure(mapDbErrorToCode(error));
  }

  revalidatePath("/accounts");
  return { error: null, issued: { email, displayName, roleLabel: ROLE_LABELS[role], password, kind: "created" } };
}

/** パスワードの再発行。DB で権限を確認・記録してから、認証側のパスワードを変える。新しいパスワードは、1 回だけ見せる */
export async function resetPasswordAction(_prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const ctx = await authorizeOwner();
  if (!ctx) return failure("forbidden");

  const id = parseAccountId(formData);
  if (!id) return failure("invalid_input");
  const target = ctx.accounts.find((a) => a.id === id);
  if (!target) return failure("not_found");

  // DB が、権限と対象を確認して、監査ログに残す。そのあとで、認証側を変える
  const recorded = await ctx.supabase.rpc("record_password_reset", { p_user_id: id });
  if (recorded.error) return failure(mapDbErrorToCode(recorded.error));

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return failure(ADMIN_UNAVAILABLE);
  }
  const password = generatePassword();
  const { error } = await admin.auth.admin.updateUserById(id, { password });
  if (error) return failure(ADMIN_UNAVAILABLE);

  return {
    error: null,
    issued: { email: target.email, displayName: target.display_name, roleLabel: ROLE_LABELS[target.role as Role], password, kind: "reset" },
  };
}

/** ロールの変更（DB が、権限・自分自身・最後のシステム管理者を確認する） */
export async function setRoleAction(formData: FormData) {
  const ctx = await authorizeOwner();
  if (!ctx) backError("forbidden");

  const change = parseRoleChange(formData);
  if (!change) backError("invalid_input");

  const { error } = await ctx.supabase.rpc("set_account_role", { p_user_id: change.id, p_role: change.role });
  if (error) backError(mapDbErrorToCode(error));

  revalidatePath("/accounts");
  backSaved("role_changed");
}

/** 有効・無効の切り替え。無効にすると、データが見えなくなり、ログインもできなくなる（認証側も停止する） */
export async function setActiveAction(formData: FormData) {
  const ctx = await authorizeOwner();
  if (!ctx) backError("forbidden");

  const id = parseAccountId(formData);
  if (!id) backError("invalid_input");
  const active = formData.get("active") === "true";
  if (!ctx.accounts.some((a) => a.id === id)) backError("not_found");

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    backError(ADMIN_UNAVAILABLE);
  }

  if (active) {
    // 先に、認証側の停止を解いてから、DB の有効を戻す（戻せなければ、無効のまま）
    const unban = await admin.auth.admin.updateUserById(id, { ban_duration: "none" });
    if (unban.error) backError(ADMIN_UNAVAILABLE);
    const { error } = await ctx.supabase.rpc("set_account_active", { p_user_id: id, p_active: true });
    if (error) backError(mapDbErrorToCode(error));
  } else {
    // 先に、DB で無効にする（自分自身・最後のシステム管理者の保護は、ここで効く）。そのあとで、認証側を停止する
    const { error } = await ctx.supabase.rpc("set_account_active", { p_user_id: id, p_active: false });
    if (error) backError(mapDbErrorToCode(error));
    const ban = await admin.auth.admin.updateUserById(id, { ban_duration: BAN_FOREVER });
    if (ban.error) backError(ADMIN_UNAVAILABLE);
  }

  revalidatePath("/accounts");
  backSaved(active ? "account_reactivated" : "account_deactivated");
}
