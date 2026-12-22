/** Font size that keeps text inside the slide: shrinks with length, never below 60 % of the base. */
export function fitFontSize(text: string, base: number, boxChars: number): number {
  const len = text.trim().length;
  if (len <= boxChars) return base;
  const scaled = base * Math.sqrt(boxChars / len);
  return Math.round(Math.max(base * 0.6, scaled));
}

/**
 * Finds the largest scale (≤ 1) at which the measured content height fits the available height.
 * `measure(scale)` returns the content height in px at that scale.
 */
export function shrinkToFit(measure: (scale: number) => number, available: number, min = 0.45, step = 0.05): { scale: number; fits: boolean } {
  let scale = 1;
  while (measure(scale) > available) {
    const next = Math.round((scale - step) * 100) / 100;
    if (next < min) return { scale: min, fits: false };
    scale = next;
  }
  return { scale, fits: true };
}
