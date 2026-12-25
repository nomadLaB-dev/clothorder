"use client";

import { useActionState, useState } from "react";
import { ROLES, ROLE_LABELS } from "@/lib/auth/roles";
import { createAccountAction, resetPasswordAction, type AccountFormState } from "./actions";

const initial: AccountFormState = { error: null };

/**
 * 発行したパスワードの表示。画面の中央のダイアログで、1 回だけ見せる（閉じると、二度と見られない）。
 * 表の中の狭いセルに出すと、切れて読めないため。コピーできる。
 */
function IssuedPassword({ issued }: { issued: NonNullable<AccountFormState["issued"]> }) {
  const [copied, setCopied] = useState(false);
  // 閉じたパスワード（同じ表示を、再描画で、また出さない）
  const [closed, setClosed] = useState<string | null>(null);
  if (closed === issued.password) return null;

  return (
    <div
      className="modal-backdrop"
      onKeyDown={(e) => {
        if (e.key === "Escape") setClosed(issued.password);
      }}
    >
      <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="issued-title">
        <h2 id="issued-title" style={{ marginTop: 0 }}>
          {issued.kind === "created" ? "アカウントを作成しました" : "パスワードを再発行しました"}
        </h2>
        <dl className="facts" style={{ margin: "0.5rem 0 1rem" }}>
          <dt>表示名</dt>
          <dd>
            {issued.displayName}（{issued.roleLabel}）
          </dd>
          <dt>メールアドレス（ID）</dt>
          <dd style={{ overflowWrap: "anywhere" }}>{issued.email}</dd>
          <dt>パスワード</dt>
          <dd>
            <code className="issued-password">{issued.password}</code>{" "}
            <button
              type="button"
              className="button small secondary"
              onClick={() => {
                navigator.clipboard
                  .writeText(issued.password)
                  .then(() => setCopied(true))
                  .catch(() => setCopied(false));
              }}
            >
              {copied ? "コピーしました" : "コピー"}
            </button>
          </dd>
        </dl>
        <p className="banner error" style={{ marginBottom: "1rem" }}>
          <strong>このパスワードは、今回だけ表示します。</strong>
          閉じると、二度と見られません。本人に、安全な方法（口頭・紙など。チャットやメールの本文は避ける）で伝えてください。
        </p>
        <button className="button" type="button" autoFocus onClick={() => setClosed(issued.password)}>
          閉じる（パスワードは、二度と表示されません）
        </button>
      </div>
    </div>
  );
}

/** アカウントの追加。初期パスワードは、自動で作る（管理者は、決められない） */
export function CreateAccountForm() {
  const [state, formAction, pending] = useActionState(createAccountAction, initial);

  return (
    <form action={formAction} className="stack">
      {state.error ? (
        <p className="error" role="alert">
          {state.error}
        </p>
      ) : null}
      {state.issued ? <IssuedPassword issued={state.issued} /> : null}

      <div className="field">
        <label htmlFor="account-email">メールアドレス（ログインの ID）</label>
        <input id="account-email" name="email" type="email" required maxLength={254} autoComplete="off" />
      </div>
      <div className="field">
        <label htmlFor="account-name">表示名</label>
        <input id="account-name" name="display_name" type="text" required maxLength={100} autoComplete="off" />
      </div>
      <div className="field">
        <label htmlFor="account-role">ロール</label>
        <select id="account-role" name="role" required defaultValue="">
          <option value="" disabled>
            選んでください
          </option>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </select>
      </div>
      <p className="muted" style={{ margin: 0 }}>
        初期パスワードは、自動で作られます。作成したあと、1 回だけ表示します。
      </p>
      <button className="button" type="submit" disabled={pending}>
        {pending ? "作成しています…" : "アカウントを作成する"}
      </button>
    </form>
  );
}

/** パスワードの再発行（確認のあと、新しいパスワードを 1 回だけ表示する。古いパスワードは、使えなくなる） */
export function ResetPasswordForm({ id, name }: { id: string; name: string }) {
  const [state, formAction, pending] = useActionState(resetPasswordAction, initial);

  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        if (!window.confirm(`${name} さんのパスワードを再発行します。古いパスワードは、使えなくなります。よろしいですか？`)) {
          e.preventDefault();
        }
      }}
    >
      <input type="hidden" name="id" value={id} />
      <button className="button small secondary" type="submit" disabled={pending}>
        {pending ? "再発行しています…" : "パスワードを再発行"}
      </button>
      {state.error ? (
        <p className="error" role="alert" style={{ marginBottom: 0 }}>
          {state.error}
        </p>
      ) : null}
      {state.issued ? <IssuedPassword issued={state.issued} /> : null}
    </form>
  );
}
