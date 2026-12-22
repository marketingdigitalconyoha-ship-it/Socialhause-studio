import { it, expect } from "vitest";
import { fitFontSize, shrinkToFit } from "../lib/slide-fit";
it("shrinks long text and never below 60% of base", () => {
  expect(fitFontSize("Corto", 96, 40)).toBe(96);
  const long = fitFontSize("x".repeat(200), 96, 40);
  expect(long).toBeLessThan(96);
  expect(fitFontSize("x".repeat(5000), 96, 40)).toBe(Math.round(96 * 0.6));
});

it("shrinks by measurement until the content fits", () => {
  // content height is proportional to scale: 1600px at scale 1
  const r = shrinkToFit((s) => 1600 * s, 1000);
  expect(r.fits).toBe(true);
  expect(1600 * r.scale).toBeLessThanOrEqual(1000);
  expect(r.scale).toBeGreaterThan(0.55);
});
it("reports when even the smallest size does not fit", () => {
  const r = shrinkToFit((s) => 5000 * s, 1000);
  expect(r).toEqual({ scale: 0.45, fits: false });
});
it("keeps scale 1 when it already fits", () => expect(shrinkToFit(() => 500, 1000)).toEqual({ scale: 1, fits: true }));
