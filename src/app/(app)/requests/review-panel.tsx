"use client";

import { useId, useState } from "react";
import { useFormStatus } from "react-dom";
import {
  CANCELLATION_FEE_MAX_MEALS,
  CANCELLATION_FEE_MAX_NOTE_LENGTH,
  CANCELLATION_FEE_MAX_YEN,
  CANCELLATION_FEE_MIN_MEALS,
  CANCELLATION_FEE_MIN_YEN,
  type CancellationFeeStatus,
} from "@/lib/requests/cancellation-fee";
import { approveRequestAction, updateCancellationFeeAction } from "./actions";

interface ApproveModeProps {
  mode: "approve";
  requestId: string;
  deadlineStatus: string;
}

interface EditModeProps {
  mode: "edit";
  requestId: string;
  initialStatus: CancellationFeeStatus | null;
  initialMeals: number | null;
  initialYen: number | null;
  initialNote: string | null;
  returnTo: string;
}

export type RequestReviewPanelProps = ApproveModeProps | EditModeProps;

function SubmitButton({
  label,
  pendingLabel,
  className = "button mobile-full-btn",
}: {
  label: string;
  pendingLabel: string;
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button className={className} type="submit" disabled={pending} style={{ width: "100%" }}>
      {pending ? pendingLabel : label}
    </button>
  );
}

const APPROVE_OPTIONS: { value: CancellationFeeStatus; label: string; tone?: "warn" | "danger" }[] = [
  { value: "none", label: "キャンセル料なし" },
  { value: "checking", label: "キャンセル確認中", tone: "warn" },
  { value: "incurred", label: "キャンセル料あり", tone: "danger" },
];

const EDIT_OPTIONS: { value: CancellationFeeStatus; label: string; tone?: "warn" | "danger" }[] = [
  { value: "none", label: "キャンセル料なし" },
  { value: "checking", label: "確認中", tone: "warn" },
  { value: "incurred", label: "キャンセル料あり", tone: "danger" },
];

export function RequestReviewPanel(props: RequestReviewPanelProps) {
  const baseId = useId();

  if (props.mode === "approve") {
    return <ApproveReviewForm baseId={baseId} requestId={props.requestId} deadlineStatus={props.deadlineStatus} />;
  }

  return (
    <EditCancellationFeeForm
      baseId={baseId}
      requestId={props.requestId}
      initialStatus={props.initialStatus}
      initialMeals={props.initialMeals}
      initialYen={props.initialYen}
      initialNote={props.initialNote}
      returnTo={props.returnTo}
    />
  );
}

