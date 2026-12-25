-- 関数の中に、WHERE の無い UPDATE / DELETE が無いこと
--
-- Supabase の API（authenticator ロール）では、pg-safeupdate が有効で、WHERE の無い UPDATE / DELETE は拒否される。
-- このテストは postgres ロールで動き、safeupdate を読み込めない（load が許可されない）ため、関数の中身を検査する。
-- 単一行の設定テーブルでも、`where id` のように、書く。
begin;
select no_plan();

select is(
  (select coalesce(string_agg(n.nspname || '.' || p.proname, ', ' order by p.proname), '')
     from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    cross join lateral regexp_matches(
      regexp_replace(p.prosrc, '--[^\n]*', '', 'g'),
      '((?:update\s+(?:only\s+)?[\w."]+\s+(?:as\s+\w+\s+)?set|delete\s+from\s+[\w."]+)[^;]*);',
      'gi'
    ) as m
    where n.nspname in ('public', 'private')
      and m[1] !~* '\mwhere\M'),
  '',
  'public / private の関数に、WHERE の無い UPDATE / DELETE が無い'
);

select * from finish();
rollback;
