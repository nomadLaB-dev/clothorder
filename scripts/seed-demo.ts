/**
 * 開発用のデモデータ（利用者 20 名・入所期間・基本食箋・職員）を投入する（ローカルの Supabase 専用）。
 *
 *   npm run seed:demo                        … 未登録のデモ利用者だけ追加（冪等）
 *   npm run seed:demo -- --reset             … 20 名のデモ利用者を削除して作り直す
 *   npm run seed:demo -- --reset --long-notes … 利用者 F〜I の食札特記を、長文にして投入する（食札・調理指示の PDF で、
 *                                              長い特記の折り返し・省略を確かめる用。#8 の 4 パターン。既定のデモデータは変えない）
 *
 * ・施設の名前が初期値（（未設定））のままなら、開発用の名前にする（設定済みの名前は、上書きしない）。
 * ・接続先が localhost / 127.0.0.1 でなければ、実行を拒否する（本番を壊さないため）。
 * ・サービスロールキーを使う。ローカル開発専用スクリプト。
 */
import { existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/lib/database.types";
import { DEFAULT_SERVE_TIMES } from "../src/lib/meals/serve-times";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.error(
    [
      "NEXT_PUBLIC_SUPABASE_URL と SUPABASE_SERVICE_ROLE_KEY が必要です。",
      "ローカルの値は、`supabase status -o env` で確認できます（.env.local に書いてください）。",
    ].join("\n"),
  );
  process.exit(1);
}

const host = new URL(url).hostname;
if (!["127.0.0.1", "localhost", "::1", "[::1]"].includes(host)) {
  console.error(`接続先が、ローカルではありません（${host}）。デモデータは、ローカルにだけ投入できます。`);
  process.exit(1);
}

