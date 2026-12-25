"use client";

import { useId, useState } from "react";
import { ALLERGY_STATUS_LABELS, type AllergyStatus } from "@/lib/diet/describe";

export type AllergenCategory = "mandatory" | "recommended" | "custom";

export interface AllergenOption {
  id: string;
  label: string;
  category: AllergenCategory;
}

// 品目数は、マスタの実数から出す（区分は、現場が画面で変えられるため）
const CATEGORY_TITLES: Record<AllergenCategory, (count: number) => string> = {
  mandatory: (n) => `表示義務のある ${n} 品目（特定原材料）`,
  recommended: () => "表示が推奨されている品目（特定原材料に準ずるもの）",
  custom: () => "施設で追加した品目",
};

/**
 * アレルギー（人に付く情報）の入力欄。
 * 確認状況（未確認・なし・あり）は、必ず明示的に選ばせる。「あり」のときだけ、アレルゲンを選べる。
 * 項目名は、parseAllergyForm（src/lib/diet/form.ts）と対応している。
 */
export function AllergyFields({
  allergens,
  defaults = {},
}: {
  allergens: AllergenOption[];
  defaults?: { status?: AllergyStatus; allergenIds?: string[]; note?: string };
}) {
  const uid = useId();
  const noteId = `${uid}-allergy_note`;
  const [status, setStatus] = useState<AllergyStatus | "">(defaults.status ?? "");
  const hasAllergy = status === "present";

  const groups = (["mandatory", "recommended", "custom"] as const)
    .map((category) => ({ category, items: allergens.filter((a) => a.category === category) }))
    .filter((g) => g.items.length > 0);

  return (
    <fieldset className="group">
      <legend>アレルギー</legend>
      <div className="check-grid" role="radiogroup" aria-label="アレルギーの確認状況">
        {(["unconfirmed", "none", "present"] as const).map((value) => (
          <label className={value === "present" ? "check-pill danger" : "check-pill"} key={value}>
            <input
              type="radio"
              name="allergy_status"
              value={value}
              checked={status === value}
              onChange={() => setStatus(value)}
              required
            />
            <span>{ALLERGY_STATUS_LABELS[value]}</span>
          </label>
        ))}
      </div>
      <p className="hint" style={{ margin: "0 0 0.75rem" }}>
        「未確認」は、まだ確認が取れていない状態です。「なし」とは区別して、厨房に表示されます。
      </p>

      {groups.map(({ category, items }) => {
        const checkedCount = items.filter((a) => defaults.allergenIds?.includes(a.id)).length;
        const checks = (
          <div className="check-grid">
            {items.map((a) => (
              <label className="check-pill danger" key={a.id}>
                <input
                  type="checkbox"
                  name="allergen_ids"
                  value={a.id}
                  disabled={!hasAllergy}
                  defaultChecked={defaults.allergenIds?.includes(a.id)}
                />
                <span>{a.label}</span>
              </label>
            ))}
          </div>
        );
        // 表示義務の品目は、常に開いておく。ほかは、選ばれているときだけ、最初から開く。
        return category === "mandatory" ? (
          <div key={category} style={{ marginBottom: "0.75rem" }}>
            <p className="hint" style={{ margin: "0 0 0.4rem", fontWeight: 600 }}>
              {CATEGORY_TITLES[category](items.length)}
            </p>
            {checks}
          </div>
        ) : (
          <details className="fold" key={category} open={checkedCount > 0}>
            <summary>
              {CATEGORY_TITLES[category](items.length)}（{items.length}品目{checkedCount > 0 ? `・初期選択 ${checkedCount}` : ""}）
            </summary>
            {checks}
          </details>
        );
      })}
      {allergens.length === 0 ? <p className="muted">アレルゲンのマスタがありません。</p> : null}

      <div className="field">
        <label htmlFor={noteId}>
          アレルギーの補足 <span className="hint">（例: 加熱すれば可。アレルゲンは、上のチェックで選びます）</span>
        </label>
        <input
          id={noteId}
          name="allergy_note"
          type="text"
          disabled={!hasAllergy}
          defaultValue={defaults.note ?? ""}
        />
      </div>
    </fieldset>
  );
}
