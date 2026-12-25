"use client";

import { useActionState } from "react";
import { PASSWORD_POLICY_TEXT, MAX_PASSWORD_LENGTH } from "@/lib/accounts/password-policy";
import { setupAction, type SetupState } from "./actions";

const initial: SetupState = { error: null };

export function SetupForm({ tokenConfigured }: { tokenConfigured: boolean }) {
  const [state, formAction, pending] = useActionState(setupAction, initial);
  const v = state.values;

  return (
    <form action={formAction} className="stack">
      {!tokenConfigured ? (
        <p className="banner error" role="alert" style={{ margin: 0 }}>
          サーバーに、初回設定の合言葉（環境変数 <code>SETUP_TOKEN</code>、16 文字以上）が、設定されていません。設定して、サーバーを再起動してください。
        </p>
      ) : null}
      {state.error ? (
        <p className="banner error" role="alert" style={{ margin: 0 }}>
          {state.error}
        </p>
      ) : null}

      <fieldset className="group">
        <legend>1. 合言葉</legend>
        <div className="field">
          <label htmlFor="setup_token">初回設定の合言葉</label>
          <input id="setup_token" name="setup_token" type="password" required autoComplete="off" />
          <span className="hint">サーバーの環境変数 <code>SETUP_TOKEN</code> に設定した値です。この画面を使えるのは、合言葉を知っている人だけです。</span>
        </div>
        <details className="fold" style={{ marginBottom: 0 }}>
          <summary>合言葉が分からないとき</summary>
          <p className="muted" style={{ marginTop: 0 }}>
            合言葉は、画面には表示されません。<strong>このシステムを用意した人（デプロイした人）が、自分で決めて、サーバーに設定する</strong>ものです。
            その人に、確認してください。
          </p>
          <ul className="muted" style={{ margin: 0, paddingLeft: "1.2rem" }}>
            <li>
              <strong>作り方</strong>: 16 文字以上の、推測されにくい文字列にします（例: ターミナルで <code>openssl rand -hex 16</code>）。
            </li>
            <li>
              <strong>置き場所（開発）</strong>: <code>.env.local</code> の <code>SETUP_TOKEN=</code>。
            </li>
            <li>
              <strong>置き場所（本番）</strong>: ホスティング（Vercel）の Environment Variables の <code>SETUP_TOKEN</code>。設定したあとは、再デプロイが必要です。
            </li>
            <li>
              渡すときは、パスワード管理ツールなど、別の安全な経路で。設定が済んだら、環境変数は、消してかまいません。
            </li>
          </ul>
        </details>
      </fieldset>

      <fieldset className="group">
        <legend>2. 最初のシステム管理者（あなた）</legend>
        <div className="field">
          <label htmlFor="display_name">表示名</label>
          <input id="display_name" name="display_name" type="text" required maxLength={100} autoComplete="name" defaultValue={v?.displayName ?? ""} />
        </div>
        <div className="field">
          <label htmlFor="email">メールアドレス（ログインの ID）</label>
          <input id="email" name="email" type="email" required maxLength={254} autoComplete="email" defaultValue={v?.email ?? ""} />
        </div>
        <div className="field">
          <label htmlFor="password">パスワード</label>
          <input id="password" name="password" type="password" required minLength={10} maxLength={MAX_PASSWORD_LENGTH} autoComplete="new-password" />
          <span className="hint">{PASSWORD_POLICY_TEXT}</span>
        </div>
        <div className="field">
          <label htmlFor="confirm_password">パスワード（確認）</label>
          <input id="confirm_password" name="confirm_password" type="password" required minLength={10} maxLength={MAX_PASSWORD_LENGTH} autoComplete="new-password" />
        </div>
      </fieldset>

      <fieldset className="group">
        <legend>3. 施設と厨房の名前</legend>
        <div className="field">
          <label htmlFor="site_name">表示名</label>
          <input id="site_name" name="site_name" type="text" required maxLength={100} defaultValue={v?.siteName ?? ""} />
          <span className="hint">サイドバーとホームに出ます。介護施設のスタッフにも、見えます。</span>
        </div>
        <div className="field">
          <label htmlFor="facility_name">施設名 <span className="hint">（任意）</span></label>
          <input id="facility_name" name="facility_name" type="text" maxLength={100} defaultValue={v?.facilityName ?? ""} />
          <span className="hint">通知の文面に出ます。</span>
        </div>
        <div className="field">
          <label htmlFor="kitchen_name">厨房名 <span className="hint">（任意）</span></label>
          <input id="kitchen_name" name="kitchen_name" type="text" maxLength={100} defaultValue={v?.kitchenName ?? ""} />
        </div>
        <p className="muted" style={{ margin: 0 }}>名前は、あとから、画面（施設の設定）で変えられます。</p>
      </fieldset>

      <button className="button" type="submit" disabled={pending || !tokenConfigured}>
        {pending ? "設定しています…" : "設定して、始める"}
      </button>
    </form>
  );
}
