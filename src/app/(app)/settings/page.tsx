import { requireAuth } from "@/lib/auth/profile";
import { hasPermission } from "@/lib/auth/permissions";
import { resolveErrorMessage, resolveSavedMessage } from "@/lib/flash-messages";
import { resolveBaseUrl } from "@/lib/slack/blocks";
import { createClient } from "@/lib/supabase/server";
import { PageTitle } from "../page-title";
import { loadDeadlineSettings, loadServeTimes } from "@/lib/settings/queries";
import {
  DEADLINE_DAYS_MAX,
  DEADLINE_DAYS_MIN,
  DEADLINE_HOUR_MAX,
  DEADLINE_HOUR_MIN,
} from "@/lib/settings/deadline-settings";
import {
  updateBasicSettingsAction,
  updateDeadlineSettingsAction,
  updateServeTimeSettingsAction,
  updateFacilityAction,
  saveSlackWebhookAction,
  clearSlackWebhookAction,
  testSlackWebhookAction,
} from "./actions";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const auth = await requireAuth();

  if (!hasPermission(auth.profile.role, "manageSettings")) {
    return (
      <div className="stack">
        <h1>施設の設定</h1>
        <p className="banner ok" role="status">
          施設の設定は、システム管理者が行います。
        </p>
      </div>
    );
  }

  const { saved, error } = await searchParams;
  const savedMessage = resolveSavedMessage(saved);
  const errorMessage = resolveErrorMessage(error);

  const supabase = await createClient();
  const [settingsResult, deadline, serveTimes] = await Promise.all([
    supabase
      .from("app_settings")
      .select("name, facility_name, kitchen_name, grams_per_go")
      .single(),
    loadDeadlineSettings(),
    loadServeTimes(),
  ]);
  if (settingsResult.error || !settingsResult.data) throw new Error("施設の設定を読み込めませんでした。");
  const settings = settingsResult.data;
  const ws = settings;

  // Slack の Webhook URL は秘密。状態（設定済みか・末尾 4 文字）だけを読み、URL は、画面に出さない
  const { data: slackRows } = await supabase.rpc("get_slack_webhook_status");
  const slack = slackRows?.[0];
  const slackConfigured = slack?.configured === true;
  const slackFromEnv = !slackConfigured && Boolean(process.env.SLACK_WEBHOOK_URL);
  const baseUrlSet = Boolean(resolveBaseUrl(process.env));

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <PageTitle tip={<>表示名（サイドバーとホームに出る名前）と、施設名・厨房名を設定します。名前を変えても、データや権限には、影響しません。</>}>
            施設の設定
          </PageTitle>
        </div>
      </div>

      {savedMessage ? (
        <p className="banner ok" role="status">
          {savedMessage}
        </p>
      ) : null}
      {errorMessage ? (
        <p className="banner error" role="alert">
          {errorMessage}
        </p>
      ) : null}

      <section className="card stack" style={{ maxWidth: "36rem" }}>
        <form action={updateFacilityAction} className="stack">
          <div className="field">
            <label htmlFor="ws-name">表示名</label>
            <input id="ws-name" name="name" type="text" required maxLength={100} defaultValue={ws.name} />
            <span className="hint">サイドバーとホームに出ます。介護施設のスタッフにも、見えます。</span>
          </div>
          <div className="field">
            <label htmlFor="ws-facility">施設名</label>
            <input id="ws-facility" name="facility_name" type="text" maxLength={100} defaultValue={ws.facility_name ?? ""} />
            <span className="hint">通知の文面に出ます（例:「サンプル施設 301 号室の○○さんの…」）。空だと、施設名は、出ません。</span>
          </div>
          <div className="field">
            <label htmlFor="ws-kitchen">厨房名</label>
            <input id="ws-kitchen" name="kitchen_name" type="text" maxLength={100} defaultValue={ws.kitchen_name ?? ""} />
            <span className="hint">管理用の名称として登録できます（現在の画面表示では使用しません）。</span>
          </div>
          <div>
            <button className="button" type="submit">
              保存する
            </button>
          </div>
        </form>
      </section>

      <section className="card stack" style={{ maxWidth: "36rem" }} aria-labelledby="basic-settings-title">
        <div>
          <h2 id="basic-settings-title">基本設定</h2>
          <p className="hint">炊飯量の「合」の表示に使います。検食は、利用者の「検食」の行（食箋）で設定します。主食の提供量（米の g と、水の ml）は、マスタ管理で設定します。</p>
        </div>
        <form action={updateBasicSettingsAction} className="stack">
          <div className="field">
            <label htmlFor="bs-grams">1 合の米の重さ（g）</label>
            <input
              id="bs-grams"
              name="grams_per_go"
              type="number"
              inputMode="decimal"
              required
              min={50}
              max={500}
              step={0.1}
              defaultValue={Number(settings.grams_per_go)}
            />
            <span className="hint">炊飯量を「合」で表示するときの換算に使います（参考表示。標準は 150 g）。</span>
          </div>
          <div>
            <button className="button" type="submit">
              保存する
            </button>
          </div>
        </form>
      </section>

      <section className="card stack" style={{ maxWidth: "36rem" }} aria-labelledby="deadline-settings-title">
        <div>
          <h2 id="deadline-settings-title">締切の設定</h2>
          <p className="hint">
            依頼の締切の警告に使います。対象日（変更が効き始める日。退所・欠食の終了は、終了の日）の何日前の何時を過ぎると、警告が出るかを決めます。
            警告のみで、依頼は送れます。受け付けるかは、厨房が判断します。
          </p>
        </div>
        <form action={updateDeadlineSettingsAction} className="stack">
          <div className="field">
            <label htmlFor="dl-first">1 段目の締切（対象日の何日前）</label>
            <input
              id="dl-first"
              name="deadline_days_first"
              type="number"
              inputMode="numeric"
              required
              min={DEADLINE_DAYS_MIN}
              max={DEADLINE_DAYS_MAX}
              step={1}
              defaultValue={deadline.daysFirst}
            />
            <span className="hint">過ぎると、「変更を受け付けられない可能性があります」と警告します（標準は 5 日前）。</span>
          </div>
          <div className="field">
            <label htmlFor="dl-second">2 段目の締切（対象日の何日前）</label>
            <input
              id="dl-second"
              name="deadline_days_second"
              type="number"
              inputMode="numeric"
              required
              min={DEADLINE_DAYS_MIN}
              max={DEADLINE_DAYS_MAX}
              step={1}
              defaultValue={deadline.daysSecond}
            />
            <span className="hint">
              過ぎると、「受け付けられない可能性が高い」と、強く警告します（標準は 2 日前）。1 段目より小さい日数にします。0 は、対象日の当日です。
            </span>
          </div>
          <div className="field">
            <label htmlFor="dl-hour">締切の時刻（時）</label>
            <input
              id="dl-hour"
              name="deadline_hour"
              type="number"
              inputMode="numeric"
              required
              min={DEADLINE_HOUR_MIN}
              max={DEADLINE_HOUR_MAX}
              step={1}
              defaultValue={deadline.hourFirst}
            />
            <span className="hint">日本時間の「時」を、0〜23 で入力します（標準は 15 時）。</span>
          </div>
          <p className="hint">
            変更しても、これまでの依頼に記録された「締切を過ぎている」の段は、そのままです（日数の表示だけ、新しい設定になります）。
          </p>
          <div>
            <button className="button" type="submit">
              保存する
            </button>
          </div>
        </form>
      </section>

      <section className="card stack" style={{ maxWidth: "36rem" }} aria-labelledby="serve-times-title">
        <div>
          <h2 id="serve-times-title">食事の提供時刻</h2>
          <p className="hint">
            朝・昼・夕の提供時刻（日本時間）です。入所・退所の時刻から、最初・最後の食事を決めるために使います。
            入所は、その時刻以降に最初に提供される食事から、退所は、その時刻以前に最後に提供された食事までです（ちょうどの時刻は、その食事を含みます）。
          </p>
        </div>
        <form action={updateServeTimeSettingsAction} className="stack">
          <div className="field">
            <label htmlFor="st-asa">朝食</label>
            <input
              id="st-asa"
              name="serve_time_asa"
              type="time"
              required
              defaultValue={serveTimes.asa}
            />
          </div>
          <div className="field">
            <label htmlFor="st-hiru">昼食</label>
            <input
              id="st-hiru"
              name="serve_time_hiru"
              type="time"
              required
              defaultValue={serveTimes.hiru}
            />
          </div>
          <div className="field">
            <label htmlFor="st-yoru">夕食</label>
            <input
              id="st-yoru"
              name="serve_time_yoru"
              type="time"
              required
              defaultValue={serveTimes.yoru}
            />
            <span className="hint">朝 → 昼 → 夕の順に、遅くなるようにします（標準は 07:30・12:00・18:00）。</span>
          </div>
          <p className="hint">
            変更しても、すでに確定した入所・退所の食事は、変わりません。これから入力する入所・退所に、新しい時刻が使われます。
          </p>
          <div>
            <button className="button" type="submit">
              保存する
            </button>
          </div>
        </form>
      </section>

      <section className="card stack" style={{ maxWidth: "36rem" }} aria-labelledby="slack-settings-title">
        <div>
          <h2 id="slack-settings-title">Slack 通知</h2>
          <p className="hint">
            承認が要る依頼が届いたとき、入所・退所・アレルギーの変更が反映されたときに、Slack のチャンネルへ通知します。
            通知は、チャンネル全員宛て（@channel）です。対象者の氏名・変更日・変更内容（食事の形態・アレルギーの内容を含みます）が、Slack に送られるので、チャンネルの参加者に注意してください。承認は、本システムで行います（Slack の「詳細」から開けます）。
          </p>
        </div>
        <p className={slackConfigured || slackFromEnv ? "banner ok" : "banner info"} role="status">
          {slackConfigured
            ? `設定済みです（Webhook URL の末尾 …${slack?.last4 ?? ""}）。`
            : slackFromEnv
              ? "環境変数（SLACK_WEBHOOK_URL）の設定を使っています。ここで保存すると、こちらが優先されます。"
              : "未設定です。Slack には、通知されません。"}
        </p>
        {!baseUrlSet ? (
          <p className="hint">本システムの URL が分からないため、通知に「詳細」ボタンは付きません（環境変数 APP_BASE_URL を設定してください。Vercel では、VERCEL_PROJECT_PRODUCTION_URL が自動で使われます）。</p>
        ) : null}
        <form action={saveSlackWebhookAction} className="stack">
          <div className="field">
            <label htmlFor="slack-url">Incoming Webhook の URL</label>
            <input
              id="slack-url"
              name="webhook_url"
              type="password"
              autoComplete="off"
              required
              maxLength={500}
              placeholder="https://hooks.slack.com/services/…"
            />
            <span className="hint">
              Slack の「Incoming Webhooks」で作った URL です。この URL を知っていれば、誰でもそのチャンネルへ投稿できるので、他の人に教えないでください。
              保存すると、画面には、再表示されません（上書きするときは、新しい URL を入力します）。
            </span>
          </div>
          <div>
            <button className="button" type="submit">
              保存する
            </button>
          </div>
        </form>
        {slackConfigured || slackFromEnv ? (
          <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
            <form action={testSlackWebhookAction}>
              <button className="button secondary" type="submit">
                テスト送信
              </button>
            </form>
            {slackConfigured ? (
              <form action={clearSlackWebhookAction}>
                <button className="button secondary" type="submit">
                  設定を解除する
                </button>
              </form>
            ) : null}
          </div>
        ) : null}
      </section>
    </div>
  );
}
