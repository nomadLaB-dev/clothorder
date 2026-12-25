import { describe, expect, it } from "vitest";
import { cardsPdfHref, parseCardPrintParams, parseCardPrintSearchParams } from "./print-params";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const TODAY = "2026-12-02";

describe("parseCardPrintParams", () => {
  it("UUID の形の id だけを残す。1 件（文字列）でも複数（配列）でも", () => {
    expect([...parseCardPrintParams({ id: A }, TODAY).ids]).toEqual([A]);
    expect([...parseCardPrintParams({ id: [A, "x", B, A] }, TODAY).ids]).toEqual([A, B]);
    expect(parseCardPrintParams({}, TODAY).ids.size).toBe(0);
  });

  it("日付・レイアウト・テンプレートは、不正な値なら既定にする", () => {
    const p = parseCardPrintParams({ date: "garbage", layout: "zzz", template: "zzz" }, TODAY);
    expect(p).toMatchObject({ from: TODAY, layout: "three" });
    expect(p.template.id).toBe("a4-eighth");
    const q = parseCardPrintParams({ date: "2026-12-05", layout: "two", template: "tag-45x60" }, TODAY);
    expect(q).toMatchObject({ from: "2026-12-05", layout: "two" });
    expect(q.template.id).toBe("tag-45x60");
  });
});

describe("parseCardPrintSearchParams / cardsPdfHref", () => {
  it("URL のパラメーターから、同じ結果になる", () => {
    const sp = new URLSearchParams(`id=${A}&id=${B}&id=bad&date=2026-12-05&layout=two&template=tag-45x60`);
    const p = parseCardPrintSearchParams(sp, TODAY);
    expect([...p.ids]).toEqual([A, B]);
    expect(p.from).toBe("2026-12-05");
    expect(p.layout).toBe("two");
    expect(p.template.id).toBe("tag-45x60");
  });

  it("PDF の URL は、検証したあとの値で作り、読み戻すと、同じになる", () => {
    const p = parseCardPrintParams({ id: [A, "bad", B], date: "2026-12-05", layout: "two", template: "tag-45x60" }, TODAY);
    const href = cardsPdfHref(p);
    expect(href).toBe(`/cards/print/pdf?id=${A}&id=${B}&date=2026-12-05&layout=two&template=tag-45x60`);
    const back = parseCardPrintSearchParams(new URL(href, "http://x").searchParams, TODAY);
    expect([...back.ids]).toEqual([...p.ids]);
    expect(back).toMatchObject({ from: p.from, layout: p.layout });
    expect(back.template.id).toBe(p.template.id);
  });
});
