import { it, expect } from "vitest";
import { fitFontSize } from "../lib/slide-fit";
it("shrinks long text and never below 60% of base", () => {
  expect(fitFontSize("Corto", 96, 40)).toBe(96);
  const long = fitFontSize("x".repeat(200), 96, 40);
  expect(long).toBeLessThan(96);
  expect(fitFontSize("x".repeat(5000), 96, 40)).toBe(Math.round(96 * 0.6));
});
