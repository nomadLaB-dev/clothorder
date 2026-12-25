import { Document, Page, renderToBuffer, Text, View } from "@react-pdf/renderer";
import { layoutCard, type CardLayoutResult } from "@/lib/cards/card-layout";
import type { CardContent } from "@/lib/cards/content";
import { paginate, sheetMargins, type CardLayout, type CardTemplate } from "@/lib/cards/templates";
import { PDF_COLORS } from "@/lib/pdf/theme";
import { PDF_FONT_FAMILY, registerPdfFonts } from "@/lib/pdf/fonts";

/**
 * 食札の PDF の描画。札 1 枚の中の配置と、文字の大きさは、すべて card-layout.ts が決めている
 * （印刷前の警告と、同じ計算）。ここは、その値のとおりに、置くだけにする。
 * 札は、用紙の上に、mm で、位置を決めて置く（ブラウザの拡大縮小・余白の設定に、左右されない）。
 */

const MM = 72 / 25.4;

/** react-pdf の style に、型にない maxLines / textOverflow を渡す（props では効かない） */
const clamp = (lines: number) => ({ maxLines: Math.max(1, lines), textOverflow: "ellipsis" }) as never;

/**
 * 注意: 文字を入れる領域（氏名・特記・食具）は、height ではなく minHeight にする。
 * 行の高さと領域の高さが、丸め誤差でわずかに食い違うだけで、react-pdf は「1 行も入らない」と見なして、
 * 文字を出力しない（エラーにもならない）。実際に、氏名が出力されなくなった。
 */
function CardFace({ r }: { r: CardLayoutResult }) {
  const { name, note, utensils } = r;
  const innerLabelWidth = r.cellWidth - 2 * (r.cellPad + r.cellBorder);
  return (
    <View style={{ padding: r.pad, width: "100%", height: "100%" }}>
      <View style={{ minHeight: name.boxHeight }}>
        <Text style={[{ fontSize: name.fit.fontSize, fontWeight: 700, lineHeight: 1.2, width: r.width }, clamp(1)]}>{name.fit.text}</Text>
      </View>

      <View style={{ flexDirection: "row", height: r.cellsHeight, marginTop: r.gap, gap: r.cellGap }}>
        {r.cells.map((c) => (
          <View
            key={c.title}
            style={{
              width: r.cellWidth,
              height: r.cellsHeight,
              backgroundColor: c.color,
              borderWidth: r.cellBorder,
              borderColor: "#000000",
              borderStyle: "solid",
              borderRadius: 1 * MM,
              padding: r.cellPad,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ fontSize: r.titleFont, height: r.titleBoxHeight, textAlign: "center" }}>{c.title}</Text>
            <Text
              style={[
                { fontSize: c.label.fontSize, fontWeight: 700, lineHeight: 1.15, textAlign: "center", width: innerLabelWidth },
                clamp(c.label.lines.length),
              ]}
            >
              {c.label.text}
            </Text>
          </View>
        ))}
      </View>

      {note ? (
        <View style={{ marginTop: r.gap, minHeight: note.boxHeight }}>
          <Text
            style={[
              { fontSize: note.fit.fontSize, fontWeight: 700, lineHeight: 1.25, color: PDF_COLORS.cardNote, width: r.width },
              clamp(note.fit.lines.length),
            ]}
          >
            {note.fit.text}
          </Text>
        </View>
      ) : null}

      {utensils ? (
        <View style={{ marginTop: r.gap, minHeight: utensils.boxHeight }}>
          <Text
            style={[{ fontSize: utensils.fit.fontSize, fontWeight: 700, lineHeight: 1.25, width: r.width }, clamp(utensils.fit.lines.length)]}
          >
            {utensils.fit.text}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

export function CardsPdfDocument({
  cards,
  layout,
  template,
  title,
}: {
  cards: CardContent[];
  layout: CardLayout;
  template: CardTemplate;
  title: string;
}) {
  const pages = paginate(cards, template);
  const margin = sheetMargins(template);
  return (
    <Document title={title} author="ClothOrder" creator="ClothOrder" subject="食札" language="ja">
      {pages.map((page, pageIndex) => (
        <Page key={pageIndex} size="A4" orientation="portrait" style={{ fontFamily: PDF_FONT_FAMILY, color: "#000000", padding: 0 }}>
          {page.map((content, i) => {
            const col = i % template.cols;
            const row = Math.floor(i / template.cols);
            return (
              <View
                key={i}
                wrap={false}
                style={{
                  position: "absolute",
                  left: `${margin.x + col * template.cardWidth}mm`,
                  top: `${margin.y + row * template.cardHeight}mm`,
                  width: `${template.cardWidth}mm`,
                  height: `${template.cardHeight}mm`,
                }}
              >
                <CardFace r={layoutCard(content, layout, template)} />
                {/* 切り取りの目安の点線。内側の配置に影響しないよう、重ねて描く */}
                <View
                  style={{
                    position: "absolute",
                    left: 0,
                    top: 0,
                    right: 0,
                    bottom: 0,
                    borderWidth: 0.3 * MM,
                    borderStyle: "dashed",
                    borderColor: "#999999",
                  }}
                />
              </View>
            );
          })}
        </Page>
      ))}
    </Document>
  );
}

/** PDF のバイト列を作る */
export async function renderCardsPdf(input: {
  cards: CardContent[];
  layout: CardLayout;
  template: CardTemplate;
  title: string;
}): Promise<Uint8Array> {
  registerPdfFonts();
  return renderToBuffer(<CardsPdfDocument {...input} />);
}