function ApproveReviewForm({
  baseId,
  requestId,
  deadlineStatus,
}: {
  baseId: string;
  requestId: string;
  deadlineStatus: string;
}) {
  const [status, setStatus] = useState<CancellationFeeStatus>("none");
  const [meals, setMeals] = useState("");
  const [yen, setYen] = useState("");
  const [note, setNote] = useState("");

  const isIncurred = status === "incurred";
  const isChecking = status === "checking";

  return (
    <form action={approveRequestAction} className="fee-review-form">
      <input type="hidden" name="id" value={requestId} />

      {deadlineStatus === "past_second" ? (
        <div className="banner warn fee-deadline-hint" role="note">
          2日前締切超過：業者へのキャンセル可否を確認してください
        </div>
      ) : null}

      <fieldset className="fee-radio-fieldset">
        <legend className="fee-radio-legend">キャンセル料の対応</legend>
        <div className="fee-radio-group" role="radiogroup" aria-label="キャンセル料の対応">
          {APPROVE_OPTIONS.map((opt) => {
            const inputId = `${baseId}-approve-${opt.value}`;
            const toneClass = opt.tone ? ` ${opt.tone}` : "";
            return (
              <label key={opt.value} htmlFor={inputId} className={`fee-radio-pill${toneClass}`}>
                <input
                  id={inputId}
                  type="radio"
                  name="cancellation_fee_status"
                  value={opt.value}
                  checked={status === opt.value}
                  onChange={() => setStatus(opt.value)}
                />
                <span>{opt.label}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {isIncurred ? (
        <div className="fee-inputs-box">
          <div className="fee-fields-row">
            <div className="fee-field">
              <label htmlFor={`${baseId}-meals`}>対象食数（任意）</label>
              <input
                id={`${baseId}-meals`}
                type="number"
                name="cancellation_fee_meals"
                min={CANCELLATION_FEE_MIN_MEALS}
                max={CANCELLATION_FEE_MAX_MEALS}
                step={1}
                inputMode="numeric"
                placeholder="1〜100"
                value={meals}
                onChange={(e) => setMeals(e.target.value)}
              />
            </div>
            <div className="fee-field">
              <label htmlFor={`${baseId}-yen`}>金額（円・任意）</label>
              <input
                id={`${baseId}-yen`}
                type="number"
                name="cancellation_fee_yen"
                min={CANCELLATION_FEE_MIN_YEN}
                max={CANCELLATION_FEE_MAX_YEN}
                step={1}
                inputMode="numeric"
                placeholder="0〜1000000"
                value={yen}
                onChange={(e) => setYen(e.target.value)}
              />
            </div>
          </div>
          <div className="fee-field">
            <label htmlFor={`${baseId}-note`}>メモ（任意）</label>
            <input
              id={`${baseId}-note`}
              type="text"
              name="cancellation_fee_note"
              maxLength={CANCELLATION_FEE_MAX_NOTE_LENGTH}
              placeholder="例: 12/26 昼・夕の2食分、外部調達分"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </div>
      ) : null}

      {isChecking ? (
        <div className="fee-inputs-box">
          <div className="fee-field">
            <label htmlFor={`${baseId}-note`}>メモ（任意）</label>
            <input
              id={`${baseId}-note`}
              type="text"
              name="cancellation_fee_note"
              maxLength={CANCELLATION_FEE_MAX_NOTE_LENGTH}
              placeholder="例: 業者へキャンセル可否を確認中"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </div>
      ) : null}

      <SubmitButton
        label={isIncurred ? "承認してキャンセル料を記録" : "承認する"}
        pendingLabel="承認中…"
      />
    </form>
  );
}

function EditCancellationFeeForm({
  baseId,
  requestId,
  initialStatus,
  initialMeals,
  initialYen,
  initialNote,
  returnTo,
}: {
  baseId: string;
  requestId: string;
  initialStatus: CancellationFeeStatus | null;
  initialMeals: number | null;
  initialYen: number | null;
  initialNote: string | null;
  returnTo: string;
}) {
  const [status, setStatus] = useState<CancellationFeeStatus>(initialStatus ?? "none");
  const [meals, setMeals] = useState(initialMeals !== null ? String(initialMeals) : "");
  const [yen, setYen] = useState(initialYen !== null ? String(initialYen) : "");
  const [note, setNote] = useState(initialNote ?? "");

  const isCheckingInitial = initialStatus === "checking";
  const isIncurred = status === "incurred";

  return (
    <details className="fold fee-edit-details" open={isCheckingInitial}>
      <summary>{isCheckingInitial ? "確認結果を入力" : "キャンセル料を記録・変更"}</summary>
      <form action={updateCancellationFeeAction} className="fee-review-form fee-edit-form">
        <input type="hidden" name="request_id" value={requestId} />
        <input type="hidden" name="return_to" value={returnTo} />

        <div className="fee-radio-group fee-radio-group-inline" role="radiogroup" aria-label="キャンセル料区分">
          {EDIT_OPTIONS.map((opt) => {
            const inputId = `${baseId}-edit-${opt.value}`;
            const toneClass = opt.tone ? ` ${opt.tone}` : "";
            return (
              <label key={opt.value} htmlFor={inputId} className={`fee-radio-pill${toneClass}`}>
                <input
                  id={inputId}
                  type="radio"
                  name="cancellation_fee_status"
                  value={opt.value}
                  checked={status === opt.value}
                  onChange={() => setStatus(opt.value)}
                />
                <span>{opt.label}</span>
              </label>
            );
          })}
        </div>

        {isIncurred ? (
          <div className="fee-fields-row">
            <div className="fee-field">
              <label htmlFor={`${baseId}-edit-meals`}>対象食数（任意・1〜100）</label>
              <input
                id={`${baseId}-edit-meals`}
                type="number"
                name="cancellation_fee_meals"
                min={CANCELLATION_FEE_MIN_MEALS}
                max={CANCELLATION_FEE_MAX_MEALS}
                step={1}
                inputMode="numeric"
                placeholder="例: 2"
                value={meals}
                onChange={(e) => setMeals(e.target.value)}
              />
            </div>
            <div className="fee-field">
              <label htmlFor={`${baseId}-edit-yen`}>金額（円・任意・0〜1000000）</label>
              <input
                id={`${baseId}-edit-yen`}
                type="number"
                name="cancellation_fee_yen"
                min={CANCELLATION_FEE_MIN_YEN}
                max={CANCELLATION_FEE_MAX_YEN}
                step={1}
                inputMode="numeric"
                placeholder="例: 1200"
                value={yen}
                onChange={(e) => setYen(e.target.value)}
              />
            </div>
          </div>
        ) : null}

        <div className="fee-field">
          <label htmlFor={`${baseId}-edit-note`}>メモ（任意）</label>
          <input
            id={`${baseId}-edit-note`}
            type="text"
            name="cancellation_fee_note"
            maxLength={CANCELLATION_FEE_MAX_NOTE_LENGTH}
            placeholder={
              isIncurred
                ? "例: 12/26 昼・夕の2食分、外部調達分"
                : status === "checking"
                  ? "例: 業者へキャンセル可否を確認中"
                  : "例: 業者にてキャンセル対応済み"
            }
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>

        <div className="fee-edit-submit">
          <SubmitButton label="記録を保存" pendingLabel="保存中…" className="button small mobile-full-btn" />
        </div>
      </form>
    </details>
  );
}
