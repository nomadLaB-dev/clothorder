"use client";

import { useActionState, useId } from "react";
import { recordLeftoverUseAction, type LeftoverFormState } from "../actions";

const initial: LeftoverFormState = { error: null };

/**
 * 余りを使う。選べるのは、「食べられる人」だけ。
 * （画面で選べても、選べなくても、最後は DB が、アレルギーを確認して、食べられない人には、使わせない）
 */
export function UseLeftoverForm({
  leftoverId,
  maxQuantity,
  residents,
}: {
  leftoverId: string;
  maxQuantity: number;
  residents: Array<{ id: string; label: string }>;
}) {
  const [state, formAction, pending] = useActionState(recordLeftoverUseAction, initial);
  const uid = useId();
  const residentSelectId = `${uid}-resident-id`;
  const qtyId = `${uid}-quantity`;
  const noteId = `${uid}-note`;

  return (
    <form action={formAction} className="stack">
      <input type="hidden" name="leftover_id" value={leftoverId} />
      {state.error ? (
        <p className="banner error" role="alert" style={{ margin: 0 }}>
          {state.error}
        </p>
      ) : null}
      {state.message ? (
        <p className="banner ok" role="status" style={{ margin: 0 }}>
          {state.message}
        </p>
      ) : null}

      <div className="field" style={{ marginBottom: 0 }}>
        <label htmlFor={residentSelectId}>誰に使うか（食べられる人）</label>
        <select id={residentSelectId} name="resident_id" required defaultValue="">
          <option value="">{residents.length > 0 ? "選んでください" : "食べられる人が、いません"}</option>
          {residents.map((r) => (
            <option key={r.id} value={r.id}>
              {r.label}
            </option>
          ))}
        </select>
      </div>

      <div className="field" style={{ marginBottom: 0 }}>
        <label htmlFor={qtyId}>何食</label>
        <input
          id={qtyId}
          name="quantity"
          type="number"
          min={1}
          max={maxQuantity}
          step={1}
          defaultValue={1}
          required
        />
        <span className="hint">残り {maxQuantity} 食</span>
      </div>

      <div className="field" style={{ marginBottom: 0 }}>
        <label htmlFor={noteId}>
          メモ <span className="hint">（任意）</span>
        </label>
        <input id={noteId} name="note" type="text" placeholder="例: 昼食の代わり" />
      </div>

      <button
        className="button"
        type="submit"
        disabled={pending || residents.length === 0}
        style={{ width: "100%" }}
      >
        {pending ? "記録中…" : "使った、と記録する"}
      </button>
    </form>
  );
}
