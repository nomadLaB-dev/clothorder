"use client";

import { useActionState, useEffect, useRef } from "react";
import { PASSWORD_POLICY_TEXT, MAX_PASSWORD_LENGTH } from "@/lib/accounts/password-policy";
import { changePasswordAction, type PasswordFormState } from "./actions";

const initial: PasswordFormState = { error: null };

export function PasswordForm() {
  const [state, formAction, pending] = useActionState(changePasswordAction, initial);
  const formRef = useRef<HTMLFormElement>(null);

  // 変更できたら、入力欄を、空に戻す（パスワードを、画面に残さない）
  useEffect(() => {
    if (state.done) formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={formAction} className="stack">
      {state.error ? (
        <p className="banner error" role="alert" style={{ margin: 0 }}>
          {state.error}
        </p>
      ) : null}
      {state.done ? (
        <p className="banner ok" role="status" style={{ margin: 0 }}>
          パスワードを変更しました。ほかの端末でログインしていた場合は、ログアウトされます。
        </p>
      ) : null}

      <div className="field">
        <label htmlFor="current_password">現在のパスワード</label>
        <input
          id="current_password"
          name="current_password"
          type="password"
          required
          autoComplete="current-password"
          maxLength={MAX_PASSWORD_LENGTH}
        />
      </div>
      <div className="field">
        <label htmlFor="new_password">新しいパスワード</label>
        <input
          id="new_password"
          name="new_password"
          type="password"
          required
          autoComplete="new-password"
          minLength={10}
          maxLength={MAX_PASSWORD_LENGTH}
          aria-describedby="password-policy"
        />
        <span id="password-policy" className="hint">
          {PASSWORD_POLICY_TEXT}
        </span>
      </div>
      <div className="field">
        <label htmlFor="confirm_password">新しいパスワード（確認）</label>
        <input
          id="confirm_password"
          name="confirm_password"
          type="password"
          required
          autoComplete="new-password"
          minLength={10}
          maxLength={MAX_PASSWORD_LENGTH}
        />
      </div>
      <div>
        <button className="button mobile-full-btn" type="submit" disabled={pending}>
          {pending ? "変更しています…" : "パスワードを変更する"}
        </button>
      </div>
    </form>
  );
}
