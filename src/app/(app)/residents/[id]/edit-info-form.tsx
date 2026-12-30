"use client";

import { useActionState, useId } from "react";
import { formatAge } from "@/lib/dates/age";
import { FLOOR_MAX, FLOOR_MIN, ROOM_MAX, ROOM_MIN } from "@/lib/diet/rooms";
import { updateResidentInfoAction, type FormState } from "../actions";
import { IntegerInput } from "../integer-input";
import { TastingField } from "../tasting-field";

const initial: FormState = { error: null };

export function EditInfoForm({
  resident,
  today,
}: {
  today: string;
  resident: {
    id: string;
    family_name: string;
    given_name: string;
    family_furigana: string | null;
    given_furigana: string | null;
    birth_date: string | null;
    floor: number | null;
    room: number | null;
    is_tasting: boolean;
  };
}) {
  const uid = useId();
  const [state, formAction, pending] = useActionState(updateResidentInfoAction, initial);

  const familyNameId = `${uid}-family_name`;
  const givenNameId = `${uid}-given_name`;
  const familyFuriganaId = `${uid}-family_furigana`;
  const givenFuriganaId = `${uid}-given_furigana`;
  const birthDateId = `${uid}-birth_date`;
  const roomId = `${uid}-room`;
  const floorId = `${uid}-floor`;

  return (
    <form action={formAction}>
      <input type="hidden" name="id" value={resident.id} />
      {state.error ? (
        <p className="error" role="alert">
          {state.error}
        </p>
      ) : null}
      {state.message ? (
        <p className="banner ok" role="status">
          {state.message}
        </p>
      ) : null}

      <div className="form-grid">
        <div className="field">
          <label htmlFor={familyNameId}>姓</label>
          <input id={familyNameId} name="family_name" type="text" defaultValue={resident.family_name} required />
        </div>
        <div className="field">
          <label htmlFor={givenNameId}>名</label>
          <input id={givenNameId} name="given_name" type="text" defaultValue={resident.given_name} required />
        </div>
        <div className="field">
          <label htmlFor={familyFuriganaId}>姓のふりがな</label>
          <input
            id={familyFuriganaId}
            name="family_furigana"
            type="text"
            defaultValue={resident.family_furigana ?? ""}
          />
        </div>
        <div className="field">
          <label htmlFor={givenFuriganaId}>名のふりがな</label>
          <input
            id={givenFuriganaId}
            name="given_furigana"
            type="text"
            defaultValue={resident.given_furigana ?? ""}
          />
        </div>
        <div className="field">
          <label htmlFor={birthDateId}>
            生年月日{" "}
            <span className="hint">
              {resident.birth_date ? `（${formatAge(resident.birth_date, today)}）` : "（未入力）"}
            </span>
          </label>
          <input
            id={birthDateId}
            name="birth_date"
            type="date"
            min="1900-01-01"
            max={today}
            defaultValue={resident.birth_date ?? ""}
          />
        </div>
        <div className="field">
          <label htmlFor={roomId}>部屋</label>
          <IntegerInput
            id={roomId}
            name="room"
            min={ROOM_MIN}
            max={ROOM_MAX}
            defaultValue={resident.room ?? ""}
          />
        </div>
        <div className="field">
          <label htmlFor={floorId}>
            階{" "}
            <span className="hint">
              （{FLOOR_MIN}〜{FLOOR_MAX}）
            </span>
          </label>
          <IntegerInput
            id={floorId}
            name="floor"
            min={FLOOR_MIN}
            max={FLOOR_MAX}
            defaultValue={resident.floor ?? ""}
          />
        </div>
      </div>
      <TastingField defaultChecked={resident.is_tasting} />
      <button className="button mobile-full-btn" type="submit" disabled={pending}>
        {pending ? "保存中…" : "基本情報を保存する"}
      </button>
    </form>
  );
}
