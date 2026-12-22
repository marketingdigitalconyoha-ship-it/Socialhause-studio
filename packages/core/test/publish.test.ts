import { describe, it, expect } from "vitest";
import { readiness, adaptCaption, AUTO } from "../src/web";
import { encrypt, decrypt } from "../src/secure";

const key = Buffer.alloc(32, 7).toString("base64");
const post = (over: object = {}) => ({ title: "3 hábitos", platforms: ["Instagram"], format: "reel", caption: "Hola", hashtags: ["#a"], ...over }) as any;
const acc = (platform: string, status = "conectada") => ({ platform, status });

describe("AUTO matrix", () => {
  it("never auto-publishes lives; TikTok video only; Pinterest images only", () => {
    for (const p of Object.keys(AUTO)) expect((AUTO as any)[p]).not.toContain("live");
    expect(AUTO.TikTok).toEqual(["reel", "short"]);
    expect(AUTO.Pinterest).toEqual(["post", "carrusel"]);
  });
});

describe("readiness", () => {
  it("ok when account connected, format supported and media present", () => {
    const r = readiness(post(), { accounts: [acc("Instagram")], media: { video: true, images: 0 } });
    expect(r).toEqual([{ platform: "Instagram", ok: true, reason: null }]);
  });
  it("explains each missing piece", () => {
    expect(readiness(post(), { accounts: [], media: { video: true, images: 0 } })[0].reason).toMatch(/Conecta/);
    expect(readiness(post(), { accounts: [acc("Instagram", "reconectar")], media: { video: true, images: 0 } })[0].reason).toMatch(/Vuelve a conectar/);
    expect(readiness(post({ platforms: ["TikTok"], format: "carrusel" }), { accounts: [acc("TikTok")], media: { video: false, images: 5 } })[0].reason).toMatch(/a mano/);
    expect(readiness(post(), { accounts: [acc("Instagram")], media: { video: false, images: 0 } })[0].reason).toMatch(/video/);
    expect(readiness(post({ format: "carrusel" }), { accounts: [acc("Instagram")], media: { video: false, images: 1 } })[0].reason).toMatch(/2/);
    expect(readiness(post({ format: "live" }), { accounts: [acc("Instagram")], media: { video: true, images: 0 } })[0].reason).toMatch(/a mano/);
  });
});

describe("adaptCaption", () => {
  it("Instagram keeps 30 hashtags max and 2200 chars", () => {
    const r = adaptCaption(post({ caption: "x".repeat(3000), hashtags: Array.from({ length: 40 }, (_, i) => `#h${i}`) }), "Instagram");
    expect(r.text.length).toBeLessThanOrEqual(2200);
    expect((r.text.match(/#h\d+/g) ?? []).length).toBeLessThanOrEqual(30);
  });
  it("YouTube gets a title of at most 100 chars, #Shorts and tags without #", () => {
    const r = adaptCaption(post({ title: "t".repeat(150), hashtags: ["#ugc", "#marca"] }), "YouTube");
    expect(r.title!.length).toBeLessThanOrEqual(100);
    expect(r.text).toContain("#Shorts");
    expect(r.tags).toEqual(["ugc", "marca"]);
  });
  it("Pinterest: title ≤100 and description ≤800", () => {
    const r = adaptCaption(post({ caption: "y".repeat(2000) }), "Pinterest");
    expect(r.title!.length).toBeLessThanOrEqual(100);
    expect(r.text.length).toBeLessThanOrEqual(800);
  });
  it("TikTok title ≤2200", () => expect(adaptCaption(post({ caption: "z".repeat(5000) }), "TikTok").text.length).toBeLessThanOrEqual(2200));
});

describe("secure", () => {
  it("round-trips and uses a fresh IV each time", () => {
    const a = encrypt("token-123", key);
    const b = encrypt("token-123", key);
    expect(a).not.toBe(b);
    expect(decrypt(a, key)).toBe("token-123");
  });
  it("rejects tampering and wrong keys", () => {
    const a = encrypt("token-123", key);
    const parts = a.split(":");
    parts[3] = Buffer.from("otro").toString("base64");
    expect(() => decrypt(parts.join(":"), key)).toThrow();
    expect(() => decrypt(a, Buffer.alloc(32, 8).toString("base64"))).toThrow();
  });
  it("refuses a key that is not 32 bytes", () => expect(() => encrypt("x", Buffer.alloc(16).toString("base64"))).toThrow(/32/));
});
