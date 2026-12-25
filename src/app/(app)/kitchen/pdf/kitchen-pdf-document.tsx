import { Document, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer";
import { Fragment, type ReactNode } from "react";
import { residentLabel } from "@/lib/meals/kitchen-notices";
import { registerPdfFonts, PDF_FONT_FAMILY } from "@/lib/pdf/fonts";
import { PDF_COLORS, PDF_TONES } from "@/lib/pdf/theme";
import type {
  CellBlock,
  KitchenPdfModel,
  MealCardModel,
  RosterCell,
  RosterColumn,
  RosterGroup,
  RosterModel,
  RosterRowModel,
  SnackCardModel,
  SummaryModel,
  TextRun,
} from "./kitchen-pdf-model";

/**
 * 調理指示 PDF の描画。何を・どの順で出すかは、すべて kitchen-pdf-model.ts が決めている。
 * ここは、モデルを react-pdf の部品に置き換えるだけ（折り返しは、wrap.ts の設定で、列の幅に収まる）。
 */

const s = StyleSheet.create({
  page: {
    fontFamily: PDF_FONT_FAMILY,
    fontSize: 9,
    color: PDF_COLORS.text,
    paddingHorizontal: "10mm",
    paddingTop: "9mm",
    paddingBottom: "15mm",
  },
  // ----- ページの上部・下部（全ページに出す） -----
  header: { marginBottom: 6 },
  headerTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    borderBottomWidth: 1,
    borderBottomColor: PDF_COLORS.borderStrong,
    paddingBottom: 3,
  },
  title: { fontSize: 13, fontWeight: 700 },
  viewLabel: { fontSize: 8.5, color: PDF_COLORS.muted },
  footer: {
    position: "absolute",
    bottom: "6mm",
    left: 0,
    right: 0,
    textAlign: "center",
    fontSize: 8,
    color: PDF_COLORS.muted,
  },
  // ----- 注意 -----
  notice: { borderWidth: 0.75, borderRadius: 4, paddingVertical: 4, paddingHorizontal: 7, marginBottom: 5, fontSize: 8.5 },
  // ----- サマリーのカード -----
  cards: { flexDirection: "row", gap: 8, marginTop: 4 },
  card: {
    borderWidth: 0.75,
    borderColor: PDF_COLORS.border,
    borderRadius: 6,
    padding: 8,
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 0,
  },
  // 単独で置くカード（おやつ）。横並びの card と違い、縦には伸ばさない
  cardSolo: { flexGrow: 0, flexShrink: 0, flexBasis: "auto" },
  cardWide: { marginTop: 8 },
  cardHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    borderBottomWidth: 0.75,
    borderBottomColor: PDF_COLORS.border,
    paddingBottom: 6,
    marginBottom: 6,
  },
  cardTitle: { fontSize: 12.5, fontWeight: 700 },
  cardSub: { fontSize: 8, color: PDF_COLORS.muted, marginTop: 2 },
  bigRow: { flexDirection: "row", alignItems: "flex-end", justifyContent: "flex-end" },
  big: { fontSize: 24, fontWeight: 700, color: PDF_COLORS.primary, lineHeight: 1 },
  unit: { fontSize: 8, fontWeight: 700, color: PDF_COLORS.muted, marginLeft: 3, marginBottom: 2 },
  sections: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" },
  sectionHalf: { width: "48.5%", marginBottom: 6 },
  sectionFull: { width: "100%", marginBottom: 6 },
  sectionHead: { fontSize: 7.5, fontWeight: 700, color: PDF_COLORS.muted, marginBottom: 2 },
  line: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 2.5,
    borderBottomWidth: 0.5,
    borderBottomColor: PDF_COLORS.border,
    borderBottomStyle: "dashed",
  },
  lineLast: { borderBottomWidth: 0 },
  lineLabel: { flexShrink: 1, fontSize: 8.5, paddingRight: 4 },
  lineCount: { fontSize: 8.5, textAlign: "right" },
  riceBox: {
    backgroundColor: PDF_COLORS.surfaceSubtle,
    borderWidth: 0.75,
    borderColor: PDF_COLORS.border,
    borderRadius: 4,
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  summaryFoot: { flexDirection: "row", justifyContent: "space-between", marginTop: 8, fontSize: 8.5, color: PDF_COLORS.muted },
  // ----- 配膳一覧の表 -----
  rosterHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", marginTop: 4, marginBottom: 4 },
  rosterTitle: { fontSize: 10.5, fontWeight: 700 },
  rosterMeta: { fontSize: 8, color: PDF_COLORS.muted },
  tableHead: {
    flexDirection: "row",
    backgroundColor: PDF_COLORS.surfaceSubtle,
    borderBottomWidth: 0.75,
    borderBottomColor: PDF_COLORS.borderStrong,
    borderTopWidth: 0.75,
    borderTopColor: PDF_COLORS.border,
  },
  th: { fontSize: 7.5, fontWeight: 700, color: PDF_COLORS.muted, paddingVertical: 3, paddingHorizontal: 3 },
  floorRow: {
    flexDirection: "row",
    alignItems: "baseline",
    backgroundColor: PDF_COLORS.surfaceSubtle,
    borderTopWidth: 1.5,
    borderTopColor: PDF_COLORS.borderStrong,
    borderBottomWidth: 0.75,
    borderBottomColor: PDF_COLORS.borderStrong,
    paddingVertical: 3,
    paddingHorizontal: 3,
  },
  floorLabel: { fontSize: 9.5, fontWeight: 700 },
  floorCount: { fontSize: 8, fontWeight: 700, color: PDF_COLORS.muted, marginLeft: 4 },
  tr: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: PDF_COLORS.border },
  td: { paddingVertical: 3, paddingHorizontal: 3, minWidth: 0 },
  tdDiff: { borderLeftWidth: 2, borderLeftColor: PDF_COLORS.primary },
  block: { marginTop: 1.5 },
  empty: { fontSize: 9, color: PDF_COLORS.muted, marginTop: 8 },
});

