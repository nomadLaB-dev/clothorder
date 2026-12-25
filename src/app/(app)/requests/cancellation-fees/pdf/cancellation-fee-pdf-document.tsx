import { Document, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer";
import { registerPdfFonts, PDF_FONT_FAMILY } from "@/lib/pdf/fonts";
import { PDF_COLORS, PDF_TONES } from "@/lib/pdf/theme";
import { formatYen } from "@/lib/requests/cancellation-fee";
import type { BillingStatementItem, BillingStatementPage } from "./cancellation-fee-pdf-model";

const COL = {
  period: "30%",
  kind: "18%",
  meals: "10%",
  yen: "14%",
  note: "28%",
} as const;

const s = StyleSheet.create({
  page: {
    fontFamily: PDF_FONT_FAMILY,
    fontSize: 9.5,
    color: PDF_COLORS.text,
    paddingHorizontal: "14mm",
    paddingTop: "14mm",
    paddingBottom: "18mm",
  },
  // ----- ヘッダー -----
  header: {
    borderBottomWidth: 1.5,
    borderBottomColor: PDF_COLORS.text,
    paddingBottom: 8,
    marginBottom: 14,
  },
  title: {
    fontSize: 15,
    fontWeight: 700,
    color: PDF_COLORS.text,
    marginBottom: 6,
  },
  metaBlock: {
    alignItems: "flex-end",
  },
  metaLine: {
    fontSize: 8.5,
    color: PDF_COLORS.textSecondary,
    marginTop: 1.5,
  },
  // ----- 宛名 -----
  recipientBlock: {
    marginBottom: 12,
  },
  recipientRow: {
    alignSelf: "flex-start",
    borderBottomWidth: 1,
    borderBottomColor: PDF_COLORS.borderStrong,
    paddingBottom: 3,
    paddingRight: 16,
    marginBottom: 6,
  },
  recipientName: {
    fontSize: 13.5,
    fontWeight: 700,
    color: PDF_COLORS.text,
  },
  leadText: {
    fontSize: 8.5,
    color: PDF_COLORS.textSecondary,
  },
  // ----- 合計ハイライトボックス -----
  summaryBox: {
    backgroundColor: PDF_COLORS.surfaceSubtle,
    borderWidth: 1,
    borderColor: PDF_COLORS.borderStrong,
    borderRadius: 6,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 14,
  },
  summaryTotalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    flexWrap: "wrap",
    gap: 8,
  },
  summaryTotalAmount: {
    fontSize: 16,
    fontWeight: 700,
    color: PDF_COLORS.text,
  },
  summaryMetaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 14,
    marginTop: 6,
    paddingTop: 6,
    borderTopWidth: 0.75,
    borderTopColor: PDF_COLORS.border,
  },
  summaryMetaItem: {
    fontSize: 8.5,
    color: PDF_COLORS.textSecondary,
  },
  unpricedNotice: {
    marginTop: 7,
    backgroundColor: PDF_TONES.warn.bg,
    borderWidth: 0.75,
    borderColor: PDF_TONES.warn.border,
    borderRadius: 4,
    paddingVertical: 4,
    paddingHorizontal: 7,
  },
  unpricedNoticeText: {
    fontSize: 8.5,
    fontWeight: 700,
    color: PDF_TONES.warn.fg,
  },
  // ----- 明細テーブル -----
  table: {
    borderWidth: 0.75,
    borderColor: PDF_COLORS.borderStrong,
    borderRadius: 2,
  },
  tableHead: {
    flexDirection: "row",
    backgroundColor: PDF_COLORS.surfaceSubtle,
    borderBottomWidth: 1,
    borderBottomColor: PDF_COLORS.borderStrong,
  },
  th: {
    fontSize: 8,
    fontWeight: 700,
    color: PDF_COLORS.textSecondary,
    paddingVertical: 5,
    paddingHorizontal: 5,
    minWidth: 0,
  },
  tr: {
    flexDirection: "row",
    borderBottomWidth: 0.5,
    borderBottomColor: PDF_COLORS.border,
    minHeight: 22,
  },
  td: {
    paddingVertical: 5,
    paddingHorizontal: 5,
    minWidth: 0,
    justifyContent: "center",
  },
  tdBorder: {
    borderRightWidth: 0.5,
    borderRightColor: PDF_COLORS.border,
  },
  dateMain: {
    fontSize: 8.5,
    fontWeight: 700,
    color: PDF_COLORS.text,
  },
  periodSub: {
    fontSize: 7.5,
    color: PDF_COLORS.muted,
    marginTop: 1.5,
  },
  cellText: {
    fontSize: 8.5,
    color: PDF_COLORS.text,
  },
  cellMuted: {
    fontSize: 8.5,
    color: PDF_COLORS.muted,
  },
  cellRight: {
    textAlign: "right",
  },
  cellYenPriced: {
    fontSize: 8.5,
    fontWeight: 700,
    color: PDF_COLORS.text,
    textAlign: "right",
  },
  cellYenUnpriced: {
    fontSize: 8.5,
    fontWeight: 700,
    color: PDF_TONES.warn.fg,
    textAlign: "right",
  },
  tableFoot: {
    flexDirection: "row",
    backgroundColor: PDF_COLORS.surfaceSubtle,
    borderTopWidth: 1,
    borderTopColor: PDF_COLORS.borderStrong,
    minHeight: 24,
  },
  tfLabel: {
    fontSize: 8.5,
    fontWeight: 700,
    color: PDF_COLORS.text,
  },
  // ----- フッター -----
  footer: {
    position: "absolute",
    bottom: "8mm",
    left: "14mm",
    right: "14mm",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderTopWidth: 0.5,
    borderTopColor: PDF_COLORS.border,
    paddingTop: 4,
  },
  footerNote: {
    fontSize: 7.5,
    color: PDF_COLORS.muted,
  },
  footerPage: {
    fontSize: 7.5,
    color: PDF_COLORS.muted,
    textAlign: "right",
  },
});

