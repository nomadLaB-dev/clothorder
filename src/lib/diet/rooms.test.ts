import { describe, expect, it } from "vitest";
import {
  compareFloors,
  compareRooms,
  formatFloor,
  formatRoom,
  parseFloorInput,
  parseRoomInput,
} from "./rooms";

const sort = (rooms: Array<number | null>) => [...rooms].sort(compareRooms);

describe("compareRooms", () => {
  it("数の大きさで比べる", () => {
    expect(sort([10, 2, 1])).toEqual([1, 2, 10]);
    expect(sort([201, 101, 110])).toEqual([101, 110, 201]);
  });

  it("未設定の部屋は、最後に並べる", () => {
    expect(sort([null, 101, null, 102])).toEqual([101, 102, null, null]);
  });

  it("同じ部屋は、0 を返す", () => {
    expect(compareRooms(101, 101)).toBe(0);
    expect(compareRooms(null, undefined)).toBe(0);
  });
});

describe("compareFloors", () => {
  it("小さい階が先。未設定は最後", () => {
    expect([3, null, 1, 2].sort(compareFloors)).toEqual([1, 2, 3, null]);
  });
});

describe("formatFloor / formatRoom", () => {
  it("階は「N階」、部屋は数字だけ。未設定は空", () => {
    expect(formatFloor(2)).toBe("2階");
    expect(formatFloor(null)).toBe("");
    expect(formatRoom(201)).toBe("201");
    expect(formatRoom(null)).toBe("");
  });
});

describe("parseFloorInput", () => {
  it("1〜99 の整数を受ける。空欄は未設定（null）", () => {
    expect(parseFloorInput("1")).toBe(1);
    expect(parseFloorInput(" 12 ")).toBe(12);
    expect(parseFloorInput("99")).toBe(99);
    expect(parseFloorInput("")).toBeNull();
    expect(parseFloorInput("   ")).toBeNull();
  });

  it("マイナス値・0・範囲外・整数でない値は、不正（undefined）", () => {
    expect(parseFloorInput("-1")).toBeUndefined();
    expect(parseFloorInput("0")).toBeUndefined();
    expect(parseFloorInput("100")).toBeUndefined();
    expect(parseFloorInput("1.5")).toBeUndefined();
    expect(parseFloorInput("2階")).toBeUndefined();
    expect(parseFloorInput("1e1")).toBeUndefined();
    expect(parseFloorInput("２")).toBeUndefined();
  });
});

describe("parseRoomInput", () => {
  it("1〜99999 の整数を受ける。空欄は未設定（null）", () => {
    expect(parseRoomInput("201")).toBe(201);
    expect(parseRoomInput("99999")).toBe(99999);
    expect(parseRoomInput("")).toBeNull();
  });

  it("マイナス値・0・範囲外・文字を含む値は、不正（undefined）", () => {
    expect(parseRoomInput("-5")).toBeUndefined();
    expect(parseRoomInput("0")).toBeUndefined();
    expect(parseRoomInput("100000")).toBeUndefined();
    expect(parseRoomInput("A12")).toBeUndefined();
    expect(parseRoomInput("2-10")).toBeUndefined();
  });
});
