import Link from "next/link";
import { requireAuth } from "@/lib/auth/profile";
import { hasPermission } from "@/lib/auth/permissions";
import { parsePositiveIntParam } from "@/lib/flash-messages";
import { HORIZON_DAYS, loadCardPlan, type CardResident } from "@/lib/cards/queries";
import type { ReprintEntry } from "@/lib/cards/reprint";
import { addDays, formatJstDateTime, parseDateOr, toJstDateString } from "@/lib/dates/jst";
import { CardSelectorTable, type CardRowItem } from "./card-selector-table";
import { termsFor } from "@/lib/terms/terms";
import { PageTitle } from "../page-title";

const ISSUE_LABELS: Record<string, string> = {
  no_profile: "基本食箋がありません",
  no_portion: "主食の量が未設定です",
  no_grams: "提供量が未設定です",
};

function shortDate(date: string): string {
  const [, m, d] = date.split("-").map(Number);
  return `${m}/${d}`;
}

function toRowItem(e: ReprintEntry<CardResident>): CardRowItem {
  return {
    id: e.resident.id,
    room: e.resident.room,
    name: e.resident.name,
    status: e.status,
    sinceLabel: e.since ? shortDate(e.since) : "—",
    lastPrintedLabel: formatJstDateTime(e.lastPrintedAt),
    staple: e.content.staple,
    side: e.content.side,
    soup: e.content.soup,
    note: e.content.note,
    issue: e.issue,
    issueLabel: e.issue ? (ISSUE_LABELS[e.issue] ?? e.issue) : null,
  };
}

export default async function CardsPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; recorded?: string }>;
}) {
  const auth = await requireAuth();
  const terms = termsFor(auth.profile.role);

  if (!hasPermission(auth.profile.role, "manageCards")) {
    return (
      <div className="stack">
        <h1>食札</h1>
        <p className="banner info" role="status">
          食札の印刷は、厨房が行います。
        </p>
      </div>
    );
  }

  const sp = await searchParams;
  const recordedCount = parsePositiveIntParam(sp.recorded);
  const today = toJstDateString();
  const from = parseDateOr(sp.date, today);
  const to = addDays(from, HORIZON_DAYS - 1);

  const { plan } = await loadCardPlan({ from });
  const needsRows = plan.needs.map(toRowItem);
  const sameRows = plan.same.map(toRowItem);
  const blockedCount = [...plan.needs, ...plan.same].filter((e) => Boolean(e.issue)).length;

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <PageTitle tip={<>食札は使い回します。新しい人と、内容が変わる人の札だけを、刷り直します（{shortDate(from)}〜{shortDate(to)} に使う札を調べています）。</>}>食札</PageTitle>
        </div>
        <div className="btn-group">
          <span id="card-print-slot" className="print-slot" />
          <Link className="button secondary small" href="/kitchen">
            {terms.instruction}へ
          </Link>
        </div>
      </div>

      {recordedCount !== null ? (
        <p className="banner ok" role="status">
          {recordedCount} 枚の印刷を、記録しました。
        </p>
      ) : null}

      <div className="kpi-strip cards-columns">
        <div className={`kpi-card${plan.needs.length > 0 ? " warn" : " ok"}`}>
          <div className="kpi-label">刷り直しが必要</div>
          <div className="kpi-value">
            {plan.needs.length} <span style={{ fontSize: "0.95rem", fontWeight: 600 }}>枚</span>
          </div>
        </div>
        <div className="kpi-card ok">
          <div className="kpi-label">刷り直し不要</div>
          <div className="kpi-value">
            {plan.same.length} <span style={{ fontSize: "0.95rem", fontWeight: 600 }}>枚</span>
          </div>
        </div>
        {blockedCount > 0 ? (
          <div className="kpi-card danger kpi-span-all">
            <div className="kpi-label">食箋不完全（印刷不可）</div>
            <div className="kpi-value">
              {blockedCount} <span style={{ fontSize: "0.95rem", fontWeight: 600 }}>件</span>
            </div>
          </div>
        ) : null}
      </div>

      {/* 日付の入力欄は、印刷用のフォームの中に置く（フォームの入れ子は、できない）ため、form 属性で、このフォームに結びつける */}
      <form id="card-date-form" method="get" />

      <CardSelectorTable
        key={from}
        from={from}
        needs={needsRows}
        same={sameRows}
        dateCard={
          <div className="card inline-form">
            <div className="field">
              <label htmlFor="date">いつから使う札か</label>
              <input id="date" name="date" type="date" defaultValue={from} form="card-date-form" />
            </div>
            <button className="button secondary" type="submit" form="card-date-form">
              更新
            </button>
            <span className="muted col-nowrap" style={{ fontSize: "0.85rem", alignSelf: "center" }}>
              対象期間：{from} 〜 {to}（{HORIZON_DAYS} 日間）
            </span>
          </div>
        }
      />
    </div>
  );
}
