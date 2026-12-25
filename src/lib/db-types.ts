import type { Database } from "@/lib/database.types";

/** テーブルの 1 行の型 */
export type Row<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Row"];
