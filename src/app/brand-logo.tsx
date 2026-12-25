import Image from "next/image";

const LOGO_WIDTH = 2048;
const LOGO_HEIGHT = 338;

/**
 * ClothOrder のブランドロゴ（シンボル + ワードマーク一体型）。
 * 本アプリは OS の設定に関わらず常にライトモードのため、透過黒の logo.png をそのまま表示する。
 */
export function BrandLogo({
  height = 28,
  label = "ClothOrder",
}: {
  height?: number;
  label?: string;
}) {
  const width = Math.round((height * LOGO_WIDTH) / LOGO_HEIGHT);

  return (
    <span className="brand-logo" aria-hidden={label ? undefined : true}>
      <Image
        src="/logos/logo.png"
        alt=""
        width={width}
        height={height}
        fetchPriority="high"
        unoptimized
        className="brand-logo-img"
      />
      {label ? <span className="sr-only">{label}</span> : null}
    </span>
  );
}
