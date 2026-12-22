import { describe, it, expect } from "vitest";
import { parseSilences, keepRanges, hasSpeech, type Word } from "../src/index";

const STDERR = `
[silencedetect @ 0x5581] silence_start: 0
[silencedetect @ 0x5581] silence_end: 1.2 | silence_duration: 1.2
size=N/A time=00:00:05.00
[silencedetect @ 0x5581] silence_start: 4.5
[silencedetect @ 0x5581] silence_end: 6.25 | silence_duration: 1.75
[silencedetect @ 0x5581] silence_start: 9.8
`;

const w = (list: [string, number, number][]): Word[] => list.map(([w, s, e]) => ({ w, s, e }));
const covered = (ranges: { s: number; e: number }[], t: number) => ranges.some((r) => t >= r.s && t <= r.e);

describe("parseSilences", () => {
  it("parses silencedetect stderr, open silence ends at Infinity", () => {
    expect(parseSilences(STDERR)).toEqual([
      { s: 0, e: 1.2 },
      { s: 4.5, e: 6.25 },
      { s: 9.8, e: Infinity },
    ]);
  });
});

describe("keepRanges", () => {
  it("removes long silence", () => {
    const words = w([["hola", 0.2, 0.6], ["chicas", 0.7, 1.1], ["hoy", 3.0, 3.3], ["aprendemos", 3.4, 4.0]]);
    const r = keepRanges(words, [{ s: 1.2, e: 2.9 }]);
    expect(covered(r, 2.0)).toBe(false);
    expect(covered(r, 0.4)).toBe(true);
    expect(covered(r, 3.6)).toBe(true);
  });
  it("removes filler between pauses", () => {
    const words = w([["hola", 0.0, 0.4], ["eh", 1.0, 1.3], ["hoy", 2.0, 2.4], ["vamos", 2.5, 2.9]]);
    const r = keepRanges(words, []);
    expect(covered(r, 1.15)).toBe(false);
    expect(covered(r, 2.2)).toBe(true);
  });
  it("keeps filler-like word inside fluent speech", () => {
    const words = w([["este", 0.0, 0.3], ["producto", 0.32, 0.8], ["es", 0.82, 0.95]]);
    const r = keepRanges(words, []);
    expect(covered(r, 0.15)).toBe(true);
  });
  it("keeps last retake", () => {
    const words = w([
      ["lo", 0.0, 0.2], ["más", 0.25, 0.4], ["importante", 0.45, 0.9], ["es", 0.95, 1.0],
      ["lo", 1.6, 1.8], ["más", 1.85, 2.0], ["importante", 2.05, 2.5], ["es", 2.55, 2.65], ["vender", 2.7, 3.1],
    ]);
    const r = keepRanges(words, []);
    expect(covered(r, 0.6)).toBe(false);
    expect(covered(r, 2.3)).toBe(true);
    expect(covered(r, 2.9)).toBe(true);
  });
});

describe("hasSpeech", () => {
  it("false for []", () => expect(hasSpeech([])).toBe(false));
  it("true for 5+ words", () => expect(hasSpeech(w([["a", 0, 1], ["b", 1, 2], ["c", 2, 3], ["d", 3, 4], ["e", 4, 5]]))).toBe(true));
});
