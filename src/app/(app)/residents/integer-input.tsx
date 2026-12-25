"use client";

import type { InputHTMLAttributes } from "react";

/** 整数の入力で、受けないキー（符号・小数点・指数表記）。マイナス値を入力させない。 */
const BLOCKED_KEYS = new Set(["-", "+", ".", ",", "e", "E"]);

/**
 * 整数だけを入力する数値欄（階・部屋番号用）。
 * `min` / `max` はブラウザの検証に使う。サーバー側でも、同じ範囲を必ず検証する（`lib/diet/rooms.ts`）。
 */
export function IntegerInput({
  onKeyDown,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "inputMode" | "step">) {
  return (
    <input
      {...props}
      type="number"
      inputMode="numeric"
      step={1}
      onKeyDown={(e) => {
        if (BLOCKED_KEYS.has(e.key)) e.preventDefault();
        onKeyDown?.(e);
      }}
    />
  );
}
