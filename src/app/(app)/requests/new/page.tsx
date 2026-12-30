import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/profile";
import { hasPermission } from "@/lib/auth/permissions";
import { toJstDateString } from "@/lib/dates/jst";
import { MEAL_LABELS } from "@/lib/diet/labels";
import { buildDietFieldOptions } from "@/lib/diet/options";
import { compareRooms } from "@/lib/diet/rooms";
import { loadMasters, loadResidentViews } from "@/lib/diet/queries";
import { loadOpenCancellations } from "@/lib/requests/queries";
import { ENTRY_CATEGORIES, type EntryCategory } from "@/lib/requests/entry-choice";
import { hasMealsFrom } from "@/lib/requests/stay";
import { loadSnackByResident } from "@/lib/snack/queries";
import { pickSettingForDate } from "@/lib/snack/resolve";
import { loadDeadlineSettings } from "@/lib/settings/queries";
import { termsFor } from "@/lib/terms/terms";
import type { DietFieldDefaults } from "../../residents/diet-profile-fields";
import { RequestEntryForm } from "./request-entry-form";
import { PageTitle } from "../../page-title";

export default async function NewRequestPage({
  searchParams,
}: {
  searchParams: Promise<{ residentId?: string; category?: string }>;
}) {
  const now = new Date();
  const auth = await requireAuth();
  if (!hasPermission(auth.profile.role, "submitRequest")) redirect("/requests");
  const terms = termsFor(auth.profile.role);

  const [{ residentId: rawResidentId, category: rawCategory }, masters, views, cancellations, deadline, snackByResident] =
    await Promise.all([
      searchParams,
      loadMasters(),
      loadResidentViews(),
      loadOpenCancellations(),
      loadDeadlineSettings(),
      loadSnackByResident(),
    ]);

  const today = toJstDateString(now);
  // 退所済み（もう食事を提供しない）の利用者は、選べない。食事の変更は、入所期間の中だけ受け付ける
  const sortedViews = views.filter((v) => hasMealsFrom(v.periods, today)).sort(
    (a, b) => compareRooms(a.resident.room, b.resident.room) || a.resident.name.localeCompare(b.resident.name, "ja"),
  );

  const residents = sortedViews.map((v) => ({
    id: v.resident.id,
    label: `${v.resident.room ? `${v.resident.room} ` : ""}${v.resident.name}`,
  }));

  const initialResidentId =
    rawResidentId && residents.some((r) => r.id === rawResidentId) ? rawResidentId : undefined;
  const initialCategory: EntryCategory =
    rawCategory && (ENTRY_CATEGORIES as readonly string[]).includes(rawCategory)
      ? (rawCategory as EntryCategory)
      : "diet";

  const residentDietDefaults: Record<string, DietFieldDefaults> = {};
  for (const v of sortedViews) {
    if (!v.current) continue;
    const current = v.current;
    residentDietDefaults[v.resident.id] = {
      cooking: current.staple_cooking_type_id,
      portion: current.staple_portion_size_id ?? undefined,
      side: current.side_form_id,
      soup: current.soup_form_id,
      cardNote: current.card_note ?? "",
      utensils: [...current.utensil_ids],
      restrictions: [...current.restriction_ids],
      meals: Object.fromEntries(
        current.meals.map((m) => [
          m.meal,
          {
            cooking: m.staple_cooking_type_id ?? undefined,
            portion: m.staple_portion_size_id ?? undefined,
            side: m.side_form_id ?? undefined,
            soup: m.soup_form_id ?? undefined,
          },
        ]),
      ),
      skips: Object.fromEntries((current.skips ?? []).map((k) => [k.meal, [...k.weekdays]])),
    };
  }

  // おやつの変更の、曜日の初期値: 今日有効な、基本のおやつの曜日（設定がなければ 0 = 画面側で毎日）
  const residentSnackMasks: Record<string, number> = {};
  for (const v of sortedViews) {
    const settings = snackByResident.get(v.resident.id)?.settings ?? [];
    residentSnackMasks[v.resident.id] = pickSettingForDate(settings, today)?.weekday_mask ?? 0;
  }

  return (
    <div className="stack">
      <div className="page-head">
        <div className="page-head-title">
          <PageTitle
            tip={
              <>
                食箋の変更（ずっと／期間限定）・おやつの変更・欠食（欠食の終了＝再開を含む）の{terms.request}を厨房へ送ります。新規入所・再入所・退所・アレルギーの変更は、「利用者」の画面から行います。
              </>
            }
          >
            {terms.request}を入力
          </PageTitle>
        </div>
        <div className="page-actions">
          <Link className="button secondary small" href="/requests">
            ← {terms.request}の一覧へ
          </Link>
        </div>
      </div>
      <RequestEntryForm
        key={`${initialResidentId ?? ""}:${initialCategory}`}
        residents={residents}
        residentDietDefaults={residentDietDefaults}
        residentSnackMasks={residentSnackMasks}
        cancellations={cancellations.map((c) => ({
          id: c.id,
          residentId: c.residentId,
          label: `${c.residentName}: ${c.startDate}（${MEAL_LABELS[c.startMeal]}）から`,
        }))}
        options={buildDietFieldOptions(masters)}
        today={today}
        now={now.toISOString()}
        deadline={deadline}
        initialResidentId={initialResidentId}
        initialCategory={initialCategory}
      />
    </div>
  );
}
