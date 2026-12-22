import { describe, it, expect, vi } from "vitest";
import { generateCarousel, requestCampaign, type GenDeps } from "../lib/generate";

const draft = { title: "T", slides: [{ kind: "portada", title: "a", body: "", bullets: [] }, ...Array(4).fill({ kind: "contenido", title: "b", body: "", bullets: [] }), { kind: "cta", title: "c", body: "", bullets: [] }], caption: "c", hashtags: ["#a"] };
const product = { id: "p1", name: "Mentoría", price: 197, currency: "USD", description: "", benefits: [], audience: "", buy_url: "", promotion: "", photos: [] };

function deps(over: Partial<GenDeps> = {}) {
  const calls: string[] = [];
  const d: GenDeps = {
    consumeCredit: vi.fn(async () => { calls.push("credit"); }),
    loadProject: vi.fn(async () => null),
    loadProduct: vi.fn(async (id: string) => (id === "p1" ? product : null)),
    loadBrand: vi.fn(async () => ({ tone: "", audience: "", handle: "@sh", primary_color: "#e6007e", font: "Montserrat" })),
    ai: vi.fn(async (o: any) => { calls.push("ai"); return o.validate(draft).value; }),
    save: vi.fn(async () => { calls.push("save"); return "c1"; }),
    requestCampaign: vi.fn(async () => { calls.push("request_campaign"); return "camp1"; }),
    ...over,
  };
  return { d, calls };
}

describe("generateCarousel", () => {
  it("foreign or missing product → 404, no credit used", async () => {
    const { d, calls } = deps();
    const r = await generateCarousel(d, { source: "producto", productId: "ajeno", style: "comercial", slides: 6 });
    expect(r.status).toBe(404);
    expect(calls).toEqual([]);
  });
  it("out of credits → 429, no AI call", async () => {
    const { d, calls } = deps({ consumeCredit: vi.fn(async () => { throw new Error("Llegaste al límite de generaciones de hoy. Vuelve mañana."); }) });
    const r = await generateCarousel(d, { source: "tema", topic: "Cómo cobrar UGC", style: "editorial", slides: 6 });
    expect(r.status).toBe(429);
    expect(calls).not.toContain("ai");
  });
  it("truncates project transcripts to 6000 words", async () => {
    const words = Array.from({ length: 9000 }, (_, i) => ({ w: `w${i}`, s: i, e: i + 0.5 }));
    let userPrompt = "";
    const { d } = deps({
      loadProject: vi.fn(async () => ({ id: "pr", name: "P", transcripts: [words] })),
      ai: vi.fn(async (o: any) => { userPrompt = o.user; return o.validate(draft).value; }),
    });
    const r = await generateCarousel(d, { source: "proyecto", projectId: "pr", style: "educativo", slides: 6 });
    expect(r.status).toBe(200);
    expect(userPrompt.split(/\s+/).filter((t) => /^w\d+$/.test(t)).length).toBe(6000);
  });
  it("happy path saves and returns the id", async () => {
    const { d, calls } = deps();
    const r = await generateCarousel(d, { source: "producto", productId: "p1", style: "comercial", slides: 6 });
    expect(r).toEqual({ status: 200, body: { id: "c1" } });
    expect(calls).toEqual(["credit", "ai", "save"]);
  });
  it("rejects an empty topic", async () => {
    const { d } = deps();
    expect((await generateCarousel(d, { source: "tema", topic: "  ", style: "editorial", slides: 6 })).status).toBe(400);
  });
});

describe("requestCampaign", () => {
  it("foreign product → 404 without queuing", async () => {
    const { d, calls } = deps();
    const r = await requestCampaign(d, { productId: "ajeno", goal: "lanzamiento", days: 14 });
    expect(r.status).toBe(404);
    expect(calls).toEqual([]);
  });
  it("invalid days → 400", async () => {
    const { d } = deps();
    expect((await requestCampaign(d, { productId: "p1", goal: "lanzamiento", days: 10 as any })).status).toBe(400);
  });
  it("queues a background job instead of calling the AI in the request", async () => {
    const { d, calls } = deps();
    const r = await requestCampaign(d, { productId: "p1", goal: "promocion", days: 30 });
    expect(r).toEqual({ status: 200, body: { id: "camp1" } });
    expect(calls).toEqual(["request_campaign"]);
  });
  it("out of credits → 429", async () => {
    const { d } = deps({ requestCampaign: vi.fn(async () => { throw new Error("Llegaste al límite de generaciones de hoy. Vuelve mañana."); }) });
    expect((await requestCampaign(d, { productId: "p1", goal: "promocion", days: 7 })).status).toBe(429);
  });
  it("non-string topic → 400, not 500", async () => {
    const { d } = deps();
    expect((await generateCarousel(d, { source: "tema", topic: 42 as any, style: "editorial", slides: 6 })).status).toBe(400);
  });
});
