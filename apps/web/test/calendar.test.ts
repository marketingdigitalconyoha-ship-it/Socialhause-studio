import { describe, it, expect, vi } from "vitest";
import { monthGrid, weekDays, fromOutput, fromCarousel, organize, addCampaign, sameInstant, dropPatch, type CalDeps } from "../lib/calendar";

describe("grids", () => {
  it("month grid starts on Monday and covers the month", () => {
    const g = monthGrid(2027, 1); // February 2027 (month index 1)
    expect(g[0][0]).toBe("2027-02-01"); // Feb 1 2027 is a Monday
    expect(g.flat()).toContain("2027-02-28");
    expect(g.every((w) => w.length === 7)).toBe(true);
  });
  it("week days run Monday to Sunday", () => {
    expect(weekDays("2027-01-14")).toEqual(["2027-01-11", "2027-01-12", "2027-01-13", "2027-01-14", "2027-01-15", "2027-01-16", "2027-01-17"]);
  });
});

describe("from content", () => {
  it("approved video → aprobada reel linked to the output", () => {
    expect(fromOutput({ id: "o1", approach: 3, plan: { hook: "3 consejos", cta: "Guárdalo" } })).toMatchObject({ format: "reel", status: "aprobada", output_id: "o1", title: "3 consejos" });
  });
  it("carousel status maps to aprobada or en_edicion", () => {
    expect(fromCarousel({ id: "c1", title: "T", status: "aprobado", caption: "c", hashtags: ["#a"] })).toMatchObject({ status: "aprobada", format: "carrusel", carousel_id: "c1" });
    expect(fromCarousel({ id: "c1", title: "T", status: "borrador", caption: "", hashtags: [] }).status).toBe("en_edicion");
  });
});

const now = new Date("2027-01-11T12:00:00Z");
function deps(over: Partial<CalDeps> = {}) {
  const saved: any[] = [];
  const d: CalDeps = {
    now: () => now,
    loadSettings: async () => ({ timezone: "America/Santo_Domingo", slots: { Instagram: ["12:00", "19:00"] }, max_per_day: 2 }),
    loadUnscheduled: async () => [
      { id: "a", platforms: ["Instagram"], format: "reel", status: "aprobada", type: null, campaign_id: null, campaign_day: null },
      { id: "b", platforms: ["Instagram"], format: "post", status: "borrador", type: null, campaign_id: null, campaign_day: null },
    ],
    loadScheduled: async () => [],
    saveSchedule: vi.fn(async (u) => { saved.push(...u); }),
    loadCampaign: async (id) => (id === "camp" ? { id, status: "listo", plan: { pieces: [{ day: 1, platform: "Instagram", format: "reel", title: "A", type: "venta", hook: "", script: "", caption: "", hashtags: [], cta: "", needs_real_testimonial: false }] } } : null),
    campaignAlreadyAdded: async () => false,
    insertPosts: vi.fn(async (rows) => rows.length),
    ...over,
  };
  return { d, saved };
}

describe("organize", () => {
  it("places unscheduled posts and promotes approved ones to programada", async () => {
    const { d, saved } = deps();
    const r = await organize(d, { from: "2027-01-11", to: "2027-01-17" });
    expect(r.status).toBe(200);
    expect(saved.find((u) => u.id === "a")).toMatchObject({ status: "programada" });
    expect(saved.find((u) => u.id === "b")).toMatchObject({ status: "borrador" });
    expect(saved.every((u) => new Date(u.scheduled_at) > now)).toBe(true);
  });
  it("rejects ranges longer than 62 days or reversed", async () => {
    const { d } = deps();
    expect((await organize(d, { from: "2027-01-11", to: "2027-06-01" })).status).toBe(400);
    expect((await organize(d, { from: "2027-01-17", to: "2027-01-11" })).status).toBe(400);
  });
  it("reports posts that did not fit", async () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ id: `p${i}`, platforms: ["Instagram"], format: "post", status: "borrador", type: null, campaign_id: null, campaign_day: null }));
    const { d } = deps({ loadUnscheduled: async () => many });
    const r = await organize(d, { from: "2027-01-11", to: "2027-01-12" });
    expect((r.body as any).unplaced).toBeGreaterThan(0);
  });
});

describe("addCampaign", () => {
  it("adds pieces as borrador posts", async () => {
    const { d } = deps();
    const r = await addCampaign(d, { campaignId: "camp", start: "2027-01-12" });
    expect(r).toEqual({ status: 200, body: { added: 1 } });
    expect((d.insertPosts as any).mock.calls[0][0][0]).toMatchObject({ status: "borrador", campaign_id: "camp" });
  });
  it("foreign or missing campaign → 404; already added → 409", async () => {
    const { d } = deps();
    expect((await addCampaign(d, { campaignId: "ajena", start: "2027-01-12" })).status).toBe(404);
    const { d: d2 } = deps({ campaignAlreadyAdded: async () => true });
    expect((await addCampaign(d2, { campaignId: "camp", start: "2027-01-12" })).status).toBe(409);
  });
  it("rejects an invalid start date", async () => {
    const { d } = deps();
    expect((await addCampaign(d, { campaignId: "camp", start: "mañana" })).status).toBe(400);
  });
});

describe("review fixes", () => {
  it("compares instants, not strings", () => {
    expect(sameInstant("2027-01-15T23:00:00+00:00", "2027-01-15T23:00:00.000Z")).toBe(true);
    expect(sameInstant(null, null)).toBe(true);
    expect(sameInstant("2027-01-15T23:00:00Z", null)).toBe(false);
  });
  it("dropping an approved post schedules it", () => {
    expect(dropPatch({ status: "aprobada" }, "2027-01-15T23:00:00.000Z")).toEqual({ scheduled_at: "2027-01-15T23:00:00.000Z", status: "programada" });
    expect(dropPatch({ status: "borrador" }, "2027-01-15T23:00:00.000Z")).toEqual({ scheduled_at: "2027-01-15T23:00:00.000Z" });
  });
  it("rejects a campaign start date in the past", async () => {
    const { d } = deps();
    expect((await addCampaign(d, { campaignId: "camp", start: "2027-01-01" })).status).toBe(400);
  });
  it("passes existing scheduled posts so campaign pieces avoid them", async () => {
    const loadScheduled = vi.fn(async () => [{ platforms: ["Instagram"], scheduled_at: "2027-01-12T16:00:00Z" }]);
    const { d } = deps({ loadScheduled });
    await addCampaign(d, { campaignId: "camp", start: "2027-01-12" });
    expect(loadScheduled).toHaveBeenCalled();
    expect((d.insertPosts as any).mock.calls[0][0][0].scheduled_at).not.toBe("2027-01-12T16:00:00.000Z");
  });
});
