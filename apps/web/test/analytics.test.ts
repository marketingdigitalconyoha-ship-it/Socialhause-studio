import { describe, it, expect, vi } from "vitest";
import { parseHotmart, runInsights, rangeDays, type InsightsDeps } from "../lib/analytics";

describe("parseHotmart", () => {
  const body = {
    event: "PURCHASE_APPROVED",
    version: "2.0.0",
    data: {
      product: { id: 123, name: "Mentoría" },
      buyer: { email: "comprador@x.com", name: "Ana" },
      purchase: { transaction: "HP16", status: "APPROVED", price: { value: 197, currency_value: "USD" }, origin: { sck: "sh_abc123", src: "ig" }, approved_date: 1768478400000 },
    },
  };
  it("reads the v2 payload, hottok from header, and never returns buyer data", () => {
    const r = parseHotmart(body, (h) => (h === "x-hotmart-hottok" ? "tok" : null))!;
    expect(r).toEqual({ hottok: "tok", transaction: "HP16", status: "approved", productId: "123", productName: "Mentoría", amount: 197, currency: "USD", sck: "sh_abc123", src: "ig", at: new Date(1768478400000).toISOString() });
    expect(JSON.stringify(r)).not.toContain("comprador");
  });
  it("falls back to hottok in body; maps refunds and chargebacks", () => {
    const r = parseHotmart({ ...body, hottok: "b", event: "PURCHASE_REFUNDED" }, () => null)!;
    expect(r.hottok).toBe("b");
    expect(r.status).toBe("refunded");
    expect(parseHotmart({ ...body, event: "PURCHASE_CHARGEBACK" }, () => "t")!.status).toBe("chargeback");
  });
  it("rejects payloads without a transaction", () => {
    expect(parseHotmart({ event: "PURCHASE_APPROVED", data: {} }, () => "t")).toBeNull();
    expect(parseHotmart("x" as any, () => "t")).toBeNull();
  });
});

describe("rangeDays", () => {
  it("accepts 7/30/90 only", () => {
    expect(rangeDays("7")).toBe(7);
    expect(rangeDays("90")).toBe(90);
    expect(rangeDays("1000")).toBe(30);
    expect(rangeDays(null)).toBe(30);
  });
});

const pubs = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, platform: "Instagram", format: "reel", type: "educativo", title: `T${i}`, hook: null, published_at: "2027-01-10T15:00:00Z", scheduled_at: null }));
const snaps = (n: number) => Array.from({ length: n }, (_, i) => ({ publication_id: `p${i}`, day: "2027-01-12", views: 100 * (i + 1), reach: 80, likes: 10, comments: 1, shares: 0, saves: 2 }));

function deps(n: number, over: Partial<InsightsDeps> = {}) {
  const saved: any[] = [];
  const d: InsightsDeps = {
    now: () => new Date("2027-01-15T12:00:00Z"),
    loadInput: async (days, now) => ({ now, days, tz: "America/Mexico_City", outputs: [], publications: pubs(n), snapshots: snaps(n), accountStats: [], clicks: [], sales: [] }),
    loadBrand: async () => ({ tone: "", audience: "", handle: "" }),
    consumeCredit: vi.fn(async () => {}),
    refundCredit: async () => {},
    ai: vi.fn(async (o: any) => {
      const r = o.validate({ summary: "Bien", recommendations: [1, 2, 3].map((i) => ({ title: `R${i}`, why: "Tu mejor reel tuvo 500 reproducciones", action: "Haz más", format: "reel", platform: "Instagram", type: "educativo", hooks: ["a", "b", "c"] })), stop_doing: ["x"] });
      if (!r.ok) throw new Error(r.reason);
      return r.value;
    }),
    save: async (row) => {
      saved.push(row);
      return "rep1";
    },
    ...over,
  };
  return { d, saved };
}

