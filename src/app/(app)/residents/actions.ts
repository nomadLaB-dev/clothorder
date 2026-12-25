"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import type { Json } from "@/lib/database.types";
import { friendlyDbError } from "@/lib/db-errors";
import { requireAuth } from "@/lib/auth/profile";
import { hasPermission } from "@/lib/auth/permissions";
import { parseAllergyForm, parseDietProfileForm, type DietProfileJson } from "@/lib/diet/form";
import {
  FLOOR_MAX,
  FLOOR_MIN,
  parseFloorInput,
  parseRoomInput,
  ROOM_MAX,
  ROOM_MIN,
} from "@/lib/diet/rooms";
import { parseTimeOfDay } from "@/lib/meals/serve-times";
import { parseRequestForm } from "@/lib/requests/form";
import { namesMatch } from "@/lib/residents/confirm";
import { notifySlackForAdmission, notifySlackForRequest } from "@/lib/slack/notify";
import { createClient } from "@/lib/supabase/server";

export interface FormState {
  error: string | null;
  message?: string | null;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_NAME_PART = 50;
const MAX_FURIGANA_PART = 100;
const MAX_NOTE = 500;
const MAX_MEMO = 1000;

function text(formData: FormData, name: string): string {
  const v = formData.get(name);
  return typeof v === "string" ? v.trim() : "";
}

function isOptionalUuid(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === "string" && UUID_RE.test(value));
}

/**
 * フォームの階・部屋番号（数値）を読む。空欄は null（未設定）。
 * マイナス値・0・範囲外・整数でない値は、エラーにする（画面の入力欄の制限を、すり抜けた入力に備える）。
 */
function parseFloorAndRoom(
  formData: FormData,
): { ok: true; floor: number | null; room: number | null } | { ok: false; error: string } {
  const floor = parseFloorInput(text(formData, "floor"));
  if (floor === undefined) {
    return { ok: false, error: `階は ${FLOOR_MIN}〜${FLOOR_MAX} の整数で入力してください（マイナス値は入力できません）。` };
  }
  const room = parseRoomInput(text(formData, "room"));
  if (room === undefined) {
    return { ok: false, error: `部屋番号は ${ROOM_MIN}〜${ROOM_MAX} の整数で入力してください。` };
  }
  return { ok: true, floor, room };
}

function validateResidentTextFields(fields: {
  family: string;
  given: string;
  familyFurigana: string;
  givenFurigana: string;
}): string | null {
  if (!fields.family) return "姓を入力してください。";
  if (!fields.given) return "名を入力してください。";
  if (fields.family.length > MAX_NAME_PART) return `姓が長すぎます（${MAX_NAME_PART} 文字まで）。`;
  if (fields.given.length > MAX_NAME_PART) return `名が長すぎます（${MAX_NAME_PART} 文字まで）。`;
  if (fields.familyFurigana.length > MAX_FURIGANA_PART) {
    return `姓（ふりがな）が長すぎます（${MAX_FURIGANA_PART} 文字まで）。`;
  }
  if (fields.givenFurigana.length > MAX_FURIGANA_PART) {
    return `名（ふりがな）が長すぎます（${MAX_FURIGANA_PART} 文字まで）。`;
  }
  return null;
}

function validateDietProfile(profile: DietProfileJson): string | null {
  if (
    !UUID_RE.test(profile.staple_cooking_type_id) ||
    !isOptionalUuid(profile.staple_portion_size_id) ||
    !UUID_RE.test(profile.side_form_id) ||
    !UUID_RE.test(profile.soup_form_id) ||
    !profile.utensil_ids.every((id) => UUID_RE.test(id)) ||
    !profile.restriction_ids.every((id) => UUID_RE.test(id))
  ) {
    return "基本食箋の選択肢が正しくありません。画面を開き直してください。";
  }
  if (profile.card_note && profile.card_note.length > MAX_NOTE) {
    return `食札の特記が長すぎます（${MAX_NOTE} 文字まで）。`;
  }
  for (const override of Object.values(profile.meals)) {
    if (!override) continue;
    if (
      !isOptionalUuid(override.staple_cooking_type_id) ||
      !isOptionalUuid(override.staple_portion_size_id) ||
      !isOptionalUuid(override.side_form_id) ||
      !isOptionalUuid(override.soup_form_id)
    ) {
      return "食事ごとの上書き指定が正しくありません。画面を開き直してください。";
    }
  }
  return null;
}