// ---------- 部品 ----------

function textColor(tone: TextRun["tone"]): string {
  if (tone === "danger") return PDF_TONES.danger.fg;
  if (tone === "muted") return PDF_COLORS.muted;
  return PDF_COLORS.text;
}

function Runs({ runs, size }: { runs: TextRun[]; size: number }) {
  return (
    <Text style={{ fontSize: size }}>
      {runs.map((r, i) => (
        <Text key={i} style={{ fontWeight: r.bold ? 700 : 400, color: textColor(r.tone) }}>
          {r.text}
        </Text>
      ))}
    </Text>
  );
}

function Block({ block, size, first }: { block: CellBlock; size: number; first: boolean }) {
  const style = first ? undefined : s.block;
  if (block.type === "text") {
    return (
      <View style={style}>
        <Runs runs={block.runs} size={block.small ? size - 1.2 : size} />
      </View>
    );
  }
  if (block.type === "swatch") {
    return (
      <View style={style}>
        <View
          style={{
            alignSelf: "flex-start",
            backgroundColor: block.color,
            borderWidth: 0.5,
            borderColor: "#b9bec6",
            borderRadius: 3,
            paddingHorizontal: 4,
            paddingVertical: 1,
          }}
        >
          <Text style={{ fontSize: size, fontWeight: 700, color: PDF_COLORS.text }}>{block.text}</Text>
        </View>
      </View>
    );
  }
  return (
    <View style={[{ flexDirection: "row", flexWrap: "wrap", gap: 2 }, style ?? {}]}>
      {block.items.map((item, i) => {
        const tone = PDF_TONES[item.tone];
        return (
          <View
            key={i}
            style={{
              backgroundColor: tone.bg,
              borderWidth: 0.5,
              borderColor: tone.border,
              borderRadius: 8,
              paddingHorizontal: 4,
              paddingVertical: 0.8,
              maxWidth: "100%",
            }}
          >
            <Text style={{ fontSize: size - 1.3, fontWeight: 700, color: tone.fg }}>{item.text}</Text>
          </View>
        );
      })}
    </View>
  );
}

