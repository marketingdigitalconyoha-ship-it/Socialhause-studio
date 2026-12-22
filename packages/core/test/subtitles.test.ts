import { describe, it, expect } from "vitest";
import { buildAss, hexToAss, type Word } from "../src/index";

const words: Word[] = ["esto", "nadie", "te", "lo", "dice", "{secreto}"].map((w, i) => ({ w, s: i * 0.5, e: i * 0.5 + 0.4 }));
const ass = buildAss({
  words,
  hook: "El secreto {real}",
  cta: "Sígueme",
  emphasis: ["nadie"],
  brand: { primary: "#E6007E", text: "#FFFFFF", font: "Montserrat" },
  durationSec: 20,
});
const dialogues = ass.split("\n").filter((l) => l.startsWith("Dialogue:"));

describe("buildAss", () => {
  it("has 1080x1920 canvas", () => {
    expect(ass).toContain("PlayResX: 1080");
    expect(ass).toContain("PlayResY: 1920");
  });
  it("converts hex to ASS BGR", () => expect(hexToAss("#E6007E")).toBe("&H007E00E6"));
  it("groups captions in at most 3 words", () => {
    const caps = dialogues.filter((l) => l.includes(",Caption,"));
    expect(caps.length).toBeGreaterThan(0);
    for (const c of caps) {
      const text = c.split(",").slice(9).join(",").replace(/\{[^}]*\}/g, "");
      expect(text.trim().split(/\s+/).length).toBeLessThanOrEqual(3);
    }
  });
  it("colors the active word with the brand primary", () => {
    expect(dialogues.some((l) => l.includes("\\c&H7E00E6&"))).toBe(true);
  });
  it("uppercases emphasis words", () => expect(ass).toContain("NADIE"));
  it("shows hook from 0 to 2.5s", () => {
    expect(dialogues.some((l) => l.includes("0:00:00.00,0:00:02.50,Hook"))).toBe(true);
  });
  it("shows CTA in last 3s", () => {
    expect(dialogues.some((l) => l.includes("0:00:17.00,0:00:20.00,Cta"))).toBe(true);
  });
  it("escapes braces", () => {
    expect(ass).not.toContain("{secreto}");
    expect(ass).not.toContain("{real}");
    expect(ass).toContain("\\{real\\}");
  });
});