/** 利用者の登録 = 入所。承認は要らず、すぐ反映される（食数にも入る）。厨房に通知される */
export async function createResidentAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const auth = await requireAuth();
  if (!hasPermission(auth.profile.role, "registerResident")) {
    return { error: "利用者を登録する権限がありません。" };
  }

  const family = text(formData, "family_name");
  const given = text(formData, "given_name");
  const familyFurigana = text(formData, "family_furigana");
  const givenFurigana = text(formData, "given_furigana");
  const memo = text(formData, "memo");

  const fieldError = validateResidentTextFields({ family, given, familyFurigana, givenFurigana });
  if (fieldError) return { error: fieldError };
  const place = parseFloorAndRoom(formData);
  if (!place.ok) return { error: place.error };
  if (memo.length > MAX_MEMO) return { error: `伝言が長すぎます（${MAX_MEMO} 文字まで）。` };

  const birthDate = text(formData, "birth_date");
  if (!DATE_RE.test(birthDate)) return { error: "生年月日を入力してください。" };

  const startDate = text(formData, "start_date");
  if (!DATE_RE.test(startDate)) return { error: "入所日を入力してください。" };

  // 最初の食事は、入力させない（DB が、入所の時刻と、施設の提供時刻から決める）
  const startTime = parseTimeOfDay(text(formData, "start_time"));
  if (!startTime) return { error: "入所の時刻（時:分）を入力してください。" };

  const requestedBy = text(formData, "requested_by");
  if (!UUID_RE.test(requestedBy)) return { error: "誰からの依頼か、職員を選んでください。" };

  const allergy = parseAllergyForm(formData);
  if (!allergy.ok) return { error: allergy.error };
  if (!allergy.value.allergen_ids.every((aid) => UUID_RE.test(aid))) {
    return { error: "アレルゲンの選択が正しくありません。画面を開き直してください。" };
  }
  if (allergy.value.note && allergy.value.note.length > MAX_NOTE) {
    return { error: `アレルギーの補足メモが長すぎます（${MAX_NOTE} 文字まで）。` };
  }

  const profile = parseDietProfileForm(formData);
  if (!profile.ok) return { error: profile.error };
  const profileError = validateDietProfile(profile.value);
  if (profileError) return { error: profileError };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("submit_new_resident", {
    p_family_name: family,
    p_given_name: given,
    p_family_furigana: familyFurigana,
    p_given_furigana: givenFurigana,
    p_birth_date: birthDate,
    // 未設定は null を渡す（生成された型は、引数の null を表せないので、型だけ合わせる）
    p_floor: place.floor as number,
    p_room: place.room as number,
    p_start_date: startDate,
    p_start_time: startTime,
    // おやつは、基本食箋とは別の項目。入所の承認のときに、最初のおやつの設定になる
    p_profile: { ...profile.value, snack: formData.get("snack") === "on" } as unknown as Json,
    p_allergy: allergy.value as unknown as Json,
    p_memo: memo,
    p_requested_by: requestedBy,
    p_is_tasting: formData.get("is_tasting") === "on",
  });
  if (error) return { error: friendlyDbError(error) };
  after(() => notifySlackForAdmission(data));

  revalidatePath("/residents");
  revalidatePath("/requests");
  redirect(`/residents/${data}?sent=1`);
}

/** 利用者の氏名・部屋などの変更 */
export async function updateResidentInfoAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const auth = await requireAuth();
  if (!hasPermission(auth.profile.role, "editResident")) {
    return { error: "利用者の情報を変更する権限がありません。" };
  }

  const id = text(formData, "id");
  const family = text(formData, "family_name");
  const given = text(formData, "given_name");
  const familyFurigana = text(formData, "family_furigana");
  const givenFurigana = text(formData, "given_furigana");
  const birthDate = text(formData, "birth_date");

  if (!UUID_RE.test(id)) return { error: "対象の利用者が指定されていません。" };
  const fieldError = validateResidentTextFields({ family, given, familyFurigana, givenFurigana });
  if (fieldError) return { error: fieldError };
  const place = parseFloorAndRoom(formData);
  if (!place.ok) return { error: place.error };
  if (birthDate && !DATE_RE.test(birthDate)) return { error: "生年月日の形式が正しくありません。" };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("residents")
    .update({
      family_name: family,
      given_name: given,
      family_furigana: familyFurigana || null,
      given_furigana: givenFurigana || null,
      birth_date: birthDate || null,
      floor: place.floor,
      room: place.room,
      is_tasting: formData.get("is_tasting") === "on",
    })
    .eq("id", id)
    .select("id");

  if (error) return { error: friendlyDbError(error) };
  // 権限がない・見つからない場合、エラーにならず 0 行になる（RLS）
  if (!data || data.length === 0) return { error: "変更できませんでした（権限がないか、利用者が見つかりません）。" };

  revalidatePath("/residents");
  revalidatePath(`/residents/${id}`);
  return { error: null, message: "保存しました。" };
}

/**
 * 退所・死去の手続き。承認は要らず、すぐ反映される（最後の食事より後ろの、承認待ちの依頼は、自動で取り下げられる）。
 * 取り返しがつかないので、入力された名前が、利用者の名前と合っているかを、サーバー側でも確認する。
 */
export async function dischargeResidentAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const auth = await requireAuth();
  if (!hasPermission(auth.profile.role, "submitRequest")) return { error: "退所の手続きをする権限がありません。" };

  const id = text(formData, "id");
  if (!UUID_RE.test(id)) return { error: "対象の利用者が指定されていません。" };

  const supabase = await createClient();
  const { data: resident, error: readError } = await supabase.from("residents").select("name").eq("id", id).maybeSingle();
  if (readError) return { error: friendlyDbError(readError) };
  if (!resident) return { error: "利用者が見つかりません。" };

  if (!namesMatch(formData.get("confirm_name"), resident.name)) {
    return { error: "確認の名前が、利用者の名前と合っていません。退所は、実行していません。" };
  }

  formData.set("kind", "discharge");
  formData.set("resident_id", id);
  const parsed = parseRequestForm(formData);
  if (!parsed.ok) return { error: parsed.error };
  const a = parsed.value;
  if (a.memo && a.memo.length > MAX_MEMO) return { error: `伝言が長すぎます（${MAX_MEMO} 文字まで）。` };

  const { data: requestId, error } = await supabase.rpc("submit_request", {
    p_kind: "discharge",
    p_resident_id: id,
    p_requested_by: a.requested_by,
    p_end_date: a.end_date ?? undefined,
    // 最後の食事は渡さない。payload の時刻（退所の時刻）から、DB が決める
    p_payload: a.payload as unknown as Json,
    p_memo: a.memo ?? undefined,
  });
  if (error) return { error: friendlyDbError(error) };
  after(() => notifySlackForRequest(requestId));

  revalidatePath("/residents");
  revalidatePath(`/residents/${id}`);
  revalidatePath("/requests");
  revalidatePath("/kitchen");
  revalidatePath("/cards");
  redirect(`/residents/${id}?discharged=1`);
}
