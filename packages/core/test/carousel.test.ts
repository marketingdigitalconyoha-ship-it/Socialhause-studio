import { describe, it, expect } from "vitest";
import { validateCarousel, carouselPrompt, CAROUSEL_STYLES } from "../src/web";

const slide = (kind: string, i: number) => ({ kind, title: `T${i}`, body: `B${i}`, bullets: [] });
const draft = (kinds: string[]) => ({ title: "X", slides: kinds.map(slide), caption: "c", hashtags: ["#a"] });

describe("validateCarousel", () => {
  it("trims 12 slides to 10 and keeps the CTA last", () => {
    const kinds = ["portada", ...Array(5).fill("contenido"), "cta", ...Array(5).fill("consejo")];
    const r = validateCarousel(draft(kinds));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.slides).toHaveLength(10);
      expect(r.value.slides[0].kind).toBe("portada");
      expect(r.value.slides.at(-1)!.kind).toBe("cta");
      expect(r.value.slides.filter((s) => s.kind === "cta")).toHaveLength(1);
    }
  });
  it("rejects fewer than 5 slides", () => {
    expect(validateCarousel(draft(["portada", "contenido", "cta"])).ok).toBe(false);
  });
  it("adds a CTA when missing", () => {
    const r = validateCarousel(draft(["portada", "contenido", "contenido", "consejo", "consejo"]));
    expect(r.ok && r.value.slides.at(-1)!.kind).toBe("cta");
  });
});

describe("carousel testimonials", () => {
  it("flags a carousel that contains an invented quote", () => {
    const d = draft(["portada", "contenido", "contenido", "consejo", "cta"]);
    d.slides[2].body = '"Este programa me cambió la vida" — Mariana, clienta';
    const r = validateCarousel(d);
    expect(r.ok && r.value.needs_real_testimonial).toBe(true);
    const clean = validateCarousel(draft(["portada", "contenido", "contenido", "consejo", "cta"]));
    expect(clean.ok && clean.value.needs_real_testimonial).toBe(false);
  });
});

describe("styles and prompt", () => {
  it("defines the 7 styles", () => {
    expect(CAROUSEL_STYLES.map((s) => s.label)).toEqual(["Minimalista", "Editorial", "Beauty aesthetic", "Luxury", "Educativo", "Motivacional", "Comercial"]);
  });
  it("prompt asks for the exact slide count and forbids invented data", () => {
    const p = carouselPrompt({ source: { kind: "tema", text: "Cómo cobrar UGC" }, style: "editorial", slides: 7, brand: { tone: "cercano", audience: "creadoras", handle: "@sh" } });
    expect(p.user).toContain("Cómo cobrar UGC");
    expect(p.system).toMatch(/exactamente 7 diapositivas/);
    expect(p.system).toMatch(/no inventes/i);
  });
});
