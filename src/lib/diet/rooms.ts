/**
 * 階・部屋番号（どちらも数値。未設定は null）の、並び順と表示。
 * 値の範囲は DB の制約と同じ（階: 1〜99、部屋: 1〜99999）。マイナス値は持たない。
 */
export const FLOOR_MIN = 1;
export const FLOOR_MAX = 99;
export const ROOM_MIN = 1;
export const ROOM_MAX = 99999;

/** 数値を小さい順に比べる。未設定（null / undefined）は、最後に並べる。 */
function compareNullableNumbers(a: number | null | undefined, b: number | null | undefined): number {
  const hasA = a !== null && a !== undefined;
  const hasB = b !== null && b !== undefined;
  if (!hasA && !hasB) return 0;
  if (!hasA) return 1;
  if (!hasB) return -1;
  return a - b;
}

/** 部屋の並び順（食札は、部屋順に並べる）。部屋が未設定の人は、最後に並べる。 */
export function compareRooms(a: number | null | undefined, b: number | null | undefined): number {
  return compareNullableNumbers(a, b);
}

/** 階の並び順（小さい階が先）。階が未設定の人は、最後に並べる。 */
export function compareFloors(a: number | null | undefined, b: number | null | undefined): number {
  return compareNullableNumbers(a, b);
}

/** 階の表示（「2階」）。未設定は、空文字。 */
export function formatFloor(floor: number | null | undefined): string {
  return floor === null || floor === undefined ? "" : `${floor}階`;
}

/** 部屋の表示（「201」）。未設定は、空文字。 */
export function formatRoom(room: number | null | undefined): string {
  return room === null || room === undefined ? "" : String(room);
}

/**
 * フォームの入力（文字列）を、階・部屋の数値にする。
 * 空欄は null（未設定）。整数でない値・範囲外（マイナス・0 を含む）は、undefined（不正）。
 */
function parseBounded(value: string, min: number, max: number): number | null | undefined {
  const text = value.trim();
  if (text === "") return null;
  // 全角数字などを受けない（符号・小数点・指数表記もはじく）
  if (!/^[0-9]+$/.test(text)) return undefined;
  const n = Number(text);
  return n >= min && n <= max ? n : undefined;
}

export function parseFloorInput(value: string): number | null | undefined {
  return parseBounded(value, FLOOR_MIN, FLOOR_MAX);
}

export function parseRoomInput(value: string): number | null | undefined {
  return parseBounded(value, ROOM_MIN, ROOM_MAX);
}
