import { describe, it, expect, vi } from "vitest";
import { authorizeUrl, exchangeCode, refreshTokens, signState, verifyState, PROVIDERS } from "../src/oauth";

const env = {
  siteUrl: "https://studio.example.com",
  META_APP_ID: "meta-id", META_APP_SECRET: "meta-secret",
  INSTAGRAM_APP_ID: "ig-id", INSTAGRAM_APP_SECRET: "ig-secret",
  TIKTOK_CLIENT_KEY: "tt-key", TIKTOK_CLIENT_SECRET: "tt-secret",
  GOOGLE_CLIENT_ID: "g-id", GOOGLE_CLIENT_SECRET: "g-secret",
  PINTEREST_APP_ID: "pin-id", PINTEREST_APP_SECRET: "pin-secret",
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
const secret = "s".repeat(32);

describe("state", () => {
  const now = 1_800_000_000_000;
  const st = signState({ uid: "u1", platform: "TikTok", nonce: "n1" }, secret, now);
  it("verifies a good state", () => expect(verifyState(st, secret, { uid: "u1", platform: "TikTok", nonce: "n1" }, now + 1000)).toBeNull());
  it("rejects tampering, other users, other platforms, wrong nonce and expiry", () => {
    expect(verifyState(st.replace(/.$/, (c) => (c === "A" ? "B" : "A")), secret, { uid: "u1", platform: "TikTok", nonce: "n1" }, now)).toMatch(/válid/);
    expect(verifyState(st, secret, { uid: "u2", platform: "TikTok", nonce: "n1" }, now)).toMatch(/otra/);
    expect(verifyState(st, secret, { uid: "u1", platform: "YouTube", nonce: "n1" }, now)).toMatch(/red/);
    expect(verifyState(st, secret, { uid: "u1", platform: "TikTok", nonce: "n2" }, now)).toMatch(/navegador/);
    expect(verifyState(st, secret, { uid: "u1", platform: "TikTok", nonce: "n1" }, now + 11 * 60_000)).toMatch(/venci/);
  });
});

describe("authorizeUrl", () => {
  it.each(Object.keys(PROVIDERS))("%s carries client id, redirect, scopes and state", (p) => {
    const u = new URL(authorizeUrl(p as any, "STATE", env));
    expect(u.searchParams.get("state")).toBe("STATE");
    expect(u.searchParams.get("redirect_uri")).toBe(`https://studio.example.com/api/social/${p.toLowerCase()}/callback`);
    expect(u.searchParams.get("client_id") ?? u.searchParams.get("client_key")).toBeTruthy();
    expect(u.searchParams.get("scope")).toBeTruthy();
  });
  it("Google asks for offline access", () => {
    const u = new URL(authorizeUrl("YouTube", "S", env));
    expect(u.searchParams.get("access_type")).toBe("offline");
    expect(u.searchParams.get("scope")).toContain("youtube.upload");
  });
});

describe("exchangeCode", () => {
  it("Instagram trades for a long-lived token and reads the profile", async () => {
    const fetchFn = vi.fn()
      .mockResolvedValueOnce(json({ access_token: "short", user_id: 17 }))
      .mockResolvedValueOnce(json({ access_token: "long", expires_in: 5184000 }))
      .mockResolvedValueOnce(json({ user_id: "1784", username: "mimarca", name: "Mi Marca", profile_picture_url: "https://x/p.jpg", account_type: "BUSINESS" }));
    const r = await exchangeCode("Instagram", "CODE", env, fetchFn as any, 1_800_000_000_000);
    expect(r).toMatchObject({ externalId: "1784", handle: "@mimarca", accessToken: "long", refreshToken: null });
    expect(r.expiresAt).toBe(new Date(1_800_000_000_000 + 5184000 * 1000).toISOString());
  });
  it("Facebook stores the page token, not the user token", async () => {
    const fetchFn = vi.fn()
      .mockResolvedValueOnce(json({ access_token: "user-short" }))
      .mockResolvedValueOnce(json({ access_token: "user-long", expires_in: 5000000 }))
      .mockResolvedValueOnce(json({ data: [{ id: "page1", name: "Mi Página", access_token: "page-token", picture: { data: { url: "https://x/a.jpg" } } }] }));
    const r = await exchangeCode("Facebook", "CODE", env, fetchFn as any);
    expect(r).toMatchObject({ externalId: "page1", name: "Mi Página", accessToken: "page-token" });
  });
  it("Facebook without pages explains it", async () => {
    const fetchFn = vi.fn().mockResolvedValueOnce(json({ access_token: "a" })).mockResolvedValueOnce(json({ access_token: "b" })).mockResolvedValueOnce(json({ data: [] }));
    await expect(exchangeCode("Facebook", "CODE", env, fetchFn as any)).rejects.toThrow(/página/);
  });
  it("TikTok keeps refresh token and open_id", async () => {
    const fetchFn = vi.fn()
      .mockResolvedValueOnce(json({ access_token: "at", refresh_token: "rt", expires_in: 86400, open_id: "oid", scope: "user.info.basic,video.publish" }))
      .mockResolvedValueOnce(json({ data: { user: { open_id: "oid", display_name: "Mi Marca", username: "mimarca", avatar_url: "https://x/t.jpg" } }, error: { code: "ok" } }));
    const r = await exchangeCode("TikTok", "CODE", env, fetchFn as any);
    expect(r).toMatchObject({ externalId: "oid", accessToken: "at", refreshToken: "rt", handle: "@mimarca" });
  });
  it("YouTube needs a channel", async () => {
    const fetchFn = vi.fn().mockResolvedValueOnce(json({ access_token: "at", refresh_token: "rt", expires_in: 3600 })).mockResolvedValueOnce(json({ items: [] }));
    await expect(exchangeCode("YouTube", "CODE", env, fetchFn as any)).rejects.toThrow(/canal/);
  });
  it("Pinterest uses basic auth and keeps the first board as default", async () => {
    const fetchFn = vi.fn()
      .mockResolvedValueOnce(json({ access_token: "at", refresh_token: "rt", expires_in: 2592000 }))
      .mockResolvedValueOnce(json({ username: "mimarca", profile_image: "https://x/i.jpg" }))
      .mockResolvedValueOnce(json({ items: [{ id: "b1", name: "Ideas" }, { id: "b2", name: "Productos" }] }));
    const r = await exchangeCode("Pinterest", "CODE", env, fetchFn as any);
    expect((fetchFn.mock.calls[0] as any)[1].headers.Authorization).toBe(`Basic ${Buffer.from("pin-id:pin-secret").toString("base64")}`);
    expect(r.settings).toMatchObject({ board_id: "b1", boards: [{ id: "b1", name: "Ideas" }, { id: "b2", name: "Productos" }] });
  });
  it("turns a provider error into a readable message", async () => {
    const fetchFn = vi.fn().mockResolvedValueOnce(json({ error: "invalid_grant" }, 400));
    await expect(exchangeCode("YouTube", "CODE", env, fetchFn as any)).rejects.toThrow(/No pudimos conectar/);
  });
});

describe("refreshTokens", () => {
  it("TikTok refresh returns the new pair", async () => {
    const fetchFn = vi.fn().mockResolvedValueOnce(json({ access_token: "at2", refresh_token: "rt2", expires_in: 86400 }));
    expect(await refreshTokens("TikTok", { accessToken: "at", refreshToken: "rt" }, env, fetchFn as any, 0)).toMatchObject({ accessToken: "at2", refreshToken: "rt2" });
  });
  it("Facebook page tokens don't need refresh", async () => {
    expect(await refreshTokens("Facebook", { accessToken: "page", refreshToken: null }, env, vi.fn() as any)).toBeNull();
  });
  it("an invalid grant is reported as reconnect", async () => {
    const fetchFn = vi.fn().mockResolvedValueOnce(json({ error: "invalid_grant" }, 400));
    await expect(refreshTokens("YouTube", { accessToken: "a", refreshToken: "r" }, env, fetchFn as any)).rejects.toMatchObject({ reconnect: true });
  });
});
