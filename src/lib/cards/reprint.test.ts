import { describe, expect, it } from "vitest";
import { cardKey, type CardContent } from "./content";
import { planReprints, type DayCard, type LastPrint, type ResidentCards } from "./reprint";

const content = (staple: string, name = "A"): CardContent => ({
  name,
  staple: { label: staple, color: "#FFFFFF" },
  side: { label: "普通", color: "#FFFFFF" },
  soup: { label: "普通", color: "#FFFFFF" },
  note: null,
  utensils: [],
});

const day = (date: string, c: CardContent | null): DayCard => ({ date, content: c, key: c ? cardKey(c) : null, issue: null });
const person = (id: string, room: number | null, name: string, days: DayCard[]): ResidentCards<{ id: string }> => ({
  resident: { id, room, name },
  days,
});
const last = (c: CardContent, at = "2026-12-01T00:00:00Z"): LastPrint => ({ content_key: cardKey(c), printed_at: at });
const idOf = (r: { id: string }) => r.id;

const week = (c: CardContent) => ["2026-12-10", "2026-12-11", "2026-12-12"].map((d) => day(d, c));

describe("planReprints", () => {
  it("一度も刷っていない人は、最初の日から、必要（never）", () => {
    const plan = planReprints([person("a", 101, "A", week(content("普通")))], new Map(), idOf);
    expect(plan.needs).toHaveLength(1);
    expect(plan.needs[0]).toMatchObject({ status: "never", since: "2026-12-10", lastPrintedAt: null });
  });

  it("最後に刷った札と、期間中ずっと同じなら、刷り直し不要", () => {
    const c = content("普通");
    const plan = planReprints([person("a", 101, "A", week(c))], new Map([["a", last(c)]]), idOf);
    expect(plan.needs).toEqual([]);
    expect(plan.same).toHaveLength(1);
    expect(plan.same[0].status).toBe("same");
  });

  it("今日から内容が違うなら、今日が since（changed）", () => {
    const plan = planReprints([person("a", 101, "A", week(content("粥")))], new Map([["a", last(content("普通"))]]), idOf);
    expect(plan.needs[0]).toMatchObject({ status: "changed", since: "2026-12-10" });
    expect(plan.needs[0].content.staple.label).toBe("粥");
  });

  it("期間中に内容が変わるなら、変わる日が since（変更の開始前に、刷れる）", () => {
    const old = content("普通");
    const days = [day("2026-12-10", old), day("2026-12-11", old), day("2026-12-12", content("粥"))];
    const plan = planReprints([person("a", 101, "A", days)], new Map([["a", last(old)]]), idOf);
    expect(plan.needs[0]).toMatchObject({ status: "changed", since: "2026-12-12" });
    expect(plan.needs[0].content.staple.label).toBe("粥");
  });

  it("【期間限定の変更】変更の最中の札を刷ったあと、終了後に、元の内容へ戻るなら、また刷り直しが必要", () => {
    const temp = content("粥");
    const normal = content("普通");
    const days = [day("2026-12-10", temp), day("2026-12-11", temp), day("2026-12-12", normal)];
    const plan = planReprints([person("a", 101, "A", days)], new Map([["a", last(temp)]]), idOf);
    expect(plan.needs[0]).toMatchObject({ status: "changed", since: "2026-12-12" });
    expect(plan.needs[0].content.staple.label).toBe("普通");
  });

  it("期間中に、入所中の日が、1 日もない人は、対象外", () => {
    const plan = planReprints([person("a", 101, "A", ["2026-12-10", "2026-12-11"].map((d) => day(d, null)))], new Map(), idOf);
    expect(plan.needs).toEqual([]);
    expect(plan.same).toEqual([]);
  });

  it("途中から入所する人は、入所の日が since（入所前の日は、無視する）", () => {
    const days = [day("2026-12-10", null), day("2026-12-11", content("普通")), day("2026-12-12", content("普通"))];
    const plan = planReprints([person("a", 101, "A", days)], new Map(), idOf);
    expect(plan.needs[0]).toMatchObject({ status: "never", since: "2026-12-11" });
  });

  it("部屋順に並ぶ（2 < 10。部屋なしは、最後）", () => {
    const mk = (id: string, room: number | null) => person(id, room, id, week(content("普通", id)));
    const plan = planReprints([mk("x", 10), mk("y", 2), mk("z", null)], new Map(), idOf);
    expect(plan.needs.map((e) => e.resident.id)).toEqual(["y", "x", "z"]);
  });

  it("要刷り直しと、不要が、分かれる", () => {
    const same = content("普通", "S");
    const plan = planReprints(
      [person("n", 101, "N", week(content("普通", "N"))), person("s", 102, "S", week(same))],
      new Map([["s", last(same)]]),
      idOf,
    );
    expect(plan.needs.map((e) => e.resident.id)).toEqual(["n"]);
    expect(plan.same.map((e) => e.resident.id)).toEqual(["s"]);
  });
});
