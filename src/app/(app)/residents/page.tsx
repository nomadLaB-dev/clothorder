import { loadSnackByResident } from "@/lib/snack/queries";
import { snackOn } from "@/lib/snack/resolve";
import Link from "next/link";
import { requireAuth } from "@/lib/auth/profile";
import { hasPermission } from "@/lib/auth/permissions";
import { ALLERGY_STATUS_LABELS, describeAllergy, describeProfile } from "@/lib/diet/describe";
import { formatAge } from "@/lib/dates/age";
import { toJstDateString } from "@/lib/dates/jst";
import { compareRooms } from "@/lib/diet/rooms";
import { loadMasters, loadResidentViews, toLookup, type ResidencyStatus } from "@/lib/diet/queries";
import { ResidentsTable, type ResidentRowItem } from "./residents-table";
import { PageTitle } from "../page-title";

const STATUS_LABELS: Record<ResidencyStatus, string> = {
  resident: "入所中",
  upcoming: "入所予定",
  left: "退所済み",
  pending: "入所承認待ち",
  never: "未入所",
};

export default async function ResidentsPage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string }>;
}) {
  const auth = await requireAuth();

  const { show } = await searchParams;
  const showAll = show === "all";

  const [masters, all, snackByResident] = await Promise.all([loadMasters(), loadResidentViews(), loadSnackByResident()]);
  const lookup = toLookup(masters);
  const today = toJstDateString();

  const residents = all
    .filter((r) => showAll || (r.status !== "left" && r.status !== "never"))
    .sort((a, b) => compareRooms(a.resident.room, b.resident.room) || a.resident.name.localeCompare(b.resident.name, "ja"));
  const leftCount = all.filter((r) => r.status === "left" || r.status === "never").length;

  const rows: ResidentRowItem[] = residents.map(({ resident, current, status, allergy: allergyRow }) => {
    const d = current ? describeProfile(current, lookup) : null;
    const allergy = describeAllergy(allergyRow, lookup);
    return {
      id: resident.id,
      name: resident.name,
      isTasting: resident.is_tasting,
      furigana: resident.furigana,
      room: resident.room,
      floor: resident.floor,
      ageLabel: formatAge(resident.birth_date, today),
      status,
      statusLabel: STATUS_LABELS[status],
      inactive: status === "left" || status === "never",
      staple: d?.staple ?? null,
      stapleColor: d?.stapleColor ?? null,
      side: d?.side ?? null,
      soup: d?.soup ?? null,
      // おやつは、基本食箋とは別のデータ。今日の、あり/なし（食箋がない人は、—）
      snack: current ? snackOn(snackByResident.get(resident.id)?.settings ?? [], snackByResident.get(resident.id)?.exceptions ?? [], today) : null,
      utensils: d?.utensils ?? [],
      restrictions: d?.restrictions ?? [],
      allergyStatus: allergy.status,
      allergyStatusLabel: ALLERGY_STATUS_LABELS[allergy.status],
      allergenNames: allergy.names,
      cardNote: d?.cardNote ?? null,
      hasMealOverrides: Boolean(d && d.overrides.length > 0),
    };
  });

  // 検食の行は、入所者の人数・アレルギーの人数に数えない
  const activeRows = rows.filter((r) => !r.inactive && !r.isTasting);
  const allergyPresentCount = activeRows.filter((r) => r.allergyStatus === "present").length;
  const allergyUnconfirmedCount = activeRows.filter((r) => r.allergyStatus === "unconfirmed").length;
  const mealOverridesCount = activeRows.filter((r) => r.hasMealOverrides).length;

  return (
    <div className="stack">
      <div className="page-head">
        <div className="page-head-title">
          <PageTitle tip={<>氏名をクリックすると、基本食箋・アレルギーの確認や変更手続きへ進めます。</>}>利用者</PageTitle>
        </div>
        <div className="page-actions">
          {leftCount > 0 ? (
            <Link className="button secondary small" href={showAll ? "/residents" : "/residents?show=all"}>
              {showAll ? "退所済み・未入所を隠す" : `退所済み・未入所も表示（${leftCount}人）`}
            </Link>
          ) : null}
          {hasPermission(auth.profile.role, "registerResident") ? (
            <Link className="button mobile-full-btn" href="/residents/new">
              利用者を登録
            </Link>
          ) : null}
        </div>
      </div>

      <div className="kpi-strip">
        <div className="kpi-card ok">
          <div className="kpi-label">入所中・入所予定</div>
          <div className="kpi-value">
            {activeRows.length} <span style={{ fontSize: "0.9rem", fontWeight: 600 }}>人</span>
          </div>
        </div>
        <div className={`kpi-card ${allergyPresentCount > 0 ? "danger" : ""}`}>
          <div className="kpi-label">アレルギーあり</div>
          <div className="kpi-value">
            {allergyPresentCount} <span style={{ fontSize: "0.9rem", fontWeight: 600 }}>人</span>
          </div>
        </div>
        <div className={`kpi-card ${allergyUnconfirmedCount > 0 ? "warn" : "ok"}`}>
          <div className="kpi-label">アレルギー未確認</div>
          <div className="kpi-value">
            {allergyUnconfirmedCount} <span style={{ fontSize: "0.9rem", fontWeight: 600 }}>人</span>
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">食事ごとの違いあり</div>
          <div className="kpi-value">
            {mealOverridesCount} <span style={{ fontSize: "0.9rem", fontWeight: 600 }}>人</span>
          </div>
        </div>
      </div>

      <ResidentsTable rows={rows} />
    </div>
  );
}
