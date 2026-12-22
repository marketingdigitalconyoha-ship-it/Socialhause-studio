/** Font size that keeps text inside the slide: shrinks with length, never below 60 % of the base. */
export function fitFontSize(text: string, base: number, boxChars: number): number {
  const len = text.trim().length;
  if (len <= boxChars) return base;
  const scaled = base * Math.sqrt(boxChars / len);
  return Math.round(Math.max(base * 0.6, scaled));
}
