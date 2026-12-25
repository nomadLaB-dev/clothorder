"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { hasPermission } from "@/lib/auth/permissions";
import { requireAuth } from "@/lib/auth/profile";
import { mapDbErrorToCode, type ErrorCode } from "@/lib/flash-messages";
import { createClient } from "@/lib/supabase/server";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function backError(code: ErrorCode): never {
  redirect(`/notifications?error=${code}`);
}

/** 既読にする（id を指定すると、その 1 件。なければ、すべて）。権限は、DB でも確認する */
export async function markReadAction(formData: FormData) {
  const auth = await requireAuth();
  if (!hasPermission(auth.profile.role, "viewNotifications")) backError("forbidden");

  const rawId = formData.get("id");
  let ids: string[] | undefined;
  if (rawId !== null && rawId !== "") {
    if (typeof rawId !== "string" || !UUID_RE.test(rawId.trim())) {
      backError("invalid_input");
    }
    ids = [rawId.trim()];
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("mark_notifications_read", {
    p_ids: ids,
  });
  if (error) backError(mapDbErrorToCode(error));

  revalidatePath("/notifications");
  revalidatePath("/", "layout");
}
