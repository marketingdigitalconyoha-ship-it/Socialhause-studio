import { describe, it, expect } from "vitest";
import { validateBrand, validateMusic, FONTS } from "../lib/validation";

const ok = { primary_color: "#e6007e", text_color: "#ffffff", font: "Montserrat", handle: "@sh", tone: "cercano", audience: "mujeres" };

describe("brand kit", () => {
  it("accepts a valid kit", () => expect(validateBrand(ok)).toBeNull());
  it("rejects invalid hex", () => expect(validateBrand({ ...ok, primary_color: "rosa" })).toMatch(/color/i));
  it("rejects fonts outside the list", () => expect(validateBrand({ ...ok, font: "Comic Sans" })).toMatch(/tipograf/i));
  it("offers 12 fonts", () => expect(FONTS).toHaveLength(12));
  it("rejects a logo over 2 MB or not PNG/SVG", () => {
    expect(validateBrand(ok, { type: "image/jpeg", size: 1000 })).toMatch(/PNG o SVG/);
    expect(validateBrand(ok, { type: "image/png", size: 3 * 1024 * 1024 })).toMatch(/2 MB/);
  });
});

describe("music", () => {
  it("rejects music without rights", () => expect(validateMusic({ name: "x.mp3", type: "audio/mpeg", size: 1000 }, false)).toMatch(/derechos/));
  it("rejects non-mp3 or >20 MB", () => {
    expect(validateMusic({ name: "x.wav", type: "audio/wav", size: 1000 }, true)).toMatch(/MP3/);
    expect(validateMusic({ name: "x.mp3", type: "audio/mpeg", size: 21 * 1024 * 1024 }, true)).toMatch(/20 MB/);
  });
  it("accepts a valid track", () => expect(validateMusic({ name: "x.mp3", type: "audio/mpeg", size: 1000 }, true)).toBeNull());
});
