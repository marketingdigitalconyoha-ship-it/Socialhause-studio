import { describe, it, expect } from "vitest";
import { validateProduct, validatePhoto } from "../lib/commerce";

const ok = { name: "Mentoría", price: 197, currency: "USD", description: "", benefits: ["Claridad"], audience: "", buy_url: "https://pay.hotmart.com/x", promotion: "", photos: [] as string[] };

describe("validateProduct", () => {
  it("accepts a valid product", () => expect(validateProduct(ok)).toBeNull());
  it("rejects negative price", () => expect(validateProduct({ ...ok, price: -1 })).toMatch(/precio/i));
  it("rejects a non-https link", () => expect(validateProduct({ ...ok, buy_url: "http://x.com" })).toMatch(/https/));
  it("rejects 9 photos", () => expect(validateProduct({ ...ok, photos: Array(9).fill("a") })).toMatch(/8 fotos/));
  it("rejects an empty name", () => expect(validateProduct({ ...ok, name: " " })).toMatch(/nombre/i));
});
describe("validatePhoto", () => {
  it("accepts jpg/png/webp up to 5 MB", () => expect(validatePhoto({ type: "image/webp", size: 1000 })).toBeNull());
  it("rejects other types and big files", () => {
    expect(validatePhoto({ type: "image/gif", size: 1000 })).toMatch(/JPG/);
    expect(validatePhoto({ type: "image/png", size: 6 * 1024 * 1024 })).toMatch(/5 MB/);
  });
});
