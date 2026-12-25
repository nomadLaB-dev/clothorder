import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/profile";
import { hasPermission } from "@/lib/auth/permissions";
import { toJstDateString } from "@/lib/dates/jst";
import { buildAllergenOptions, buildDietFieldOptions } from "@/lib/diet/options";
import { loadMasters } from "@/lib/diet/queries";
import { loadStaff } from "@/lib/staff/queries";
import { loadServeTimes } from "@/lib/settings/queries";
import { CreateResidentForm } from "../create-resident-form";
import { PageTitle } from "../../page-title";

export default async function NewResidentPage() {
  const auth = await requireAuth();
  if (!hasPermission(auth.profile.role, "registerResident")) redirect("/residents");

  const [masters, staff, serveTimes] = await Promise.all([
    loadMasters(),
    loadStaff({ onlyActive: true }),
    loadServeTimes(),
  ]);

  return (
    <div className="stack">
      <div className="page-head">
        <div className="page-head-title">
          <PageTitle tip={<>新しい利用者の基本情報・アレルギー・最初の基本食箋を登録し、入所を反映します。</>}>利用者の登録</PageTitle>
        </div>
        <div className="page-actions">
          <Link className="button secondary small" href="/residents">
            ← 利用者の一覧へ
          </Link>
        </div>
      </div>
      <CreateResidentForm
        options={buildDietFieldOptions(masters)}
        allergens={buildAllergenOptions(masters)}
        staff={staff.map((s) => ({ id: s.id, name: s.name }))}
        today={toJstDateString()}
        serveTimes={serveTimes}
      />
    </div>
  );
}
