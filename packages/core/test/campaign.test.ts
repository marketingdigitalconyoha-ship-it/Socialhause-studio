import { describe, it, expect } from "vitest";
import { validateCampaign, campaignPrompt } from "../src/web";

const piece = (day: number, type: string, over: object = {}) => ({ day, type, format: "reel", platform: "Instagram", title: `P${day}`, hook: "h", script: "s", caption: "c", hashtags: ["#x"], cta: "Compra", ...over });
const base = (pieces: any[]) => ({ summary: "Plan", pieces, emails: [{ day: 1, subject: "Hola", body: "..." }] });
const mixed = [piece(1, "educativo"), piece(2, "conexion"), piece(3, "venta"), piece(4, "educativo"), piece(5, "conexion"), piece(6, "venta")];

describe("validateCampaign", () => {
  it("accepts a balanced plan", () => expect(validateCampaign(base(mixed), 7).ok).toBe(true));
  it("rejects a plan without venta", () => {
    const r = validateCampaign(base(mixed.map((p) => ({ ...p, type: p.type === "venta" ? "educativo" : p.type }))), 7);
    expect(r.ok).toBe(false);
  });
  it("rejects one type above 60%", () => {
    const pcs = [piece(1, "venta"), piece(2, "venta"), piece(3, "venta"), piece(4, "venta"), piece(5, "venta"), piece(6, "venta"), piece(6, "venta"), piece(7, "educativo"), piece(7, "conexion"), piece(5, "educativo")];
    expect(validateCampaign(base(pcs), 7).ok).toBe(false);
  });
  it("rejects a day outside the duration", () => {
    expect(validateCampaign(base([...mixed, piece(20, "venta")]), 14).ok).toBe(false);
  });
  it("flags testimonial pieces as needing a real testimonial", () => {
    const r = validateCampaign(base([...mixed, piece(7, "venta", { title: "Testimonio de clienta", script: "“Me cambió la vida” — Ana" })]), 7);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.pieces.at(-1)!.needs_real_testimonial).toBe(true);
  });
});

describe("invented testimonials anywhere", () => {
  it("flags a quote in the caption or hook", () => {
    const r = validateCampaign(base([...mixed, piece(7, "venta", { title: "Oferta", caption: '"Me cambió la vida por completo" — Ana' })]), 7);
    expect(r.ok && r.value.pieces.at(-1)!.needs_real_testimonial).toBe(true);
    const r2 = validateCampaign(base([...mixed, piece(7, "venta", { title: "Oferta", hook: "«Nunca pensé vender tanto», dice Laura" })]), 7);
    expect(r2.ok && r2.value.pieces.at(-1)!.needs_real_testimonial).toBe(true);
  });
  it("flags emails with invented quotes", () => {
    const d = { ...base(mixed), emails: [{ day: 2, subject: "Mira esto", body: 'Mi clienta Sofía escribió: "gracias a ti dupliqué mis ventas"' }] };
    const r = validateCampaign(d, 7);
    expect(r.ok && r.value.emails[0].needs_real_testimonial).toBe(true);
  });
  it("does not flag ordinary copy", () => {
    const r = validateCampaign(base(mixed), 7);
    expect(r.ok && r.value.pieces.every((p) => !p.needs_real_testimonial)).toBe(true);
  });
});

describe("campaignPrompt", () => {
  it("includes product price, link and promotion verbatim and forbids invented testimonials", () => {
    const p = campaignPrompt({
      product: { name: "Mentoría Magnética", price: 197, currency: "USD", description: "8 semanas", benefits: ["Claridad"], audience: "mujeres", buy_url: "https://pay.hotmart.com/x", promotion: "20% hasta el 31" },
      goal: "lanzamiento",
      days: 14,
      brand: { tone: "cercano", audience: "mujeres", handle: "@sh" },
    });
    expect(p.user).toContain("197");
    expect(p.user).toContain("https://pay.hotmart.com/x");
    expect(p.user).toContain("20% hasta el 31");
    expect(p.system).toMatch(/nunca inventes testimonios/i);
  });
});
