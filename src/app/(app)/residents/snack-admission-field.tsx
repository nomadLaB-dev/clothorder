/**
 * 入所（新規・再入所）のときの、最初のおやつの設定。基本食箋とは別の項目。
 * 入所したあとの変更は、利用者の画面の「おやつ」から出す（承認が要る）。
 */
export function SnackAdmissionField({ defaultChecked = false }: { defaultChecked?: boolean }) {
  return (
    <fieldset className="group">
      <legend>おやつ</legend>
      <div className="checks">
        <label className="check-pill">
          <input type="checkbox" name="snack" defaultChecked={defaultChecked} />
          <span>おやつあり</span>
        </label>
      </div>
    </fieldset>
  );
}