function Cell({ cell, width, size }: { cell: RosterCell; width: number; size: number }) {
  return (
    <View style={[s.td, { width: `${width}%`, flexShrink: 0 }, cell.diff ? s.tdDiff : {}]}>
      {cell.blocks.map((b, i) => (
        <Block key={i} block={b} size={size} first={i === 0} />
      ))}
    </View>
  );
}

/** 各セルの幅（span ぶんの列の幅を足す）。割合は、%（小数 3 位まで）で返す */
function cellWidths(columns: RosterColumn[], cells: RosterCell[]): number[] {
  let col = 0;
  return cells.map((cell) => {
    const w = columns.slice(col, col + cell.span).reduce((sum, c) => sum + c.width, 0);
    col += cell.span;
    return Math.round(w * 100000) / 1000;
  });
}

function RosterRow({ row, columns, size }: { row: RosterRowModel; columns: RosterColumn[]; size: number }) {
  const widths = cellWidths(columns, row.cells);
  const bg = row.tone === "danger" ? PDF_COLORS.rowDanger : row.tone === "warn" ? PDF_COLORS.rowWarn : undefined;
  return (
    // 行は、ページをまたがせない。ただし、1 ページに収まらないほど長い行だけは、文字を失わないため、またいでよい
    <View style={[s.tr, bg ? { backgroundColor: bg } : {}]} wrap={row.splittable}>
      {row.cells.map((cell, i) => (
        <Cell key={i} cell={cell} width={widths[i]} size={size} />
      ))}
    </View>
  );
}

function FloorHeading({ heading }: { heading: NonNullable<RosterGroup["heading"]> }) {
  // 階の見出しだけが、ページの末尾に取り残されないようにする（次の行が入る余白がなければ、次のページへ送る）
  return (
    <View style={s.floorRow} wrap={false} minPresenceAhead={40}>
      <Text style={s.floorLabel}>{heading.label}</Text>
      <Text style={s.floorCount}>{heading.countLabel}</Text>
    </View>
  );
}

function PageHeader({ model, children }: { model: KitchenPdfModel; children?: ReactNode }) {
  return (
    <View fixed style={s.header}>
      <View style={s.headerTop}>
        <Text style={s.title}>{model.title}</Text>
        <Text style={s.viewLabel}>{model.viewLabel}</Text>
      </View>
      {children}
    </View>
  );
}

