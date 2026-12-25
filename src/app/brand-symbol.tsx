import Image from "next/image";

/**
 * ClothOrder のブランドシンボル。
 * 本アプリは OS の設定に関わらず常にライトモードのため、透過黒の symbol.svg をそのまま表示する。
 */
export function BrandSymbol({ size = 26 }: { size?: number }) {
  return (
    <span
      className="brand-symbol"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <Image
        src="/symbols/svgs/symbol.svg"
        alt=""
        width={size}
        height={size}
        unoptimized
        className="brand-symbol-img"
      />
    </span>
  );
}
