"use client";

import {
  checkRequestDeadline,
  deadlineMessage,
  isPastTargetDate,
  PAST_TARGET_MESSAGE,
  type DeadlineSettings,
} from "@/lib/dates/deadline";
import { useTerms } from "../terms-context";

/**
 * 締切の警告（対象日の N 日前・M 日前の、設定の時刻。日本時間）。警告のみで、依頼は送れる。
 * 日数と時刻は、施設の設定（親の server component が読んで、渡す）。
 * 日付は、対象日（変更が効き始める日）。
 * 判定の時刻は、ブラウザの時計ではなく、サーバーが画面を作った時刻（now）。端末の時計がずれていても、DB の判定と揃う。
 * rejectPast のとき、対象日が今日より前なら、警告ではなく「送れません」を出す（サーバーも、同じ規則で拒否する）。
 */
export function DeadlineNotice({
  targetDate,
  settings,
  now,
  rejectPast = false,
}: {
  targetDate: string;
  settings: DeadlineSettings;
  /** サーバーが画面を作った時刻（ISO 8601） */
  now: string;
  rejectPast?: boolean;
}) {
  const terms = useTerms();
  if (!targetDate) return null;
  const at = new Date(now);
  let past = false;
  let status;
  try {
    past = rejectPast && isPastTargetDate(targetDate, at);
    status = checkRequestDeadline(targetDate, at, settings).status;
  } catch {
    return null;
  }
  if (past) {
    return (
      <p className="banner error" role="alert">
        <strong>送れません：</strong>
        {PAST_TARGET_MESSAGE}
      </p>
    );
  }
  if (status === "normal") return null;

  const isUrgent = status === "past_second";
  return (
    <p className={isUrgent ? "banner error" : "banner warn"} role={isUrgent ? "alert" : "status"}>
      <strong>締切注意：</strong>
      {deadlineMessage(status, settings)}（{terms.request}は、送れます。受け付けられるかは、厨房が判断します）
    </p>
  );
}
