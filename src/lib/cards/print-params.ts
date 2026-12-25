import { parseDateOr } from "@/lib/dates/jst";
import { findLayout, findTemplate, type CardLayout, type CardTemplate } from "./templates";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 食札の印刷（/cards/print と /cards/print/pdf）の、URL のパラメーター */
export interface CardPrintParams {
  /** 印刷する利用者（UUID の形でないものは、捨てる） */
  ids: Set<string>;
  /** 食箋を調べ始める日 */
  from: string;
  layout: CardLayout;
  template: CardTemplate;
}

export interface RawCardPrintParams {
  id?: string | string[];
  date?: string;
  layout?: string;
  template?: string;
}

export function parseCardPrintParams(raw: RawCardPrintParams, today: string): CardPrintParams {
  const ids = Array.isArray(raw.id) ? raw.id : raw.id ? [raw.id] : [];
  return {
    ids: new Set(ids.filter((v) => UUID_RE.test(v))),
    from: parseDateOr(raw.date, today),
    layout: findLayout(raw.layout),
    template: findTemplate(raw.template),
  };
}

/** URLSearchParams（Route Handler）から、解釈する */
export function parseCardPrintSearchParams(params: URLSearchParams, today: string): CardPrintParams {
  return parseCardPrintParams(
    {
      id: params.getAll("id"),
      date: params.get("date") ?? undefined,
      layout: params.get("layout") ?? undefined,
      template: params.get("template") ?? undefined,
    },
    today,
  );
}

/** 食札の PDF（/cards/print/pdf）の URL。画面と同じパラメーターを、検証したあとの値で組み立てる */
export function cardsPdfHref(p: CardPrintParams): string {
  const query = new URLSearchParams();
  for (const id of p.ids) query.append("id", id);
  query.set("date", p.from);
  query.set("layout", p.layout);
  query.set("template", p.template.id);
  return `/cards/print/pdf?${query.toString()}`;
}