function PageFooter() {
  return (
    <Text
      fixed
      style={s.footer}
      render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages} ページ`}
    />
  );
}

// ---------- サマリー ----------

function Lines({ children, empty }: { children: ReactNode[]; empty?: boolean }) {
  if (empty) return <Text style={{ fontSize: 8.5, color: PDF_COLORS.muted }}>—</Text>;
  return <View>{children}</View>;
}

function MealCard({ card, wide }: { card: MealCardModel; wide: boolean }) {
  const section = wide ? s.sectionHalf : s.sectionFull;
  return (
    <View style={s.card} wrap={false}>
      <View style={s.cardHead}>
        <View>
          <Text style={s.cardTitle}>{card.title}</Text>
          <Text style={s.cardSub}>{card.subtitle}</Text>
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <View style={s.bigRow}>
            <Text style={s.big}>{card.cook}</Text>
            <Text style={s.unit}>食調理</Text>
          </View>
          {card.cancelledLabel ? (
            <View
              style={{
                marginTop: 3,
                backgroundColor: PDF_TONES.warn.bg,
                borderWidth: 0.5,
                borderColor: PDF_TONES.warn.border,
                borderRadius: 8,
                paddingHorizontal: 4,
                paddingVertical: 0.8,
              }}
            >
              <Text style={{ fontSize: 7, fontWeight: 700, color: PDF_TONES.warn.fg }}>{card.cancelledLabel}</Text>
            </View>
          ) : null}
        </View>
      </View>

      <View style={s.sections}>
        <View style={section}>
          <Text style={s.sectionHead}>主食</Text>
          <Lines empty={card.staples.length === 0}>
            {card.staples.map((x, i) => (
              <View key={x.label} style={[s.line, i === card.staples.length - 1 ? s.lineLast : {}]}>
                <View
                  style={{
                    backgroundColor: x.color,
                    borderWidth: 0.5,
                    borderColor: "#b9bec6",
                    borderRadius: 3,
                    paddingHorizontal: 4,
                    paddingVertical: 1,
                    flexShrink: 1,
                  }}
                >
                  <Text style={{ fontSize: 8.5, fontWeight: 700 }}>{x.label}</Text>
                </View>
                <Text style={s.lineCount}>
                  <Text style={{ fontWeight: 700 }}>{x.count}</Text> 食
                </Text>
              </View>
            ))}
          </Lines>
        </View>

        <View style={section}>
          <Text style={s.sectionHead}>炊飯量（炊飯前の米と、水）</Text>
          <View style={s.riceBox}>
            <Lines empty={card.rice.length === 0}>
              {card.rice.map((r, i) => (
                <View key={r.name} style={[s.line, i === card.rice.length - 1 ? s.lineLast : {}]}>
                  <Text style={[s.lineLabel, { fontWeight: 700 }]}>{r.name}</Text>
                  <View style={{ alignItems: "flex-end" }}>
                    <Text style={s.lineCount}>
                      <Text style={{ fontWeight: 700, fontSize: 10 }}>{r.gramsLabel}</Text>
                      <Text style={{ color: PDF_COLORS.muted, fontSize: 7.5 }}> {r.goLabel}</Text>
                    </Text>
                    {r.waterLabel ? (
                      <Text style={s.lineCount}>
                        <Text style={{ color: PDF_COLORS.muted, fontSize: 7.5 }}>水 </Text>
                        <Text style={{ fontWeight: 700, fontSize: 10 }}>{r.waterLabel}</Text>
                      </Text>
                    ) : (
                      <Text style={{ fontSize: 7.5, color: PDF_COLORS.muted }}>水 未設定</Text>
                    )}
                  </View>
                </View>
              ))}
            </Lines>
          </View>
        </View>

        {[
          { head: "副食", items: card.sides },
          { head: "汁物", items: card.soups },
        ].map((g) => (
          <View key={g.head} style={section}>
            <Text style={s.sectionHead}>{g.head}</Text>
            <Lines empty={g.items.length === 0}>
              {g.items.map((x, i) => (
                <View key={x.name} style={[s.line, i === g.items.length - 1 ? s.lineLast : {}]}>
                  <Text style={s.lineLabel}>{x.name}</Text>
                  <Text style={s.lineCount}>
                    <Text style={{ fontWeight: 700 }}>{x.count}</Text> 食
                  </Text>
                </View>
              ))}
            </Lines>
          </View>
        ))}
      </View>
    </View>
  );
}

function SnackCard({ card, wideTop }: { card: SnackCardModel; wideTop: boolean }) {
  return (
    <View style={[s.card, s.cardSolo, wideTop ? s.cardWide : { marginTop: 4 }]} wrap={false}>
      <View style={s.cardHead}>
        <View>
          <Text style={s.cardTitle}>おやつ</Text>
          <Text style={s.cardSub}>1 日 1 回</Text>
        </View>
        <View style={s.bigRow}>
          <Text style={s.big}>{card.total}</Text>
          <Text style={s.unit}>食</Text>
        </View>
      </View>
      <Text style={s.sectionHead}>階ごと</Text>
      <Lines empty={card.byFloor.length === 0}>
        {card.byFloor.map((f, i) => (
          <View key={f.label} style={[s.line, i === card.byFloor.length - 1 ? s.lineLast : {}]}>
            <Text style={s.lineLabel}>{f.label}</Text>
            <Text style={s.lineCount}>
              <Text style={{ fontWeight: 700 }}>{f.count}</Text> 食
            </Text>
          </View>
        ))}
      </Lines>
      {card.mismatchNote ? (
        <Text style={{ fontSize: 7.5, color: PDF_COLORS.muted, marginTop: 4 }}>{card.mismatchNote}</Text>
      ) : null}
    </View>
  );
}

function SummaryPage({ model }: { model: KitchenPdfModel }) {
  const summary: SummaryModel = model.summary;
  const columns = summary.layout === "columns";
  return (
    <Page size="A4" orientation="portrait" style={s.page}>
      <PageHeader model={model} />
      {model.notices.map((n, i) => {
        const tone = n.tone === "error" ? PDF_TONES.danger : n.tone === "warn" ? PDF_TONES.warn : PDF_TONES.info;
        return (
          <Text key={i} style={[s.notice, { backgroundColor: tone.bg, borderColor: tone.border, color: tone.fg }]}>
            {n.text}
            {n.residents && n.residents.length > 0
              ? `\n${n.residents.map(residentLabel).join("、")}${n.moreCount ? `、ほか ${n.moreCount} 人（一覧の黄色の行を参照）` : ""}`
              : ""}
          </Text>
        );
      })}

      {summary.meals.length > 0 ? (
        <View style={s.cards}>
          {summary.meals.map((card) => (
            <MealCard key={card.meal} card={card} wide={!columns} />
          ))}
        </View>
      ) : null}
      {summary.snack ? <SnackCard card={summary.snack} wideTop={summary.meals.length > 0} /> : null}

      <View style={s.summaryFoot} wrap={false}>
        <Text>{summary.rosterLine}</Text>
      </View>
      <PageFooter />
    </Page>
  );
}

// ---------- 配膳・食箋の一覧 ----------

function RosterPage({ model, roster }: { model: KitchenPdfModel; roster: RosterModel }) {
  // 本文の大きさ: 横向き（列が多い）は小さめ、縦向き（おやつ）は少し大きく
  const size = roster.orientation === "landscape" ? 8.5 : 9.5;
  return (
    <Page size="A4" orientation={roster.orientation} style={s.page}>
      <PageHeader model={model}>
        <View style={s.rosterHead}>
          <Text style={s.rosterTitle}>{roster.heading}</Text>
          <Text style={s.rosterMeta}>{model.summary.rosterLine}</Text>
        </View>
      </PageHeader>

      {roster.emptyMessage ? (
        <Text style={s.empty}>{roster.emptyMessage}</Text>
      ) : (
        <>
          {/* 見出し行は、各ページの先頭に繰り返す */}
          <View fixed style={s.tableHead}>
            {roster.columns.map((c) => (
              <Text key={c.key} style={[s.th, { width: `${Math.round(c.width * 100000) / 1000}%`, flexShrink: 0 }]}>
                {c.label}
              </Text>
            ))}
          </View>
          {roster.groups.map((g, gi) => (
            <Fragment key={g.heading?.label ?? `group-${gi}`}>
              {g.heading ? <FloorHeading heading={g.heading} /> : null}
              {g.rows.map((row) => (
                <RosterRow key={row.key} row={row} columns={roster.columns} size={size} />
              ))}
            </Fragment>
          ))}
        </>
      )}
      <PageFooter />
    </Page>
  );
}

// ---------- ドキュメント ----------

export function KitchenPdfDocument({ model }: { model: KitchenPdfModel }) {
  return (
    <Document title={model.documentTitle} author="ClothOrder" creator="ClothOrder" subject={model.title} language="ja">
      <SummaryPage model={model} />
      {model.rosters.map((roster, i) => (
        <RosterPage key={i} model={model} roster={roster} />
      ))}
    </Document>
  );
}

/** PDF のバイト列を作る */
export async function renderKitchenPdf(model: KitchenPdfModel): Promise<Uint8Array> {
  registerPdfFonts();
  return renderToBuffer(<KitchenPdfDocument model={model} />);
}
