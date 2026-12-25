import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/profile";
import { hasPermission } from "@/lib/auth/permissions";
import { layoutCard } from "@/lib/cards/card-layout";
import { cardKey } from "@/lib/cards/content";
import { cardsPdfHref, parseCardPrintParams } from "@/lib/cards/print-params";
import { loadCardPlan, pickEntries } from "@/lib/cards/queries";
import { LAYOUT_LABELS, paginate } from "@/lib/cards/templates";
import { toJstDateString } from "@/lib/dates/jst";
import { formatRoom } from "@/lib/diet/rooms";
import { PrintToolbar } from "./print-toolbar";

export default async function CardPrintPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string | string[]; date?: string; layout?: string; template?: string }>;
}) {
  const auth = await requireAuth();
  if (!hasPermission(auth.profile.role, "manageCards")) redirect("/cards");

  const params = parseCardPrintParams(await searchParams, toJstDateString());
  const { ids, from, layout, template } = params;

  const { plan } = await loadCardPlan({ from });
  const entries = pickEntries(plan, ids).filter((e) => !e.issue);

  if (entries.length === 0) {
    return (
      <div className="stack">
        <div className="page-head">
          <h1>食札の印刷</h1>
          <Link className="button small secondary" href="/cards">
            ← 一覧に戻る
          </Link>
        </div>
        <p className="banner error" role="alert">
          印刷する札が選ばれていません（または、食箋が不完全です）。
        </p>
      </div>
    );
  }

  const pageCount = paginate(entries, template).length;

  // PDF と同じ計算で、札に収まらない文字を調べる（印刷の前に、気づけるようにする）
  const rows = entries.map((e) => {
    const r = layoutCard(e.content, layout, template);
    return { entry: e, truncated: r.truncated, noteShrunk: r.noteShrunk };
  });
  const truncatedRows = rows.filter((r) => r.truncated.length > 0);
  const shrunkRows = rows.filter((r) => r.truncated.length === 0 && r.noteShrunk);

  return (
    <div className="stack">
      <PrintToolbar
        entries={entries.map((e) => ({ id: e.resident.id, key: cardKey(e.content) }))}
        from={from}
        pageCount={pageCount}
        layoutLabel={LAYOUT_LABELS[layout]}
        templateLabel={template.label}
        pdfHref={cardsPdfHref(params)}
      />

      {truncatedRows.length > 0 ? (
        <div className="banner warn" role="alert">
          <strong>札に収まらず、文字が省略される札が {truncatedRows.length} 枚あります。</strong>
          省略された部分（「…」）は、印刷されません。印刷の前に、特記を短くするか、札の大きさを変えてください。
          <ul style={{ margin: "0.4rem 0 0", paddingLeft: "1.2rem" }}>
            {truncatedRows.map((r) => (
              <li key={r.entry.resident.id}>
                {r.entry.resident.name} さん（省略: {r.truncated.join("・")}）
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {shrunkRows.length > 0 ? (
        <p className="banner info" role="status">
          特記が長いため、文字を小さくして印刷する札が {shrunkRows.length} 枚あります（{shrunkRows.map((r) => r.entry.resident.name).join("、")}）。
        </p>
      ) : null}

      <section className="card stack-sm">
        <div className="page-head">
          <div>
            <h2>印刷する札（{entries.length} 枚）</h2>
            <p className="page-subtitle">札の見た目は、「PDF を開く」で確かめられます。ここでは、内容を確認します。</p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th className="col-nowrap">部屋</th>
                <th className="col-nowrap">氏名</th>
                <th>主食</th>
                <th>副食</th>
                <th>汁物</th>
                <th>特記</th>
                <th>食具</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ entry: e, truncated, noteShrunk }) => (
                <tr key={e.resident.id} className={truncated.length > 0 ? "row-warn" : undefined}>
                  <td className="col-nowrap num">
                    <strong>{formatRoom(e.resident.room) || "—"}</strong>
                  </td>
                  <td className="col-nowrap">{e.resident.name}</td>
                  {[e.content.staple, e.content.side, e.content.soup].map((c, i) => (
                    <td key={i}>
                      <span className="swatch" style={{ background: c.color }}>
                        {c.label}
                      </span>
                    </td>
                  ))}
                  <td>
                    {e.content.note ? (
                      <>
                        <span style={{ color: "var(--danger)", fontWeight: 700 }}>{e.content.note}</span>
                        {truncated.includes("特記") ? (
                          <div>
                            <span className="badge warn">札に収まらず、省略されます</span>
                          </div>
                        ) : noteShrunk ? (
                          <div>
                            <span className="badge off">文字を小さくします</span>
                          </div>
                        ) : null}
                      </>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td>
                    {e.content.utensils.length > 0 ? e.content.utensils.join("・") : <span className="muted">—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
