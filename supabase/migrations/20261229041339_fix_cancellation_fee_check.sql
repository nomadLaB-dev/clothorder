-- キャンセル料の整合性チェック: 状態が未設定の行の食数・金額・メモを拒否する。
-- 以前の式は、状態が null で値があると全体が null になり、CHECK を通っていた。
alter table public.requests
  drop constraint requests_cancellation_fee_consistency_check,
  add constraint requests_cancellation_fee_consistency_check check (
    case
      when cancellation_fee_status is null then
        cancellation_fee_meals is null
        and cancellation_fee_yen is null
        and cancellation_fee_note is null
      when cancellation_fee_status in ('checking', 'none') then
        cancellation_fee_meals is null
        and cancellation_fee_yen is null
      else true
    end
  );
