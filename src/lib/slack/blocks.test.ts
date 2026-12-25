import { describe, expect, it } from "vitest";
import { buildChangeMessage, detailUrl, escapeMrkdwn, resolveBaseUrl, sanitizeText } from "./blocks";

const BASE = "https://clothorder.example.com";

const input = {
  title: "変更依頼が届きました",
  danger: false,
  residentName: "試験 花子",
  changeDate: "12/1 朝食～",
  lines: ["主食：軟飯→ミキサー食"],
  detailUrl: `${BASE}/requests`,
};
const sectionText = (m: ReturnType<typeof buildChangeMessage>) => {
  const s = m.blocks[0];
  return s.type === "section" ? s.text.text : "";
};

describe("resolveBaseUrl", () => {
  it("APP_BASE_URL があれば、それを使う（Vercel の URL より優先）", () => {
    expect(resolveBaseUrl({ APP_BASE_URL: BASE, VERCEL_PROJECT_PRODUCTION_URL: "app.vercel.app" })).toBe(BASE);
  });

  it("APP_BASE_URL が無ければ、Vercel の本番ホスト名に https:// を補う", () => {
    expect(resolveBaseUrl({ VERCEL_PROJECT_PRODUCTION_URL: "app.vercel.app" })).toBe("https://app.vercel.app");
    expect(resolveBaseUrl({ APP_BASE_URL: "  ", VERCEL_PROJECT_PRODUCTION_URL: "app.vercel.app" })).toBe("https://app.vercel.app");
  });

  it("Vercel の値に、すでに http(s):// が付いていれば、そのまま", () => {
    expect(resolveBaseUrl({ VERCEL_PROJECT_PRODUCTION_URL: "https://app.vercel.app" })).toBe("https://app.vercel.app");
  });

  it("どちらも未設定・空白なら undefined", () => {
    expect(resolveBaseUrl({})).toBeUndefined();
    expect(resolveBaseUrl({ APP_BASE_URL: "", VERCEL_PROJECT_PRODUCTION_URL: " " })).toBeUndefined();
  });
});

describe("detailUrl", () => {
  it("基点の URL と、画面のパスをつなぐ（末尾のスラッシュは、重ねない）", () => {
    expect(detailUrl(BASE, "/requests")).toBe(`${BASE}/requests`);
    expect(detailUrl(`${BASE}/`, "/residents/r1")).toBe(`${BASE}/residents/r1`);
  });

  it("基点が未設定・不正なら null（ボタンを出さない）", () => {
    expect(detailUrl(undefined, "/requests")).toBeNull();
    expect(detailUrl("", "/requests")).toBeNull();
    expect(detailUrl("javascript:alert(1)", "/requests")).toBeNull();
  });

  it("外部へ向かうパスは、受け付けない", () => {
    expect(detailUrl(BASE, "//evil.example.com")).toBeNull();
    expect(detailUrl(BASE, "https://evil.example.com")).toBeNull();
  });
});

describe("buildChangeMessage", () => {
  it("指定の形式: @channel・見出し・対象者と変更日（コードブロック）・変更内容（太字）", () => {
    expect(sectionText(buildChangeMessage(input))).toBe(
      [
        "<!channel>",
        "`変更依頼が届きました`",
        "```\n対象者：試験 花子さん\n変更日：12/1 朝食～\n```",
        "`変更内容`",
        "*主食：軟飯→ミキサー食*",
      ].join("\n"),
    );
  });

  it("代替テキストと、「詳細」ボタン", () => {
    const m = buildChangeMessage(input);
    expect(m.text).toBe("変更依頼が届きました（試験 花子さん）");
    expect(m.blocks[1]).toMatchObject({ type: "actions", elements: [{ text: { text: "詳細" }, url: `${BASE}/requests` }] });
    expect(buildChangeMessage({ ...input, detailUrl: null }).blocks).toHaveLength(1);
  });

  it("変更日がなければ、その行を出さない／変更内容がなければ、欄を出さない", () => {
    const text = sectionText(buildChangeMessage({ ...input, changeDate: null, lines: [] }));
    expect(text).not.toContain("変更日");
    expect(text).not.toContain("変更内容");
  });

  it("警告（アレルゲンの削除）は、見出しに :warning: を付ける", () => {
    expect(sectionText(buildChangeMessage({ ...input, danger: true }))).toContain(":warning: `変更依頼が届きました`");
    expect(sectionText(buildChangeMessage(input))).not.toContain(":warning:");
  });

  it("氏名・内容に Slack の記号が入っていても、メンション・囲みが崩れない", () => {
    const text = sectionText(
      buildChangeMessage({ ...input, residentName: "<!channel> ```x```", lines: ["特記：*強調* `コード` <@U1>"] }),
    );
    // 先頭の @channel だけが、本物
    expect(text.match(/<!channel>/g)).toHaveLength(1);
    expect(text).not.toContain("<@U1>");
    expect(text.match(/```/g)).toHaveLength(2);
    expect(text).toContain("*特記：＊強調＊ 'コード' &lt;@U1&gt;*");
  });

  it("長い内容は、切り詰める", () => {
    const lines = Array.from({ length: 30 }, (_, i) => `項目${i}：あ→い`);
    const text = sectionText(buildChangeMessage({ ...input, lines }));
    expect(text).toContain("ほか 10 行");
    expect(text).not.toContain("項目25");
    const huge = sectionText(buildChangeMessage({ ...input, lines: ["あ".repeat(5000)] }));
    expect(huge.length).toBeLessThanOrEqual(3000);
  });
});

describe("escape", () => {
  it("& < > を、無害にする", () => {
    expect(escapeMrkdwn("<!channel> & <@U1>")).toBe("&lt;!channel&gt; &amp; &lt;@U1&gt;");
    expect(sanitizeText("a`b*c\nd")).toBe("a'b＊c d");
  });
});
