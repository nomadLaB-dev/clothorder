import "server-only";
import { createClient } from "@/lib/supabase/server";
import { describeNotification, type NotificationKind, type NotificationText } from "./describe";

export interface NotificationView {
  id: string;
  createdAt: string;
  read: boolean;
  text: NotificationText;
}

/** 自分の未読の数（厨房・システム管理者以外は 0。DB の RLS が決める） */
export async function loadUnreadCount(): Promise<number> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("unread_notification_count");
  if (error) return 0;
  return data ?? 0;
}

/** 通知の一覧（新しい順）。氏名・部屋・施設名は、いまの利用者のデータから引く */
export async function loadNotifications(limit = 100): Promise<NotificationView[]> {
  const supabase = await createClient();

  const { data: rows, error } = await supabase
    .from("notifications")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`通知を読み込めませんでした: ${error.message}`);
  if (!rows || rows.length === 0) return [];

  const [residents, reads, settings] = await Promise.all([
    supabase.from("residents").select("id, name, room").in("id", [...new Set(rows.map((r) => r.resident_id))]),
    supabase.from("notification_reads").select("notification_id").in("notification_id", rows.map((r) => r.id)),
    supabase.from("app_settings").select("facility_name").maybeSingle(),
  ]);
  if (residents.error) throw new Error(`利用者を読み込めませんでした: ${residents.error.message}`);
  if (reads.error) throw new Error(`既読を読み込めませんでした: ${reads.error.message}`);

  const byId = new Map((residents.data ?? []).map((r) => [r.id, r]));
  const readIds = new Set((reads.data ?? []).map((r) => r.notification_id));
  const facilityName = settings.data?.facility_name ?? null;

  return rows.map((n) => {
    const resident = byId.get(n.resident_id);
    return {
      id: n.id,
      createdAt: n.created_at,
      read: readIds.has(n.id),
      text: describeNotification(
        { kind: n.kind as NotificationKind, payload: n.payload },
        { residentId: n.resident_id, residentName: resident?.name ?? "（不明）", room: resident?.room ?? null, facilityName },
      ),
    };
  });
}
