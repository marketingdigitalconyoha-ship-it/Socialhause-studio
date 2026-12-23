import { describe, it, expect, vi } from "vitest";
import { STATS, StatsError } from "../src/stats";
import { statsTick, type StatsDeps } from "../src/stats-loop";

const json = (body: unknown, status = 200) => () => Promise.resolve(new Response(JSON.stringify(body), { status }));
const ctx = (fetchFn: any, extra: Record<string, any> = {}) => ({ accessToken: "TOKEN123", externalId: "acct1", settings: {}, fetchFn, ...extra });

describe("stats adapters", () => {
  it("Instagram: reads media insights into views/reach/likes/comments/saves/shares", async () => {
    const f = vi.fn(json({ data: [
      { name: "views", values: [{ value: 1200 }] }, { name: "reach", values: [{ value: 900 }] },
      { name: "likes", values: [{ value: 80 }] }, { name: "comments", values: [{ value: 5 }] },
      { name: "saved", values: [{ value: 12 }] }, { name: "shares", values: [{ value: 3 }] },
    ] }));
    const r = await STATS.Instagram.posts(ctx(f), ["m1"]);
    expect(r.m1).toEqual({ views: 1200, reach: 900, likes: 80, comments: 5, saves: 12, shares: 3 });
    expect((f.mock.calls as any)[0][0]).toContain("/m1/insights");
  });

  it("Instagram: missing insights permission is a scope error, token never echoed", async () => {
    const f = vi.fn(json({ error: { code: 10, message: "(#10) Application does not have permission TOKEN123" } }, 400));
    const e = await STATS.Instagram.posts(ctx(f), ["m1"]).catch((x) => x);
    expect(e).toBeInstanceOf(StatsError);
    expect(e.kind).toBe("scope");
    expect(e.message).not.toContain("TOKEN123");
  });

  it("Instagram: a media that fails alone is skipped, others still count", async () => {
    let n = 0;
    const f = vi.fn(() => Promise.resolve(n++ === 0
      ? new Response(JSON.stringify({ error: { code: 100, message: "media not found" } }), { status: 400 })
      : new Response(JSON.stringify({ data: [{ name: "views", values: [{ value: 7 }] }] }))));
    const r = await STATS.Instagram.posts(ctx(f), ["gone", "m2"]);
    expect(r.gone).toBeUndefined();
    expect(r.m2.views).toBe(7);
    expect(r.m2.likes).toBeNull();
  });

  it("Instagram: a deleted media (code 100 saying 'missing permissions') is skipped, not a scope error", async () => {
    let n = 0;
    const f = vi.fn(() => Promise.resolve(n++ === 0
      ? new Response(JSON.stringify({ error: { code: 100, message: "Object with ID 'x' does not exist, cannot be loaded due to missing permissions" } }), { status: 400 })
      : new Response(JSON.stringify({ data: [{ name: "views", values: [{ value: 3 }] }] }))));
    const r = await STATS.Instagram.posts(ctx(f), ["gone", "m2"]);
    expect(r.m2.views).toBe(3);
  });

  it("Instagram account: followers_count", async () => {
    expect(await STATS.Instagram.account(ctx(vi.fn(json({ followers_count: 4200 }))))).toEqual({ followers: 4200 });
  });

  it("TikTok: video/query in batches of 20, skips non-numeric publish ids", async () => {
    const ids = Array.from({ length: 21 }, (_, i) => String(7000000000 + i));
    const f = vi.fn((url: string, init: any) => {
      const want = JSON.parse(init.body).filters.video_ids as string[];
      return Promise.resolve(new Response(JSON.stringify({ data: { videos: want.map((id) => ({ id, view_count: 10, like_count: 2, comment_count: 1, share_count: 0 })) }, error: { code: "ok" } })));
    });
    const r = await STATS.TikTok.posts(ctx(f), [...ids, "v_pub_abc"]);
    expect(f).toHaveBeenCalledTimes(2);
    expect(Object.keys(r)).toHaveLength(21);
    expect(r[ids[0]]).toEqual({ views: 10, reach: null, likes: 2, comments: 1, shares: 0, saves: null });
  });

  it("TikTok: scope_not_authorized → scope error", async () => {
    const f = vi.fn(json({ error: { code: "scope_not_authorized", message: "no" } }, 401));
    const e = await STATS.TikTok.account(ctx(f)).catch((x) => x);
    expect(e.kind).toBe("scope");
  });

  it("YouTube: statistics for up to 50 ids; hidden subscriber count is null", async () => {
    const f = vi.fn(json({ items: [{ id: "y1", statistics: { viewCount: "300", likeCount: "20", commentCount: "4" } }] }));
    const r = await STATS.YouTube.posts(ctx(f), ["y1"]);
    expect(r.y1).toEqual({ views: 300, reach: null, likes: 20, comments: 4, shares: null, saves: null });
    const a = await STATS.YouTube.account(ctx(vi.fn(json({ items: [{ statistics: { hiddenSubscriberCount: true, subscriberCount: "0" } }] }))));
    expect(a.followers).toBeNull();
  });

  it("Facebook: post insights + reactions/comments/shares", async () => {
    const f = vi.fn((url: string) => Promise.resolve(new Response(JSON.stringify(url.includes("/insights")
      ? { data: [{ name: "post_media_view", values: [{ value: 500 }] }, { name: "post_total_media_view_unique", values: [{ value: 410 }] }] }
      : { reactions: { summary: { total_count: 30 } }, comments: { summary: { total_count: 6 } }, shares: { count: 2 } }))));
    const r = await STATS.Facebook.posts(ctx(f), ["p1"]);
    expect(r.p1).toEqual({ views: 500, reach: 410, likes: 30, comments: 6, shares: 2, saves: null });
  });
});