const reset = process.argv.includes("--reset");
const useLongNotes = process.argv.includes("--long-notes");
const admin = createClient<Database>(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const SITE_NAME = "開発用 施設 × 厨房";
const START_DATE = "2026-11-23";
const START_MEAL: Database["public"]["Enums"]["meal_slot"] = "asa";

type AllergyStatus = Database["public"]["Enums"]["allergy_status"];
type CookingName = "普通" | "軟飯" | "ミキサー";
type PortionName = "普通" | "大盛り";
type SideName = "普通" | "乱" | "きざみ" | "ミキサー";
type SoupName = "具あり" | "具無し";

interface DemoResidentSpec {
  id: string;
  familyName: string;
  givenName: string;
  familyFurigana: string;
  givenFurigana: string;
  birthDate: string;
  floor: 2 | 3;
  room: number;
  cooking: CookingName;
  portion: PortionName;
  side: SideName;
  soup: SoupName;
  snack: true;
  allergyStatus: AllergyStatus;
  allergens: readonly string[];
  allergyNote: string | null;
  utensils: readonly string[];
  restrictions: readonly string[];
  cardNote: string | null;
}

/**
 * --long-notes のときに、食札特記を差し替える利用者（givenName）と、その特記。
 * 食札の特記が長いときの崩れ（#8）を、再現して確かめるための 4 パターン。アプリの入力上限は 500 字。
 */
const LONG_NOTES: Readonly<Record<string, string>> = {
  F: "嚥下機能低下のためミキサー食。とろみは中間とろみ(濃度3)で、水分摂取時は必ず見守りを行い、義歯は食後に必ず洗浄、夜間は外して保管。",
  G: "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789abcdefghijklmnopqrstuvwxyz0123456789ABCD",
  H: "特記事項の長文テスト。".repeat(45),
  I: "①熱いものは冷ます ②魚は肉に代替 ③とろみ剤（小）添付 ④誤嚥注意・ゆっくり介助 ⑤乳製品は代替 ⑥カレーはルー別皿 ⑦刻み ⑧家族持込あり",
};

/** 投入する食札特記（--long-notes のときは、LONG_NOTES で差し替える） */
function cardNoteFor(spec: DemoResidentSpec): string | null {
  return (useLongNotes ? LONG_NOTES[spec.givenName] : undefined) ?? spec.cardNote;
}

const DEMO_STAFF: ReadonlyArray<{ name: string; sort_order: number }> = [
  { name: "佐藤 花子", sort_order: 10 },
  { name: "鈴木 一郎", sort_order: 20 },
  { name: "高橋 美咲", sort_order: 30 },
];

/**
 * 20 名のデモ利用者（利用者 A 〜 利用者 T）
 *
 * 2026-11-23 朝〜継続入所・欠食なしのため、11/23〜11/30 の各日・各食で以下と一致する:
 *   主食: 普通×普通 14 / 普通×大盛り 2 / 軟飯×普通 2 / ミキサー×普通 2（計 20）
 *   副食: 普通 12 / 乱（乱キザミ）4 / きざみ 3 / ミキサー 1（計 20）
 *   汁物: 具あり（食札「普通」）18 / 具無し 2（計 20）
 *   おやつ: 全員あり 20
 */
const DEMO_RESIDENTS: readonly DemoResidentSpec[] = [
  // 2階（201〜210）
  {
    id: "11111111-1111-4111-8111-000000000001",
    familyName: "利用者",
    givenName: "A",
    familyFurigana: "りようしゃ",
    givenFurigana: "えー",
    birthDate: "1938-04-12",
    floor: 2,
    room: 201,
    cooking: "普通",
    portion: "普通",
    side: "普通",
    soup: "具あり",
    snack: true,
    allergyStatus: "none",
    allergens: [],
    allergyNote: null,
    utensils: ["はし"],
    restrictions: [],
    cardNote: null,
  },
  {
    id: "11111111-1111-4111-8111-000000000002",
    familyName: "利用者",
    givenName: "B",
    familyFurigana: "りようしゃ",
    givenFurigana: "びー",
    birthDate: "1941-09-25",
    floor: 2,
    room: 202,
    cooking: "普通",
    portion: "普通",
    side: "普通",
    soup: "具あり",
    snack: true,
    allergyStatus: "present",
    allergens: ["卵"],
    allergyNote: "十分に加熱したものは少量可",
    utensils: ["はし"],
    restrictions: [],
    cardNote: null,
  },
  {
    id: "11111111-1111-4111-8111-000000000003",
    familyName: "利用者",
    givenName: "C",
    familyFurigana: "りようしゃ",
    givenFurigana: "しー",
    birthDate: "1936-11-08",
    floor: 2,
    room: 203,
    cooking: "普通",
    portion: "普通",
    side: "普通",
    soup: "具あり",
    snack: true,
    allergyStatus: "none",
    allergens: [],
    allergyNote: null,
    utensils: ["はし"],
    restrictions: [],
    cardNote: "熱いものは少し冷まして提供",
  },
  {
    id: "11111111-1111-4111-8111-000000000004",
    familyName: "利用者",
    givenName: "D",
    familyFurigana: "りようしゃ",
    givenFurigana: "でぃー",
    birthDate: "1943-02-19",
    floor: 2,
    room: 204,
    cooking: "普通",
    portion: "大盛り",
    side: "普通",
    soup: "具あり",
    snack: true,
    allergyStatus: "none",
    allergens: [],
    allergyNote: null,
    utensils: ["はし"],
    restrictions: [],
    cardNote: null,
  },
  {
    id: "11111111-1111-4111-8111-000000000005",
    familyName: "利用者",
    givenName: "E",
    familyFurigana: "りようしゃ",
    givenFurigana: "いー",
    birthDate: "1939-07-03",
    floor: 2,
    room: 205,
    cooking: "普通",
    portion: "普通",
    side: "普通",
    soup: "具あり",
    snack: true,
    allergyStatus: "present",
    allergens: ["えび", "かに"],
    allergyNote: "甲殻類エキスも除去",
    utensils: ["はし"],
    restrictions: [],
    cardNote: null,
  },
  {
    id: "11111111-1111-4111-8111-000000000006",
    familyName: "利用者",
    givenName: "F",
    familyFurigana: "りようしゃ",
    givenFurigana: "えふ",
    birthDate: "1935-12-14",
    floor: 2,
    room: 206,
    cooking: "普通",
    portion: "普通",
    side: "乱",
    soup: "具あり",
    snack: true,
    allergyStatus: "none",
    allergens: [],
    allergyNote: null,
    utensils: ["はし", "スプーン"],
    restrictions: [],
    cardNote: null,
  },
  {
    id: "11111111-1111-4111-8111-000000000007",
    familyName: "利用者",
    givenName: "G",
    familyFurigana: "りようしゃ",
    givenFurigana: "じー",
    birthDate: "1940-05-30",
    floor: 2,
    room: 207,
    cooking: "普通",
    portion: "普通",
    side: "普通",
    soup: "具あり",
    snack: true,
    allergyStatus: "none",
    allergens: [],
    allergyNote: null,
    utensils: ["はし"],
    restrictions: ["魚禁"],
    cardNote: "魚料理は肉または卵へ代替",
  },
  {
    id: "11111111-1111-4111-8111-000000000008",
    familyName: "利用者",
    givenName: "H",
    familyFurigana: "りようしゃ",
    givenFurigana: "えいち",
    birthDate: "1937-08-21",
    floor: 2,
    room: 208,
    cooking: "普通",
    portion: "普通",
    side: "乱",
    soup: "具あり",
    snack: true,
    allergyStatus: "unconfirmed",
    allergens: [],
    allergyNote: null,
    utensils: ["スプーン"],
    restrictions: [],
    cardNote: null,
  },
  {
    id: "11111111-1111-4111-8111-000000000009",
    familyName: "利用者",
    givenName: "I",
    familyFurigana: "りようしゃ",
    givenFurigana: "あい",
    birthDate: "1934-03-11",
    floor: 2,
    room: 209,
    cooking: "軟飯",
    portion: "普通",
    side: "きざみ",
    soup: "具あり",
    snack: true,
    allergyStatus: "none",
    allergens: [],
    allergyNote: null,
    utensils: ["スプーン"],
    restrictions: [],
    cardNote: "とろみ剤（小）添付",
  },
  {
    id: "11111111-1111-4111-8111-000000000010",
    familyName: "利用者",
    givenName: "J",
    familyFurigana: "りようしゃ",
    givenFurigana: "じぇい",
    birthDate: "1932-10-02",
    floor: 2,
    room: 210,
    cooking: "ミキサー",
    portion: "普通",
    side: "ミキサー",
    soup: "具無し",
    snack: true,
    allergyStatus: "none",
    allergens: [],
    allergyNote: null,
    utensils: ["スプーン"],
    restrictions: [],
    cardNote: "誤嚥注意・ゆっくり介助",
  },

  // 3階（301〜310）
  {
    id: "11111111-1111-4111-8111-000000000011",
    familyName: "利用者",
    givenName: "K",
    familyFurigana: "りようしゃ",
    givenFurigana: "けー",
    birthDate: "1942-01-17",
    floor: 3,
    room: 301,
    cooking: "普通",
    portion: "普通",
    side: "普通",
    soup: "具あり",
    snack: true,
    allergyStatus: "none",
    allergens: [],
    allergyNote: null,
    utensils: ["はし"],
    restrictions: [],
    cardNote: null,
  },
  {
    id: "11111111-1111-4111-8111-000000000012",
    familyName: "利用者",
    givenName: "L",
    familyFurigana: "りようしゃ",
    givenFurigana: "える",
    birthDate: "1944-06-28",
    floor: 3,
    room: 302,
    cooking: "普通",
    portion: "大盛り",
    side: "普通",
    soup: "具あり",
    snack: true,
    allergyStatus: "none",
    allergens: [],
    allergyNote: null,
    utensils: ["はし"],
    restrictions: [],
    cardNote: null,
  },
  {
    id: "11111111-1111-4111-8111-000000000013",
    familyName: "利用者",
    givenName: "M",
    familyFurigana: "りようしゃ",
    givenFurigana: "えむ",
    birthDate: "1939-11-15",
    floor: 3,
    room: 303,
    cooking: "普通",
    portion: "普通",
    side: "普通",
    soup: "具あり",
    snack: true,
    allergyStatus: "present",
    allergens: ["そば"],
    allergyNote: "ゆで汁・出汁の混入も不可",
    utensils: ["はし"],
    restrictions: [],
    cardNote: null,
  },
  {
    id: "11111111-1111-4111-8111-000000000014",
    familyName: "利用者",
    givenName: "N",
    familyFurigana: "りようしゃ",
    givenFurigana: "えぬ",
    birthDate: "1938-07-09",
    floor: 3,
    room: 304,
    cooking: "普通",
    portion: "普通",
    side: "普通",
    soup: "具あり",
    snack: true,
    allergyStatus: "none",
    allergens: [],
    allergyNote: null,
    utensils: ["はし"],
    restrictions: ["肉禁"],
    cardNote: null,
  },
  {
    id: "11111111-1111-4111-8111-000000000015",
    familyName: "利用者",
    givenName: "O",
    familyFurigana: "りようしゃ",
    givenFurigana: "おー",
    birthDate: "1941-03-22",
    floor: 3,
    room: 305,
    cooking: "普通",
    portion: "普通",
    side: "普通",
    soup: "具あり",
    snack: true,
    allergyStatus: "none",
    allergens: [],
    allergyNote: null,
    utensils: ["はし", "フォーク"],
    restrictions: [],
    cardNote: null,
  },
  {
    id: "11111111-1111-4111-8111-000000000016",
    familyName: "利用者",
    givenName: "P",
    familyFurigana: "りようしゃ",
    givenFurigana: "ぴー",
    birthDate: "1936-09-05",
    floor: 3,
    room: 306,
    cooking: "普通",
    portion: "普通",
    side: "普通",
    soup: "具あり",
    snack: true,
    allergyStatus: "present",
    allergens: ["乳"],
    allergyNote: "牛乳・ヨーグルト等は別メニュー",
    utensils: ["はし"],
    restrictions: [],
    cardNote: "乳製品・シチュー類は代替",
  },
  {
    id: "11111111-1111-4111-8111-000000000017",
    familyName: "利用者",
    givenName: "Q",
    familyFurigana: "りようしゃ",
    givenFurigana: "きゅー",
    birthDate: "1937-02-27",
    floor: 3,
    room: 307,
    cooking: "普通",
    portion: "普通",
    side: "乱",
    soup: "具あり",
    snack: true,
    allergyStatus: "none",
    allergens: [],
    allergyNote: null,
    utensils: ["はし", "スプーン"],
    restrictions: [],
    cardNote: null,
  },
  {
    id: "11111111-1111-4111-8111-000000000018",
    familyName: "利用者",
    givenName: "R",
    familyFurigana: "りようしゃ",
    givenFurigana: "あーる",
    birthDate: "1935-06-18",
    floor: 3,
    room: 308,
    cooking: "普通",
    portion: "普通",
    side: "乱",
    soup: "具あり",
    snack: true,
    allergyStatus: "none",
    allergens: [],
    allergyNote: null,
    utensils: ["スプーン"],
    restrictions: [],
    cardNote: null,
  },
  {
    id: "11111111-1111-4111-8111-000000000019",
    familyName: "利用者",
    givenName: "S",
    familyFurigana: "りようしゃ",
    givenFurigana: "えす",
    birthDate: "1933-12-04",
    floor: 3,
    room: 309,
    cooking: "軟飯",
    portion: "普通",
    side: "きざみ",
    soup: "具あり",
    snack: true,
    allergyStatus: "none",
    allergens: [],
    allergyNote: null,
    utensils: ["スプーン"],
    restrictions: [],
    cardNote: "カレーはルー別皿",
  },
  {
    id: "11111111-1111-4111-8111-000000000020",
    familyName: "利用者",
    givenName: "T",
    familyFurigana: "りようしゃ",
    givenFurigana: "てぃー",
    birthDate: "1931-08-13",
    floor: 3,
    room: 310,
    cooking: "ミキサー",
    portion: "普通",
    side: "きざみ",
    soup: "具無し",
    snack: true,
    allergyStatus: "none",
    allergens: [],
    allergyNote: null,
    utensils: ["スプーン"],
    restrictions: [],
    cardNote: "汁物は具なし・とろみ付与",
  },
];

function assertDistribution() {
  const countBy = (fn: (r: DemoResidentSpec) => string): Record<string, number> => {
    const out: Record<string, number> = {};
    for (const r of DEMO_RESIDENTS) {
      const k = fn(r);
      out[k] = (out[k] ?? 0) + 1;
    }
    return out;
  };

  const staple = countBy((r) => `${r.cooking}×${r.portion}`);
  const side = countBy((r) => r.side);
  const soup = countBy((r) => r.soup);
  const snackCount = DEMO_RESIDENTS.filter((r) => r.snack).length;

  const expected: Array<[string, number, number]> = [
    ["総人数", DEMO_RESIDENTS.length, 20],
    ["主食: 普通×普通", staple["普通×普通"] ?? 0, 14],
    ["主食: 普通×大盛り", staple["普通×大盛り"] ?? 0, 2],
    ["主食: 軟飯×普通", staple["軟飯×普通"] ?? 0, 2],
    ["主食: ミキサー×普通", staple["ミキサー×普通"] ?? 0, 2],
    ["副食: 普通", side["普通"] ?? 0, 12],
    ["副食: 乱（乱キザミ）", side["乱"] ?? 0, 4],
    ["副食: きざみ", side["きざみ"] ?? 0, 3],
    ["副食: ミキサー", side["ミキサー"] ?? 0, 1],
    ["汁物: 具あり（普通）", soup["具あり"] ?? 0, 18],
    ["汁物: 具無し", soup["具無し"] ?? 0, 2],
    ["おやつ: あり", snackCount, 20],
  ];

  for (const [label, actual, want] of expected) {
    if (actual !== want) {
      throw new Error(`デモデータの件数定義が一致しません: ${label} (actual=${actual}, expected=${want})`);
    }
  }
}

/** 施設の名前が、初期値（（未設定））のままのときだけ、開発用の名前にする。いまの表示名を返す */
async function ensureSiteNames(): Promise<string> {
  const { error: updErr } = await admin
    .from("app_settings")
    .update({ name: SITE_NAME, facility_name: "開発用 施設", kitchen_name: "開発用 厨房" })
    .eq("id", true)
    .eq("name", "（未設定）");
  if (updErr) throw updErr;
  const { data, error } = await admin.from("app_settings").select("name").eq("id", true).single();
  if (error) throw error;
  return data.name;
}

interface MasterMaps {
  cooking: Map<string, string>;
  portion: Map<string, string>;
  side: Map<string, string>;
  soup: Map<string, string>;
  utensil: Map<string, string>;
  restriction: Map<string, string>;
  allergen: Map<string, string>;
}

async function ensureMasters(): Promise<MasterMaps> {
  // 初期マスタ（supabase/migrations/ の初期データ）に不足や無効化があっても確実に揃える
  const cookingDefs: Array<{
    name: CookingName;
    is_rice: boolean;
    card_label: string;
    color: string;
    sort_order: number;
  }> = [
    { name: "普通", is_rice: true, card_label: "普通", color: "#FFFFFF", sort_order: 10 },
    { name: "軟飯", is_rice: true, card_label: "軟飯", color: "#BFDBFE", sort_order: 20 },
    { name: "ミキサー", is_rice: true, card_label: "ミキサー", color: "#FBCFE8", sort_order: 40 },
  ];
  const { error: ctUpsertErr } = await admin
    .from("cooking_types")
    .upsert(
      cookingDefs.map((d) => ({ ...d, is_active: true })),
      { onConflict: "name" },
    );
  if (ctUpsertErr) throw ctUpsertErr;

  const portionDefs: Array<{ name: PortionName; card_label: string; sort_order: number }> = [
    { name: "普通", card_label: "", sort_order: 20 },
    { name: "大盛り", card_label: "大", sort_order: 30 },
  ];
  const { error: psUpsertErr } = await admin
    .from("portion_sizes")
    .upsert(
      portionDefs.map((d) => ({ ...d, is_active: true })),
      { onConflict: "name" },
    );
  if (psUpsertErr) throw psUpsertErr;

  const sideDefs: Array<{ name: SideName; card_label: string; color: string; sort_order: number }> = [
    { name: "普通", card_label: "普通", color: "#FFFFFF", sort_order: 10 },
    { name: "乱", card_label: "乱", color: "#E5E7EB", sort_order: 20 },
    { name: "きざみ", card_label: "きざみ", color: "#BBF7D0", sort_order: 30 },
    { name: "ミキサー", card_label: "ミキサー", color: "#FBCFE8", sort_order: 40 },
  ];
  const { error: sfUpsertErr } = await admin
    .from("side_forms")
    .upsert(
      sideDefs.map((d) => ({ ...d, is_active: true })),
      { onConflict: "name" },
    );
  if (sfUpsertErr) throw sfUpsertErr;

  const soupDefs: Array<{ name: SoupName; card_label: string; color: string; sort_order: number }> = [
    { name: "具あり", card_label: "普通", color: "#FFFFFF", sort_order: 10 },
    { name: "具無し", card_label: "具無し", color: "#FED7AA", sort_order: 30 },
  ];
  const { error: spUpsertErr } = await admin
    .from("soup_forms")
    .upsert(
      soupDefs.map((d) => ({ ...d, is_active: true })),
      { onConflict: "name" },
    );
  if (spUpsertErr) throw spUpsertErr;

  const [ctRes, psRes, sfRes, spRes, utRes, rsRes, alRes] = await Promise.all([
    admin.from("cooking_types").select("id, name"),
    admin.from("portion_sizes").select("id, name"),
    admin.from("side_forms").select("id, name"),
    admin.from("soup_forms").select("id, name"),
    admin.from("utensils").select("id, name"),
    admin.from("restrictions").select("id, name"),
    admin.from("allergens").select("id, name"),
  ]);

  for (const res of [ctRes, psRes, sfRes, spRes, utRes, rsRes, alRes]) {
    if (res.error) throw res.error;
  }

  const toMap = (rows: Array<{ id: string; name: string }> | null) =>
    new Map((rows ?? []).map((row) => [row.name, row.id]));

  const maps: MasterMaps = {
    cooking: toMap(ctRes.data),
    portion: toMap(psRes.data),
    side: toMap(sfRes.data),
    soup: toMap(spRes.data),
    utensil: toMap(utRes.data),
    restriction: toMap(rsRes.data),
    allergen: toMap(alRes.data),
  };

  // 使用する炊き方 × 量の提供量（g）が未設定なら初期値（普通 160g / 大盛り 180g）を補完する
  const requiredPairs: Array<{ cooking: CookingName; portion: PortionName; grams: number }> = [
    { cooking: "普通", portion: "普通", grams: 160 },
    { cooking: "普通", portion: "大盛り", grams: 180 },
    { cooking: "軟飯", portion: "普通", grams: 160 },
    { cooking: "ミキサー", portion: "普通", grams: 160 },
  ];

  const { data: existingPortions, error: existingPortionsErr } = await admin
    .from("staple_portions")
    .select("cooking_type_id, portion_size_id");
  if (existingPortionsErr) throw existingPortionsErr;

  const existingKeys = new Set(
    (existingPortions ?? []).map((p) => `${p.cooking_type_id}:${p.portion_size_id}`),
  );

  const missingPortions = requiredPairs
    .map((p) => {
      const cooking_type_id = mustGet(maps.cooking, p.cooking, "cooking_types");
      const portion_size_id = mustGet(maps.portion, p.portion, "portion_sizes");
      return { cooking_type_id, portion_size_id, grams: p.grams };
    })
    .filter((p) => !existingKeys.has(`${p.cooking_type_id}:${p.portion_size_id}`));

  if (missingPortions.length > 0) {
    const { error: insertPortionsErr } = await admin.from("staple_portions").insert(missingPortions);
    if (insertPortionsErr) throw insertPortionsErr;
  }

  return maps;
}

function mustGet(map: Map<string, string>, key: string, table: string): string {
  const id = map.get(key);
  if (!id) throw new Error(`マスタが見つかりません: ${table}.${key}`);
  return id;
}

async function ensureStaff(): Promise<string> {
  const { error: upsertErr } = await admin.from("staff").upsert(
    DEMO_STAFF.map((s) => ({ name: s.name, sort_order: s.sort_order, is_active: true })),
    { onConflict: "name" },
  );
  if (upsertErr) throw upsertErr;

  const { data, error } = await admin
    .from("staff")
    .select("id, name")
    .eq("name", DEMO_STAFF[0].name)
    .single();
  if (error) throw error;
  return data.id;
}

async function main() {
  assertDistribution();

  const demoIds = DEMO_RESIDENTS.map((r) => r.id);
  const siteName = await ensureSiteNames();
  console.log(`対象の施設: ${siteName}`);

  const masters = await ensureMasters();
  const defaultStaffId = await ensureStaff();

  if (reset) {
    // （ローカル DB 専用ガード済み・固定デモ UUID のみが対象）。
    // leftover_uses.resident_id は ON DELETE CASCADE でないため先に外す。
    const { error: delUsesErr } = await admin
      .from("leftover_uses")
      .delete()
      .in("resident_id", demoIds);
    if (delUsesErr) throw delUsesErr;

    const { data: deletedResidents, error: delResErr } = await admin
      .from("residents")
      .delete()
      .in("id", demoIds)
      .select("id");
    if (delResErr) throw delResErr;
    console.log(`既存のデモ利用者 ${deletedResidents?.length ?? 0} 名を削除しました。`);
  }

  // 既にあるデモ ID を確認する
  const { data: existingRows, error: existingErr } = await admin
    .from("residents")
    .select("id")
    .in("id", demoIds);
  if (existingErr) throw existingErr;

  if (reset && (existingRows?.length ?? 0) > 0) {
    throw new Error(
      `--reset 後もデモ利用者が ${existingRows?.length} 名残っています（ID: ${existingRows?.map((r) => r.id).join(", ")}）。`,
    );
  }

  const existingIds = new Set((existingRows ?? []).map((r) => r.id));
  const toInsert = DEMO_RESIDENTS.filter((r) => !existingIds.has(r.id));

  for (const spec of toInsert) {
    const { error: resErr } = await admin.from("residents").insert({
      id: spec.id,
      family_name: spec.familyName,
      given_name: spec.givenName,
      family_furigana: spec.familyFurigana,
      given_furigana: spec.givenFurigana,
      birth_date: spec.birthDate,
      floor: spec.floor,
      room: spec.room,
      allergy_status: spec.allergyStatus,
      allergy_note: spec.allergyStatus === "present" ? spec.allergyNote : null,
    });
    if (resErr) throw resErr;

    const allergenIds = spec.allergens.map((name) => mustGet(masters.allergen, name, "allergens"));
    if (allergenIds.length > 0) {
      const { error: raErr } = await admin.from("resident_allergens").insert(
        allergenIds.map((allergen_id) => ({
          resident_id: spec.id,
          allergen_id,
        })),
      );
      if (raErr) throw raErr;
    }

    const { error: histErr } = await admin.from("resident_allergy_history").insert({
      resident_id: spec.id,
      requested_by_staff_id: defaultStaffId,
      before: null,
      after: {
        status: spec.allergyStatus,
        allergen_ids: [...allergenIds].sort(),
        note: spec.allergyStatus === "present" ? spec.allergyNote : null,
      },
      direction: "initial",
    });
    if (histErr) throw histErr;

    const { error: periodErr } = await admin.from("residency_periods").insert({
      resident_id: spec.id,
      start_date: START_DATE,
      start_meal: START_MEAL,
      start_time: DEFAULT_SERVE_TIMES[START_MEAL], // 食事は、時刻から決まる。デモは、その食事の提供時刻にそろえる
      end_date: null,
      end_meal: null,
    });
    if (periodErr) throw periodErr;

    const { data: profileRow, error: dpErr } = await admin
      .from("diet_profiles")
      .insert({
        resident_id: spec.id,
        valid_from: START_DATE,
        valid_from_meal: START_MEAL,
        staple_cooking_type_id: mustGet(masters.cooking, spec.cooking, "cooking_types"),
        staple_portion_size_id: mustGet(masters.portion, spec.portion, "portion_sizes"),
        side_form_id: mustGet(masters.side, spec.side, "side_forms"),
        soup_form_id: mustGet(masters.soup, spec.soup, "soup_forms"),
        card_note: cardNoteFor(spec),
      })
      .select("id")
      .single();
    if (dpErr) throw dpErr;

    // おやつは、基本食箋とは別のデータ（入所日から、ずっと）
    const { error: snackErr } = await admin.from("snack_settings").insert({
      resident_id: spec.id,
      valid_from: START_DATE,
      weekday_mask: spec.snack ? 127 : 0, // 毎日あり／なし
    });
    if (snackErr) throw snackErr;

    const utensilIds = spec.utensils.map((name) => mustGet(masters.utensil, name, "utensils"));
    if (utensilIds.length > 0) {
      const { error: dpuErr } = await admin.from("diet_profile_utensils").insert(
        utensilIds.map((utensil_id) => ({
          diet_profile_id: profileRow.id,
          utensil_id,
        })),
      );
      if (dpuErr) throw dpuErr;
    }

    const restrictionIds = spec.restrictions.map((name) => mustGet(masters.restriction, name, "restrictions"));
    if (restrictionIds.length > 0) {
      const { error: dprErr } = await admin.from("diet_profile_restrictions").insert(
        restrictionIds.map((restriction_id) => ({
          diet_profile_id: profileRow.id,
          restriction_id,
        })),
      );
      if (dprErr) throw dprErr;
    }
  }

  // デモ以外の既存利用者がいないか参考表示する
  const { count: totalResidents, error: countErr } = await admin
    .from("residents")
    .select("id", { count: "exact", head: true })
    .eq("is_tasting", false); // 検食の行は、利用者として数えない
  if (countErr) throw countErr;

  if (toInsert.length === 0) {
    console.log(
      `既に 20 名のデモ利用者が登録済みです（変更なし。作り直すときは npm run seed:demo -- --reset）。`,
    );
  } else {
    console.log(
      `デモ利用者 ${toInsert.length} 名を登録しました（入所・適用開始: ${START_DATE} 朝 / 職員 ${DEMO_STAFF.length} 名）。`,
    );
  }

  if ((totalResidents ?? 0) > DEMO_RESIDENTS.length) {
    console.log(
      `注意: ワークスペース内にはデモ以外の利用者も ${(totalResidents ?? 0) - DEMO_RESIDENTS.length} 名います（合計 ${totalResidents} 名）。`,
    );
  }

  // 件数サマリー表を表示
  const summaryRows = [
    { 区分: "主食", 形態: "普通 × 普通", 人数: DEMO_RESIDENTS.filter((r) => r.cooking === "普通" && r.portion === "普通").length },
    { 区分: "主食", 形態: "普通 × 大盛り", 人数: DEMO_RESIDENTS.filter((r) => r.cooking === "普通" && r.portion === "大盛り").length },
    { 区分: "主食", 形態: "軟飯 × 普通", 人数: DEMO_RESIDENTS.filter((r) => r.cooking === "軟飯" && r.portion === "普通").length },
    { 区分: "主食", 形態: "ミキサー × 普通", 人数: DEMO_RESIDENTS.filter((r) => r.cooking === "ミキサー" && r.portion === "普通").length },
    { 区分: "副食", 形態: "普通", 人数: DEMO_RESIDENTS.filter((r) => r.side === "普通").length },
    { 区分: "副食", 形態: "乱（乱キザミ）", 人数: DEMO_RESIDENTS.filter((r) => r.side === "乱").length },
    { 区分: "副食", 形態: "きざみ", 人数: DEMO_RESIDENTS.filter((r) => r.side === "きざみ").length },
    { 区分: "副食", 形態: "ミキサー", 人数: DEMO_RESIDENTS.filter((r) => r.side === "ミキサー").length },
    { 区分: "汁物", 形態: "具あり（食札「普通」）", 人数: DEMO_RESIDENTS.filter((r) => r.soup === "具あり").length },
    { 区分: "汁物", 形態: "具無し", 人数: DEMO_RESIDENTS.filter((r) => r.soup === "具無し").length },
    { 区分: "おやつ", 形態: "あり", 人数: DEMO_RESIDENTS.filter((r) => r.snack).length },
    { 区分: "アレルギー", 形態: "あり（卵 / えび・かに / そば / 乳）", 人数: DEMO_RESIDENTS.filter((r) => r.allergyStatus === "present").length },
    { 区分: "アレルギー", 形態: "未確認", 人数: DEMO_RESIDENTS.filter((r) => r.allergyStatus === "unconfirmed").length },
    { 区分: "アレルギー", 形態: "なし", 人数: DEMO_RESIDENTS.filter((r) => r.allergyStatus === "none").length },
  ];

  console.log(`\nデモデータ構成（${siteName} / ${START_DATE}〜2026-11-30 毎日共通）`);
  console.table(summaryRows);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
