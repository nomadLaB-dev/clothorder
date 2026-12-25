"use client";

import { useId } from "react";
import Link from "next/link";
import { useTerms } from "./terms-context";

export interface StaffOption {
  id: string;
  name: string;
}

/**
 * 「誰からの依頼か」の選択欄（職員マスタから選ぶ。必須）。
 * 依頼を送るフォームには、必ず置く（自由入力は、廃止した）。
 */
export function RequesterField({ staff }: { staff: StaffOption[] }) {
  const selectId = useId();
  const terms = useTerms();

  return (
    <div className="field">
      <label htmlFor={selectId}>誰からの{terms.request}か</label>
      {staff.length === 0 ? (
        <p className="error" role="alert">
          職員が登録されていません。先に、
          <Link className="link" href="/staff">
            職員マスタ
          </Link>
          に登録してください。
        </p>
      ) : (
        <select id={selectId} name="requested_by" required defaultValue="">
          <option value="" disabled>
            選んでください
          </option>
          {staff.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