function fakeDeps(over: Partial<StatsDeps> = {}) {
  const saved: any[] = [];
  const acct: any[] = [];
  const updates: any[] = [];
  const d: StatsDeps = {
    now: () => new Date("2027-01-15T12:00:00Z"),
    listAccounts: async () => [{ id: "a1", user_id: "u1", platform: "Instagram", external_id: "ig1", settings: {}, status: "conectada", expires_at: null }],
    getToken: async () => ({ accessToken: "t", refreshToken: null }),
    listPublications: async () => [{ id: "pub1", external_id: "m1", platform: "Instagram" }],
    saveSnapshots: async (rows) => void saved.push(...rows),
    saveAccountStat: async (row) => void acct.push(row),
    markStats: async (id, error, at) => void updates.push({ id, patch: { settings: { stats_error: error, stats_at: at } } }),
    adapters: {
      ...STATS,
      Instagram: { posts: async () => ({ m1: { views: 10, reach: 8, likes: 1, comments: 0, shares: 0, saves: 0 } }), account: async () => ({ followers: 99 }) },
    },
    ...over,
  };
  return { d, saved, acct, updates };
}

describe("statsTick", () => {
  it("stores today's snapshot per publication and the follower count, clears stats_error", async () => {
    const { d, saved, acct, updates } = fakeDeps();
    await statsTick(d);
    expect(saved).toEqual([{ publication_id: "pub1", user_id: "u1", platform: "Instagram", day: "2027-01-15", views: 10, reach: 8, likes: 1, comments: 0, shares: 0, saves: 0 }]);
    expect(acct).toEqual([{ account_id: "a1", user_id: "u1", platform: "Instagram", day: "2027-01-15", followers: 99 }]);
    expect(updates[0].patch.settings.stats_error).toBeNull();
  });

  it("a missing stats permission is recorded on the account but does NOT mark it reconectar (publishing keeps working)", async () => {
    const { d, updates } = fakeDeps({
      adapters: { ...STATS, Instagram: { posts: async () => { throw new StatsError("Falta permiso de estadísticas", "scope"); }, account: async () => ({ followers: 1 }) } },
    });
    await statsTick(d);
    const p = updates.at(-1).patch;
    expect(p.status).toBeUndefined();
    expect(p.settings.stats_error).toMatch(/permiso/);
  });

  it("one account failing does not stop the others", async () => {
    const accounts = [
      { id: "a1", user_id: "u1", platform: "Instagram", external_id: "x", settings: {}, status: "conectada", expires_at: null },
      { id: "a2", user_id: "u2", platform: "YouTube", external_id: "y", settings: {}, status: "conectada", expires_at: null },
    ];
    const { d, acct } = fakeDeps({
      listAccounts: async () => accounts as any,
      listPublications: async () => [],
      adapters: { ...STATS, Instagram: { posts: async () => ({}), account: async () => { throw new Error("boom"); } }, YouTube: { posts: async () => ({}), account: async () => ({ followers: 5 }) } },
    });
    await statsTick(d);
    expect(acct.map((a) => a.account_id)).toEqual(["a2"]);
  });
});
