import { mealSlotIndex } from "@/lib/dates/meal-slot";
import { parseAllergyForm, parseDietProfileForm } from "@/lib/diet/form";
import { isMealSlot, type MealSlot } from "@/lib/diet/labels";
import { parseTimeOfDay } from "@/lib/meals/serve-times";
import { isRequestKind, type RequestKind } from "./kinds";

/** DB の関数 submit_request に渡す引数 */
export interface RequestArgs {
  kind: RequestKind;
  resident_id: string;
  start_date: string | null;
  start_meal: MealSlot | null;
  end_date: string | null;
  end_meal: MealSlot | null;
  payload: Record<string, unknown>;
  memo: string | null;
  requested_by: string;
}

export type RequestParse = { ok: true; value: RequestArgs } | { ok: false; error: string };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function text(fd: FormData, name: string): string {
  const v = fd.get(name);
  return typeof v === "string" ? v.trim() : "";
}

function slot(fd: FormData, dateName: string, mealName: string, label: string, required: boolean):
  | { ok: true; date: string | null; meal: MealSlot | null }
  | { ok: false; error: string } {
  const date = text(fd, dateName);
  const meal = text(fd, mealName);
  if (!date) {
    return required ? { ok: false, error: `${label}の日付を入力してください。` } : { ok: true, date: null, meal: null };
  }
  if (!DATE_RE.test(date)) return { ok: false, error: `${label}の日付が正しくありません。` };
  try {
    mealSlotIndex(date, "asa");
  } catch {
    return { ok: false, error: `${label}の日付が存在しません。` };
  }
  if (!isMealSlot(meal)) return { ok: false, error: `${label}の食事（朝・昼・夕）を選んでください。` };
  return { ok: true, date, meal };
}

/** 日付だけ（食事は、持たない。おやつの変更） */
function dateOnly(fd: FormData, dateName: string, label: string, required: boolean):
  | { ok: true; date: string | null }
  | { ok: false; error: string } {
  const date = text(fd, dateName);
  if (!date) return required ? { ok: false, error: `${label}の日付を入力してください。` } : { ok: true, date: null };
  if (!DATE_RE.test(date)) return { ok: false, error: `${label}の日付が正しくありません。` };
  try {
    mealSlotIndex(date, "asa");
  } catch {
    return { ok: false, error: `${label}の日付が存在しません。` };
  }
  return { ok: true, date };
}

/**
 * 入所・退所の「日付 + 時刻」。食事は、入力させない（DB が、施設の提供時刻と照らして、最初/最後の食事を決める）。
 * 手で食事を選べる経路を残すと、時刻と食事が食い違う状態を作れてしまうので、画面にもサーバーにも、残さない。
 */
function stayDateTime(fd: FormData, dateName: string, timeName: string, label: string):
  | { ok: true; date: string; time: string }
  | { ok: false; error: string } {
  const date = text(fd, dateName);
  if (!date) return { ok: false, error: `${label}の日付を入力してください。` };
  if (!DATE_RE.test(date)) return { ok: false, error: `${label}の日付が正しくありません。` };
  try {
    mealSlotIndex(date, "asa");
  } catch {
    return { ok: false, error: `${label}の日付が存在しません。` };
  }
  const time = parseTimeOfDay(text(fd, timeName));
  if (!time) return { ok: false, error: `${label}の時刻（時:分）を入力してください。` };
  return { ok: true, date, time };
}

/**
 * 依頼のフォーム（FormData）を、DB の submit_request の引数にする。
 * 種類ごとの入力:
 *   admission        … 入所の日・時刻（最初の食事は、時刻から決まる）、基本食箋（parseDietProfileForm）、アレルギー（parseAllergyForm）
 *   diet_change      … 適用を始める日・食事、基本食箋
 *   allergy_change   … アレルギー
 *   temporary_change … 開始・終了の日と食事、期間中の食箋（parseDietProfileForm。基本食箋と同じ入力）
 *   cancellation     … 開始の日・食事。終了（空なら、未定）
 *   snack_change     … 期間（period = permanent|limited）、開始日、終了日（期間限定のときだけ）、あり の曜日（snack_weekdays = 1〜7、複数。なしなら、なし）。食事は、持たない
 *   resume           … 終わらせる欠食（exception_id）、欠食の最後の日・食事
 *   discharge        … 退所の日・時刻（最後の食事は、時刻から決まる）
 * 共通: resident_id、memo（厨房への伝言）、requested_by（依頼元の職員。職員マスタから選ぶ。必須）
 */
