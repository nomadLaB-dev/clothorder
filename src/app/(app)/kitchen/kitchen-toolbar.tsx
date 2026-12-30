"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTerms } from "../terms-context";
import { kitchenHref, kitchenPdfHref, type MealFocus, type RosterSort } from "./kitchen-url";

export function KitchenToolbar({
  date,
  prevDate,
  nextDate,
  isToday,
  meal,
  sort,
}: {
  date: string;
  prevDate: string;
  nextDate: string;
  isToday: boolean;
  meal: MealFocus;
  sort: RosterSort;
}) {
  const router = useRouter();
  const terms = useTerms();
  const documentName = `${terms.instruction}書`;

  return (
    <nav className="date-nav" aria-label="日付の切り替えと PDF">
      <div className="kitchen-toolbar-dates">
        <Link className="button secondary small" href={kitchenHref(prevDate, meal, sort)}>
          ◀ 前日
        </Link>
        <input
          type="date"
          className="date-input-compact"
          value={date}
          aria-label="表示する日付"
          onChange={(e) => {
            if (e.target.value) router.push(kitchenHref(e.target.value, meal, sort));
          }}
        />
        <Link className="button secondary small" href={kitchenHref(nextDate, meal, sort)}>
          翌日 ▶
        </Link>
        {!isToday ? (
          <Link className="button secondary small" href={kitchenHref(null, meal, sort)}>
            今日に戻る
          </Link>
        ) : null}
      </div>
      {/*
        調理指示書は、PDF で出す（ブラウザの印刷ではなく、サーバーで、A4 の固定レイアウトにする）。
        next/link ではなく、素の <a> にする: Link は先読みで、PDF を作らせてしまうため。
      */}
      <div className="kitchen-toolbar-pdfs">
        <span className="btn-group" role="group" aria-label={`${documentName}の PDF`}>
          <a
            className="button small"
            href={kitchenPdfHref(date, meal, sort)}
            target="_blank"
            rel="noopener"
            title={`いま表示している食事・並び順の${documentName}を、PDF で開きます`}
          >
            PDF（表示中）
          </a>
          <a
            className="button secondary small"
            href={kitchenPdfHref(date, meal, sort, "all")}
            target="_blank"
            rel="noopener"
            title={`全食とおやつをまとめた、${documentName}の全体を、PDF で開きます`}
          >
            PDF（全体）
          </a>
        </span>
      </div>
    </nav>
  );
}
