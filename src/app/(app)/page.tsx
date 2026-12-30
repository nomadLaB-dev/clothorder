import Link from "next/link";
import { requireAuth } from "@/lib/auth/profile";
import { hasPermission } from "@/lib/auth/permissions";
import { ROLE_LABELS } from "@/lib/auth/roles";
import { toJstDateString } from "@/lib/dates/jst";
import { MEAL_LABELS, MEAL_SLOTS } from "@/lib/diet/labels";
import { loadDaySummary } from "@/lib/meals/queries";
import { loadUnreadCount } from "@/lib/notifications/queries";
import { isOnboardingComplete } from "@/lib/onboarding/checklist";
import { loadOnboarding } from "@/lib/onboarding/queries";
import { loadPendingCount } from "@/lib/requests/queries";
import { termsFor } from "@/lib/terms/terms";
import { OnboardingCard } from "./onboarding-card";

const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];

function formatDateHeading(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${y}年${m}月${d}日（${weekday}）`;
}

export default async function HomePage() {
  const auth = await requireAuth();
  const { profile } = auth;
  const role = profile.role;
  const terms = termsFor(role);

  const today = toJstDateString();
  const canSeeNotifications = hasPermission(role, "viewNotifications");
  const canManageCards = hasPermission(role, "manageCards");
  const canSubmit = hasPermission(role, "submitRequest");
  const canRegisterResident = hasPermission(role, "registerResident");
  const canReview = hasPermission(role, "reviewRequest");

  const canManageSettings = hasPermission(role, "manageSettings");

  const [day, pending, unread, onboarding] = await Promise.all([
    loadDaySummary(today),
    loadPendingCount(),
    canSeeNotifications ? loadUnreadCount() : Promise.resolve(0),
    canManageSettings ? loadOnboarding() : Promise.resolve(null),
  ]);

  const totalIssues = Math.max(...MEAL_SLOTS.map((m) => day.meals[m].issues));

  return (
    <div className="stack home-page">
      <div className="page-head">
        <div className="page-head-title">
          <div className="page-title-row page-title-row-inline">
            <h1>ホーム</h1>
            <p className="page-subtitle">
              {formatDateHeading(today)} ／ {profile.siteName} ／ {profile.displayName} さん（{ROLE_LABELS[role]}）
            </p>
          </div>
        </div>
        <div className="page-actions">
          {canSubmit ? (
            <Link className="button mobile-full-btn" href="/requests/new">
              {terms.request}を入力
            </Link>
          ) : null}
          <Link className="button secondary mobile-full-btn" href="/kitchen">
            今日の{terms.instruction}へ
          </Link>
        </div>
      </div>

      {onboarding && !isOnboardingComplete(onboarding) ? <OnboardingCard items={onboarding} /> : null}

      {totalIssues > 0 ? (
        <p className="banner error" role="alert">
          食箋が不完全な利用者が {totalIssues} 人います。{terms.instruction}または利用者画面から内容を確認してください。
        </p>
      ) : null}

      <section className="kpi-strip" aria-label="本日の状況">
        <Link href="/kitchen" className="kpi-card ok">
          <span className="kpi-label">本日の調理数（朝 / 昼 / 夕）</span>
          <span className="kpi-value">
            {day.meals.asa.cook} / {day.meals.hiru.cook} / {day.meals.yoru.cook}
          </span>
          <span className="kpi-sub">
            提供 {day.meals.asa.served}/{day.meals.hiru.served}/{day.meals.yoru.served} 食・おやつ {day.snack} 人
          </span>
        </Link>

        <Link href="/requests" className={`kpi-card ${pending > 0 ? "warn" : ""}`}>
          <span className="kpi-label">承認待ちの{terms.request}</span>
          <span className="kpi-value">{pending} 件</span>
          <span className="kpi-sub">
            {pending > 0
              ? canReview
                ? "厨房での確認・承認が必要です"
                : "厨房の確認待ちです"
              : `未処理の${terms.request}はありません`}
          </span>
        </Link>

        {canSeeNotifications ? (
          <Link href="/notifications" className={`kpi-card ${unread > 0 ? "danger" : ""}`}>
            <span className="kpi-label">未読の通知</span>
            <span className="kpi-value">{unread} 件</span>
            <span className="kpi-sub">
              {unread > 0 ? "入所・退所・アレルギー変更などを確認" : "すべて既読です"}
            </span>
          </Link>
        ) : null}
      </section>

      <section className="card stack-sm">
        <div className="page-head">
          <h2>本日の食数サマリー（{formatDateHeading(today)}）</h2>
          <Link className="link" href="/kitchen">
            {terms.instruction}・配膳一覧を詳しく見る →
          </Link>
        </div>
        <div className="three-col-grid">
          {MEAL_SLOTS.map((meal) => {
            const m = day.meals[meal];
            return (
              <div className="card-subtle" key={meal}>
                <div className="row" style={{ justifyContent: "space-between", marginBottom: "0.35rem" }}>
                  <strong>{MEAL_LABELS[meal]}食</strong>
                  <span className="badge info num">調理 {m.cook} 食</span>
                </div>
                <div className="muted num" style={{ fontSize: "0.84rem" }}>
                  提供 {m.served} 食（検食を含む）
                  {m.cancelled > 0 ? ` ／ 欠食 ${m.cancelled} 人` : ""}
                </div>
                {m.rice.length > 0 ? (
                  <div className="muted num" style={{ fontSize: "0.82rem", marginTop: "0.35rem" }}>
                    炊飯:{" "}
                    {m.rice
                      .map((r) => `${r.cookingName} ${r.grams.toLocaleString("ja-JP")}g`)
                      .join(" / ")}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>

      <section className="stack-sm">
        <h2>よく使う操作</h2>
        <div className="quick-grid">
          <Link href="/kitchen" className="quick-card">
            <span className="quick-card-title">{terms.instruction}・配膳一覧</span>
            <span className="quick-card-desc">
              朝・昼・夕の食数、炊飯量（g）、利用者ごとの配膳・アレルギー一覧を確認します。
            </span>
          </Link>

          {canSubmit ? (
            <Link href="/requests/new" className="quick-card">
              <span className="quick-card-title">{terms.request}を入力（変更・欠食・再開）</span>
              <span className="quick-card-desc">
                基本食箋の変更・期間限定の変更・欠食・再開の{terms.request}を厨房へ送ります。
              </span>
            </Link>
          ) : null}

          {canReview ? (
            <Link href="/requests" className="quick-card">
              <span className="quick-card-title">{terms.request}を確認・承認する</span>
              <span className="quick-card-desc">
                承認待ちの{terms.request}内容や締切警告を確認し、承認・否認を行います。
              </span>
            </Link>
          ) : null}

          {canManageCards ? (
            <Link href="/cards" className="quick-card">
              <span className="quick-card-title">食札の刷り直し・印刷</span>
              <span className="quick-card-desc">
                内容が変わった利用者の食札を確認し、A4用紙へ割付印刷します。
              </span>
            </Link>
          ) : null}

          {canRegisterResident ? (
            <Link href="/residents/new" className="quick-card">
              <span className="quick-card-title">利用者を新規登録</span>
              <span className="quick-card-desc">
                新しい入居者の基本情報・アレルギー・基本食箋を登録して入所を反映します。
              </span>
            </Link>
          ) : null}

          <Link href="/residents" className="quick-card">
            <span className="quick-card-title">利用者一覧・基本食箋</span>
            <span className="quick-card-desc">
              利用者の食形態・アレルギー・食札特記の確認や、入所・再入所・退所の手続きを行います。
            </span>
          </Link>
        </div>
      </section>
    </div>
  );
}