export function parseRequestForm(fd: FormData): RequestParse {
  const kindRaw = text(fd, "kind");
  if (!isRequestKind(kindRaw)) return { ok: false, error: "依頼の種類を選んでください。" };
  const kind = kindRaw;

  const residentId = text(fd, "resident_id");
  if (!UUID_RE.test(residentId)) return { ok: false, error: "対象の利用者を選んでください。" };

  const requestedBy = text(fd, "requested_by");
  if (!UUID_RE.test(requestedBy)) return { ok: false, error: "誰からの依頼か、職員を選んでください。" };

  const base = {
    kind,
    resident_id: residentId,
    start_date: null as string | null,
    start_meal: null as MealSlot | null,
    end_date: null as string | null,
    end_meal: null as MealSlot | null,
    payload: {} as Record<string, unknown>,
    memo: text(fd, "memo") || null,
    requested_by: requestedBy,
  };

  const ok = (patch: Partial<RequestArgs>): RequestParse => ({ ok: true, value: { ...base, ...patch } });

  switch (kind) {
    case "admission": {
      const start = stayDateTime(fd, "start_date", "start_time", "入所");
      if (!start.ok) return start;
      const profile = parseDietProfileForm(fd);
      if (!profile.ok) return profile;
      const allergy = parseAllergyForm(fd);
      if (!allergy.ok) return allergy;
      return ok({
        start_date: start.date,
        // おやつは、基本食箋とは別の項目（最初のおやつの設定として、DB が snack_settings に入れる）
        payload: {
          profile: { ...profile.value, snack: fd.get("snack") === "on" },
          allergy: allergy.value,
          time: start.time,
        },
      });
    }

    case "diet_change": {
      const start = slot(fd, "start_date", "start_meal", "適用を始める", true);
      if (!start.ok) return start;
      const profile = parseDietProfileForm(fd);
      if (!profile.ok) return profile;
      return ok({ start_date: start.date, start_meal: start.meal, payload: { profile: profile.value } });
    }

    case "allergy_change": {
      const allergy = parseAllergyForm(fd);
      if (!allergy.ok) return allergy;
      return ok({ payload: { allergy: allergy.value } });
    }

    case "temporary_change": {
      const start = slot(fd, "start_date", "start_meal", "開始", true);
      if (!start.ok) return start;
      const end = slot(fd, "end_date", "end_meal", "終了", true);
      if (!end.ok) return end;
      if (mealSlotIndex(end.date!, end.meal!) < mealSlotIndex(start.date!, start.meal!)) {
        return { ok: false, error: "終了は、開始より後の食事を指定してください。" };
      }
      // 期間中の食箋は、基本食箋と同じ入力（曜日・食事ごと・食具・制限・食札の特記事項）
      const profile = parseDietProfileForm(fd);
      if (!profile.ok) return profile;
      return ok({
        start_date: start.date,
        start_meal: start.meal,
        end_date: end.date,
        end_meal: end.meal,
        payload: { profile: profile.value },
      });
    }

    case "cancellation": {
      const start = slot(fd, "start_date", "start_meal", "欠食の開始", true);
      if (!start.ok) return start;
      const indefinite = fd.get("indefinite") === "on";
      if (indefinite) {
        return ok({ start_date: start.date, start_meal: start.meal });
      }
      const end = slot(fd, "end_date", "end_meal", "欠食の終了", true);
      if (!end.ok) return { ok: false, error: `${end.error}（終わりが決まっていないときは「終了未定」にチェックしてください）` };
      if (mealSlotIndex(end.date!, end.meal!) < mealSlotIndex(start.date!, start.meal!)) {
        return { ok: false, error: "欠食の終了は、開始より後の食事を指定してください。" };
      }
      return ok({ start_date: start.date, start_meal: start.meal, end_date: end.date, end_meal: end.meal });
    }

    case "snack_change": {
      // 期間: ずっと（終了日なし。基本のおやつの新しい版）／期間限定（終了日あり）
      const period = text(fd, "period");
      if (period !== "permanent" && period !== "limited") return { ok: false, error: "おやつの変更の期間（ずっと／期間限定）を選んでください。" };
      // あり の曜日（チェックした曜日）。1 つも選ばないときは、なし
      const weekdays = new Set<number>();
      for (const v of fd.getAll("snack_weekdays")) {
        const n = typeof v === "string" ? Number(v) : NaN;
        if (!Number.isInteger(n) || n < 1 || n > 7) return { ok: false, error: "おやつの曜日の指定が正しくありません。" };
        weekdays.add(n);
      }
      const start = dateOnly(fd, "start_date", period === "limited" ? "開始" : "適用を始める", true);
      if (!start.ok) return start;
      let endDate: string | null = null;
      if (period === "limited") {
        const end = dateOnly(fd, "end_date", "終了", true);
        if (!end.ok) return end;
        if (end.date! < start.date!) {
          return { ok: false, error: "終了日は、開始日と同じか、それより後の日にしてください。" };
        }
        endDate = end.date;
      }
      return ok({
        start_date: start.date,
        end_date: endDate,
        payload: { weekdays: [...weekdays].sort((x, y) => x - y) },
      });
    }

    case "resume": {
      const exceptionId = text(fd, "exception_id");
      if (!UUID_RE.test(exceptionId)) return { ok: false, error: "終わらせる欠食を選んでください。" };
      const end = slot(fd, "end_date", "end_meal", "欠食の最後の食事", true);
      if (!end.ok) return end;
      return ok({ end_date: end.date, end_meal: end.meal, payload: { exception_id: exceptionId } });
    }

    case "discharge": {
      const end = stayDateTime(fd, "end_date", "end_time", "退所");
      if (!end.ok) return end;
      return ok({ end_date: end.date, payload: { time: end.time } });
    }
  }
}