function StatementRow({ item }: { item: BillingStatementItem }) {
  return (
    <View style={s.tr} wrap={false}>
      <View style={[s.td, s.tdBorder, { width: COL.period, flexShrink: 0 }]}>
        <Text style={s.dateMain}>{item.billingDate}</Text>
        <Text style={s.periodSub}>{item.periodLabel}</Text>
      </View>
      <View style={[s.td, s.tdBorder, { width: COL.kind, flexShrink: 0 }]}>
        <Text style={s.cellText}>{item.kindLabel}</Text>
      </View>
      <View style={[s.td, s.tdBorder, { width: COL.meals, flexShrink: 0 }]}>
        <Text style={[s.cellText, s.cellRight]}>{item.mealsLabel}</Text>
      </View>
      <View style={[s.td, s.tdBorder, { width: COL.yen, flexShrink: 0 }]}>
        <Text style={item.yen === null ? s.cellYenUnpriced : s.cellYenPriced}>{item.yenLabel}</Text>
      </View>
      <View style={[s.td, { width: COL.note, flexShrink: 0 }]}>
        <Text style={item.note ? s.cellText : s.cellMuted}>{item.note ?? "—"}</Text>
      </View>
    </View>
  );
}

function StatementPage({ page }: { page: BillingStatementPage }) {
  return (
    <Page size="A4" style={s.page}>
      <View style={s.header}>
        <Text style={s.title}>食費追加請求明細書（キャンセル料等）</Text>
        <View style={s.metaBlock}>
          <Text style={s.metaLine}>対象月：{page.monthLabel}</Text>
          <Text style={s.metaLine}>発行日：{page.issuedDateLabel}</Text>
          <Text style={s.metaLine}>発行元：{page.issuerName}</Text>
        </View>
      </View>

      <View style={s.recipientBlock}>
        <View style={s.recipientRow}>
          <Text style={s.recipientName}>{page.residentName} 様</Text>
        </View>
        <Text style={s.leadText}>
          下記の通り、食事変更依頼に伴う追加食費（キャンセル料等）の明細をご案内いたします。
        </Text>
      </View>

      <View style={s.summaryBox} wrap={false}>
        <View style={s.summaryTotalRow}>
          <Text style={s.summaryTotalAmount}>ご請求金額合計：{formatYen(page.totalYen)}</Text>
        </View>
        <View style={s.summaryMetaRow}>
          <Text style={s.summaryMetaItem}>対象件数：{page.totalCount} 件</Text>
          {page.totalMeals > 0 ? <Text style={s.summaryMetaItem}>合計食数：{page.totalMeals} 食</Text> : null}
        </View>
        {page.unpricedCount > 0 ? (
          <View style={s.unpricedNotice}>
            <Text style={s.unpricedNoticeText}>※ 金額未入力の明細が {page.unpricedCount} 件あります</Text>
          </View>
        ) : null}
      </View>

      <View style={s.table}>
        <View fixed style={s.tableHead}>
          <Text style={[s.th, s.tdBorder, { width: COL.period, flexShrink: 0 }]}>対象日・期間</Text>
          <Text style={[s.th, s.tdBorder, { width: COL.kind, flexShrink: 0 }]}>種別</Text>
          <Text style={[s.th, s.tdBorder, s.cellRight, { width: COL.meals, flexShrink: 0 }]}>食数</Text>
          <Text style={[s.th, s.tdBorder, s.cellRight, { width: COL.yen, flexShrink: 0 }]}>金額</Text>
          <Text style={[s.th, { width: COL.note, flexShrink: 0 }]}>備考（メモ）</Text>
        </View>

        {page.items.map((item, idx) => (
          <StatementRow key={`${page.residentId}-${idx}`} item={item} />
        ))}

        <View style={s.tableFoot} wrap={false}>
          <View style={[s.td, s.tdBorder, { width: COL.period, flexShrink: 0 }]}>
            <Text style={s.tfLabel}>合計</Text>
          </View>
          <View style={[s.td, s.tdBorder, { width: COL.kind, flexShrink: 0 }]}>
            <Text style={s.cellText}>{page.totalCount} 件</Text>
          </View>
          <View style={[s.td, s.tdBorder, { width: COL.meals, flexShrink: 0 }]}>
            <Text style={[s.cellText, s.cellRight]}>{page.totalMeals > 0 ? `${page.totalMeals} 食` : "—"}</Text>
          </View>
          <View style={[s.td, s.tdBorder, { width: COL.yen, flexShrink: 0 }]}>
            <Text style={s.cellYenPriced}>{formatYen(page.totalYen)}</Text>
          </View>
          <View style={[s.td, { width: COL.note, flexShrink: 0 }]}>
            <Text style={s.cellMuted}>{page.unpricedCount > 0 ? `未入力 ${page.unpricedCount} 件` : ""}</Text>
          </View>
        </View>
      </View>

      <View fixed style={s.footer}>
        <Text style={s.footerNote}>ClothOrder — 変更依頼に伴う追加食費（キャンセル料等）明細</Text>
        <Text
          style={s.footerPage}
          render={({ pageNumber, totalPages }) => (totalPages > 1 ? `${pageNumber} / ${totalPages} ページ` : "")}
        />
      </View>
    </Page>
  );
}

export function CancellationFeePdfDocument({ pages }: { pages: readonly BillingStatementPage[] }) {
  registerPdfFonts();
  const title =
    pages.length === 1
      ? `食費追加請求明細書（${pages[0].monthLabel}・${pages[0].residentName} 様）`
      : pages.length > 1
        ? `食費追加請求明細書（${pages[0].monthLabel}・${pages.length}名）`
        : "食費追加請求明細書（キャンセル料等）";

  return (
    <Document
      title={title}
      author="ClothOrder"
      creator="ClothOrder"
      subject="食費追加請求明細書（キャンセル料等）"
      language="ja"
    >
      {pages.map((page) => (
        <StatementPage key={page.residentId} page={page} />
      ))}
    </Document>
  );
}

/** PDF のバイト列を作る */
export async function renderCancellationFeePdf(pages: readonly BillingStatementPage[]): Promise<Uint8Array> {
  registerPdfFonts();
  const buf = await renderToBuffer(<CancellationFeePdfDocument pages={pages} />);
  return new Uint8Array(buf);
}
