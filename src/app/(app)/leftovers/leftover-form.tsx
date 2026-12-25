"use client";

import { useActionState, useId } from "react";
import { LEFTOVER_REASON_LABELS, type LeftoverReason } from "@/lib/leftovers/form";
import type { AllergyStatus } from "@/lib/diet/describe";
import { AllergyFields, type AllergenOption } from "../residents/allergy-fields";
import type { LeftoverFormState } from "./actions";

const initial: LeftoverFormState = { error: null };

export interface LeftoverDefaults {
  id?: string;
  name?: string;
  quantity?: number;
  expiresOn?: string;
  reason?: LeftoverReason;
  note?: string;
  allergyStatus?: AllergyStatus;
  allergenIds?: string[];
}

/** 余りの登録・変更の入力欄。アレルゲン（未確認・なし・あり）は、必ず明示して選ぶ。 */
export function LeftoverForm({
  action,
  allergens,
  defaults = {},
  submitLabel,
}: {
  action: (prev: LeftoverFormState, formData: FormData) => Promise<LeftoverFormState>;
  allergens: AllergenOption[];
  defaults?: LeftoverDefaults;
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState(action, initial);
  const uid = useId();
  const nameId = `${uid}-name`;
  const quantityId = `${uid}-quantity`;
  const expiresId = `${uid}-expires-on`;
  const reasonId = `${uid}-reason`;
  const noteId = `${uid}-note`;

  return (
    <form action={formAction} className="stack">
      {defaults.id ? <input type="hidden" name="id" value={defaults.id} /> : null}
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

      <div className="form-grid">
        <div className="field">
          <label htmlFor={nameId}>商品名</label>
          <input id={nameId} name="name" type="text" defaultValue={defaults.name ?? ""} required autoComplete="off" />
        </div>
        <div className="field">
          <label htmlFor={quantityId}>数量（食数）</label>
          <input
            id={quantityId}
            name="quantity"
            type="number"
            min={1}
            step={1}
            defaultValue={defaults.quantity ?? 1}
            required
          />
        </div>
        <div className="field">
          <label htmlFor={expiresId}>賞味期限</label>
          <input id={expiresId} name="expires_on" type="date" defaultValue={defaults.expiresOn ?? ""} required />
        </div>
        <div className="field">
          <label htmlFor={reasonId}>余った理由</label>
          <select id={reasonId} name="reason" defaultValue={defaults.reason ?? "other"}>
            {(Object.keys(LEFTOVER_REASON_LABELS) as LeftoverReason[]).map((r) => (
              <option key={r} value={r}>
                {LEFTOVER_REASON_LABELS[r]}
              </option>
            ))}
          </select>
        </div>
      </div>

      <AllergyFields
        allergens={allergens}
        defaults={{ status: defaults.allergyStatus, allergenIds: defaults.allergenIds }}
      />

      <div className="field" style={{ marginBottom: 0 }}>
        <label htmlFor={noteId}>
          備考 <span className="hint">（任意）</span>
        </label>
        <input id={noteId} name="note" type="text" defaultValue={defaults.note ?? ""} />
      </div>

      <div>
        <button className="button" type="submit" disabled={pending}>
          {pending ? "保存中…" : submitLabel}
        </button>
      </div>
    </form>
  );
}
