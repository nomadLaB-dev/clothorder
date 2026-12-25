/**
 * 「入所者数に数えない」の印（検食・職員食など）。印のある行も、食数・炊飯量・食札・配膳一覧には、
 * ほかの利用者と同じに数える。入所者数・アレルギーの人数・利用者の登録の判定・余りを出す相手の候補からは、除く。
 */
export function TastingField({ defaultChecked = false }: { defaultChecked?: boolean }) {
  return (
    <div className="field">
      <label className="check-pill" style={{ alignSelf: "flex-start" }}>
        <input type="checkbox" name="is_tasting" defaultChecked={defaultChecked} />
        <span>入所者数に数えない（検食など）</span>
      </label>
      <span className="hint">
        食数・炊飯量・食札・配膳一覧には、ほかの利用者と同じに数えます。入所者数やアレルギーの人数には、数えません。
      </span>
    </div>
  );
}
