import { describe, it, expect } from "vitest";
import { summarize, validateInsights, numbersIn, allowedNumbers, MIN_POSTS_FOR_AI, type AnalyticsInput } from "../src/web";

const now = new Date("2027-01-31T12:00:00Z");
const day = (d: number) => `2027-01-${String(d).padStart(2, "0")}`;
const pub = (id: string, platform: string, format: string, d: number, type: string | null = null) => ({ id, platform, format, type, title: `Post ${id}`, hook: `Gancho ${id}`, published_at: `${day(d)}T15:00:00Z`, scheduled_at: `${day(d)}T15:00:00Z` });
const snap = (publication_id: string, d: number, m: Partial<Record<string, number | null>>) => ({ publication_id, day: day(d), views: null, reach: null, likes: null, comments: null, shares: null, saves: null, ...m });

const input = (): AnalyticsInput => ({
  now,
  days: 30,
  tz: "America/Santo_Domingo",
  outputs: [{ status: "listo", updated_at: `${day(5)}T00:00:00Z` }, { status: "aprobado", updated_at: `${day(6)}T00:00:00Z` }, { status: "error", updated_at: `${day(6)}T00:00:00Z` }],
  publications: [pub("a", "Instagram", "reel", 10, "educativo"), pub("b", "TikTok", "reel", 12, "venta"), pub("c", "Instagram", "carrusel", 15, "conexion"), pub("d", "YouTube", "short", 20)],
  snapshots: [
    snap("a", 11, { views: 1000, reach: 800, likes: 50, comments: 5, shares: 5, saves: 10 }),
    snap("a", 13, { views: 1500, reach: 1100, likes: 70, comments: 8, shares: 7, saves: 15 }),
    snap("b", 13, { views: 3000, likes: 200, comments: 20, shares: 30 }),
    snap("c", 16, { reach: 500, likes: 40, comments: 4, saves: 30 }),
    snap("d", 21, {}),
  ],
  accountStats: [
    { platform: "Instagram", day: day(2), followers: 1000 },
    { platform: "Instagram", day: day(30), followers: 1150 },
    { platform: "TikTok", day: day(10), followers: 500 },
    { platform: "TikTok", day: day(29), followers: 480 },
  ],
  clicks: [{ day: day(14), clicks: 12 }, { day: day(20), clicks: 8 }],
  sales: [{ status: "approved", amount: 197, currency: "USD", occurred_at: `${day(14)}T00:00:00Z` }, { status: "refunded", amount: 197, currency: "USD", occurred_at: `${day(15)}T00:00:00Z` }],
});

describe("summarize", () => {
  const s = summarize(input());
  it("counts created and published videos", () => {
    expect(s.kpis.videosCreated).toBe(2);
    expect(s.kpis.videosPublished).toBe(3); // reels and shorts only
  });
  it("uses the latest snapshot per publication and ignores missing metrics", () => {
    expect(s.kpis.views).toBe(4500); // 1500 + 3000, c and d have no views
    expect(s.kpis.reach).toBe(1600); // 1100 + 500
    expect(s.kpis.interactions).toBe(70 + 8 + 7 + 15 + 200 + 20 + 30 + 40 + 4 + 30);
  });
  it("new followers per platform from first to last snapshot; a drop counts as negative, gaps don't break it", () => {
    expect(s.followers.byPlatform).toEqual({ Instagram: 150, TikTok: -20 });
    expect(s.kpis.newFollowers).toBe(130);
  });
  it("clicks and approved sales only", () => {
    expect(s.kpis.clicks).toBe(20);
    expect(s.kpis.sales).toBe(1);
    expect(s.kpis.revenue).toEqual({ USD: 197 });
  });
  it("daily views come from snapshot deltas", () => {
    const d13 = s.daily.find((x) => x.day === day(13))!;
    expect(d13.views).toBe(500 + 3000);
  });
  it("breakdowns by format and type use engagement rate", () => {
    expect(s.byFormat.find((x) => x.key === "reel")!.posts).toBe(2);
    expect(s.byType.find((x) => x.key === "venta")!.views).toBe(3000);
  });
  it("top posts by engagement exclude posts without data", () => {
    expect(s.top.map((t) => t.id)).not.toContain("d");
    expect(s.top[0].id).toBe("c"); // 74 interactions / 500 reach
    expect(s.postsWithMetrics).toBe(3);
  });
  it("reports null, not zero, when nothing is measured", () => {
    const e = summarize({ ...input(), snapshots: [] });
    expect(e.kpis.views).toBeNull();
    expect(e.kpis.reach).toBeNull();
  });
  it("needs 5 posts with metrics for AI", () => expect(MIN_POSTS_FOR_AI).toBe(5));
});

describe("grounded insights", () => {
  const s = summarize(input());
  const allowed = allowedNumbers(s);
  const ok = {
    summary: "Tus reels educativos rinden mejor.",
    recommendations: [1, 2, 3].map((i) => ({ title: `R${i}`, why: "El carrusel tuvo 74 interacciones con 500 de alcance.", action: "Haz más carruseles", format: "carrusel", platform: "Instagram", type: "conexion", hooks: ["a", "b", "c"] })),
    stop_doing: ["Publicar sin gancho"],
  };
  it("extracts numbers from Spanish text", () => expect(numbersIn("Subió 14,8 % y llegó a 1.500 vistas en 3 días")).toEqual([14.8, 1500, 3]));
  it("accepts recommendations that cite real numbers", () => expect(validateInsights(ok, allowed).ok).toBe(true));
  it("rejects an invented number", () => {
    const bad = { ...ok, recommendations: [{ ...ok.recommendations[0], why: "Tus videos tuvieron 98.000 vistas." }, ...ok.recommendations.slice(1)] };
    const r = validateInsights(bad, allowed);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/98000/);
  });
  it("needs 3 to 5 recommendations", () => expect(validateInsights({ ...ok, recommendations: ok.recommendations.slice(0, 2) }, allowed).ok).toBe(false));
});

describe("validateInsights — review fixes", () => {
  const base = (over: any = {}) => ({ summary: "ok", recommendations: [1, 2, 3].map(() => ({ title: "R", why: "w", action: "a", format: "reel", platform: "Instagram", type: null, hooks: ["a"] })), stop_doing: ["x"], ...over });
  it("a small invented percentage is rejected (≤31 exemption no longer covers %)", () => {
    expect(validateInsights(base({ summary: "Creció un 25 % el alcance" }), [500]).ok).toBe(false);
  });
  it("titles and hooks are checked too", () => {
    const b = base();
    b.recommendations[0].title = "Tus reels tienen 4.500 vistas más";
    expect(validateInsights(b, [500]).ok).toBe(false);
  });
  it("years and plain small counts are fine", () => {
    expect(validateInsights(base({ summary: "En 2027 publica 3 reels por semana" }), [500]).ok).toBe(true);
  });
  it("'1,5 mil' means 1500", () => {
    expect(numbersIn("llegó a 1,5 mil vistas")).toEqual([1500]);
    expect(validateInsights(base({ summary: "llegó a 1,5 mil vistas" }), [1500]).ok).toBe(true);
  });
});