describe("runInsights", () => {
  it("refuses with too few posts with metrics, without spending a credit", async () => {
    const { d } = deps(4);
    const r = await runInsights(d, 30);
    expect(r.status).toBe(400);
    expect((r.body as any).error).toMatch(/5 publicaciones/);
    expect(d.consumeCredit).not.toHaveBeenCalled();
  });
  it("spends one credit, validates numbers against the data, saves the report", async () => {
    const { d, saved } = deps(5);
    const r = await runInsights(d, 30);
    expect(r.status).toBe(200);
    expect(d.consumeCredit).toHaveBeenCalledTimes(1);
    expect(saved[0].days).toBe(30);
    expect(saved[0].report.recommendations).toHaveLength(3);
    expect((d.ai as any).mock.calls[0][0].user).toContain("RESUMEN");
  });
  it("an invented number fails validation and surfaces as an error", async () => {
    const { d } = deps(5, {
      ai: async (o: any) => {
        const r = o.validate({ summary: "Subió 98.000 vistas", recommendations: [1, 2, 3].map(() => ({ title: "R", why: "w", action: "a", format: "reel", platform: "Instagram", type: null, hooks: ["a"] })), stop_doing: ["x"] });
        if (!r.ok) throw new Error(r.reason);
        return r.value;
      },
    });
    const r = await runInsights(d, 30);
    expect(r.status).toBe(502);
  });
  it("daily credit limit → 429", async () => {
    const { d } = deps(5, { consumeCredit: async () => { throw new Error("Llegaste al límite"); } });
    expect((await runInsights(d, 30)).status).toBe(429);
  });
});

import { ideaToPost, withAttribution } from "../lib/analytics";
describe("ideaToPost", () => {
  it("turns a recommendation into a draft post with notes and a valid platform", () => {
    const p = ideaToPost({ title: "Más reels educativos", why: "w", action: "a", format: "reel", platform: "Todas", type: "educativo", hooks: ["h1", "h2"] })!;
    expect(p).toMatchObject({ title: "Más reels educativos", format: "reel", platforms: ["Instagram"], type: "educativo", status: "borrador" });
    expect(p.notes).toContain("h1");
  });
  it("a story for TikTok falls back to Instagram (stories are IG/FB only)", () => {
    expect(ideaToPost({ title: "x", why: "", action: "", format: "historia", platform: "TikTok", type: null, hooks: [] })!.platforms).toEqual(["Instagram"]);
  });
  it("rejects junk", () => {
    expect(ideaToPost({ title: "", format: "reel" } as any)).toBeNull();
    expect(ideaToPost({ title: "x", format: "nope" } as any)).toBeNull();
  });
});
describe("withAttribution", () => {
  it("adds sck=sh_<code> to Hotmart checkout links only", () => {
    expect(withAttribution("https://pay.hotmart.com/XYZ?off=1", "abc123")).toBe("https://pay.hotmart.com/XYZ?off=1&sck=sh_abc123");
    expect(withAttribution("https://pay.hotmart.com/XYZ?sck=mine", "abc123")).toBe("https://pay.hotmart.com/XYZ?sck=mine");
    expect(withAttribution("https://example.com/a", "abc123")).toBe("https://example.com/a");
  });
});

import { pageAll, isPreviewBot } from "../lib/analytics";
describe("review fixes (web)", () => {
  it("pageAll reads past the 1,000-row cap", async () => {
    const rows = Array.from({ length: 2345 }, (_, i) => i);
    const got = await pageAll(async (from, to) => ({ data: rows.slice(from, to + 1), error: null }));
    expect(got).toHaveLength(2345);
    expect(got.at(-1)).toBe(2344);
  });
  it("link previews and bots are not counted as clicks", () => {
    expect(isPreviewBot("facebookexternalhit/1.1")).toBe(true);
    expect(isPreviewBot("WhatsApp/2.23")).toBe(true);
    expect(isPreviewBot("Slackbot-LinkExpanding 1.0")).toBe(true);
    expect(isPreviewBot("")).toBe(true);
    expect(isPreviewBot("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit/605.1.15 Instagram 300.0")).toBe(false);
  });
  it("a failed AI run refunds the credit", async () => {
    const refund = vi.fn(async () => {});
    const { d } = deps(5, { ai: async () => { throw new Error("x"); }, refundCredit: refund });
    expect((await runInsights(d, 30)).status).toBe(502);
    expect(refund).toHaveBeenCalledTimes(1);
  });
});
