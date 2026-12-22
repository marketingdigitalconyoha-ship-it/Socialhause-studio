import { describe, it, expect } from "vitest";
import { validatePlan, APPROACHES } from "../src/index";

const sources = [
  { index: 0, duration: 120 },
  { index: 1, duration: 60 },
];
const base = (over: object = {}) => ({
  approach: 1,
  segments: [
    { source: 0, start: 10, end: 30 },
    { source: 1, start: 5, end: 20 },
  ],
  hook: "Esto nadie te lo dice",
  cta: "Sígueme para más",
  emphasis: ["nadie"],
  ...over,
});

describe("validatePlan", () => {
  it("accepts valid plan", () => {
    const r = validatePlan(base(), sources);
    expect(r.ok).toBe(true);
  });
  it("rejects unknown source", () => {
    const r = validatePlan(base({ segments: [{ source: 5, start: 0, end: 35 }] }), sources);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/source 5/);
  });
  it("clamps end beyond duration", () => {
    const r = validatePlan(base({ segments: [{ source: 1, start: 20, end: 90 }] }), sources);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.plan.segments[0].end).toBe(60);
  });
  it("drops <0.4s segments", () => {
    const r = validatePlan(
      base({ segments: [{ source: 0, start: 0, end: 0.2 }, { source: 0, start: 10, end: 45 }] }),
      sources,
    );
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.plan.segments).toHaveLength(1);
  });
  it("rejects total below range", () => {
    const r = validatePlan(base({ segments: [{ source: 0, start: 0, end: 10 }] }), sources);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/duración/);
  });
  it("rejects malformed input", () => {
    expect(validatePlan({ approach: 9 }, sources).ok).toBe(false);
  });
  it("defines six approaches with exact labels", () => {
    expect(APPROACHES.map((a) => a.label)).toEqual([
      "Gancho + educativo",
      "Storytelling",
      "Consejos rápidos",
      "Comercial",
      "Frases destacadas",
      "Viral",
    ]);
  });
});
