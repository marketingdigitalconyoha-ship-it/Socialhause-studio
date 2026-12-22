import { describe, it, expect } from "vitest";
import { compatible, canTransition, zonedToUtc, utcToZoned, schedule, campaignToPosts, DEFAULT_SLOTS, STATUSES } from "../src/web";

const SD = "America/Santo_Domingo";

describe("time zones", () => {
  it("19:00 in Santo Domingo is 23:00Z and back", () => {
    const d = zonedToUtc("2027-01-15", "19:00", SD);
    expect(d.toISOString()).toBe("2027-01-15T23:00:00.000Z");
    expect(utcToZoned(d, SD)).toMatchObject({ date: "2027-01-15", time: "19:00" });
  });
  it("handles DST in New York", () => {
    expect(zonedToUtc("2027-03-10", "12:00", "America/New_York").toISOString()).toBe("2027-03-10T17:00:00.000Z");
    expect(zonedToUtc("2027-03-20", "12:00", "America/New_York").toISOString()).toBe("2027-03-20T16:00:00.000Z");
  });
  it("crosses midnight correctly", () => {
    expect(utcToZoned(new Date("2027-01-16T02:30:00Z"), SD)).toMatchObject({ date: "2027-01-15", time: "22:30" });
  });
});

describe("rules", () => {
  it("defines the six statuses", () => expect(STATUSES).toEqual(["borrador", "en_edicion", "pendiente_aprobacion", "aprobada", "programada", "publicada"]));
  it("stories only on Instagram and Facebook", () => {
    expect(compatible("historia", ["Instagram", "Facebook"])).toBeNull();
    expect(compatible("historia", ["YouTube"])).toMatch(/historias/i);
    expect(compatible("carrusel", ["YouTube"])).toMatch(/YouTube/);
    expect(compatible("reel", [])).toMatch(/red/);
  });
  it("programada needs a date and an approval", () => {
    expect(canTransition("aprobada", "programada", { scheduled_at: null })).toMatch(/fecha/);
    expect(canTransition("borrador", "programada", { scheduled_at: "2027-01-01T00:00:00Z" })).toMatch(/aprob/i);
    expect(canTransition("aprobada", "programada", { scheduled_at: "2027-01-01T00:00:00Z" })).toBeNull();
    expect(canTransition("borrador", "en_edicion", { scheduled_at: null })).toBeNull();
  });
});

const now = new Date("2027-01-11T12:00:00Z"); // Monday 08:00 in Santo Domingo
const base = { from: "2027-01-11", to: "2027-01-17", tz: SD, slots: DEFAULT_SLOTS, maxPerDay: 2, now, taken: [] as { platform: string; at: Date }[] };

describe("schedule", () => {
  it("never stacks two posts in the same platform slot and respects max per day", () => {
    const posts = Array.from({ length: 10 }, (_, i) => ({ id: `p${i}`, platforms: ["Instagram"], format: "reel" }));
    const r = schedule({ ...base, posts });
    const keys = r.placed.map((p) => p.at.toISOString());
    expect(new Set(keys).size).toBe(keys.length);
    const perDay: Record<string, number> = {};
    r.placed.forEach((p) => { const d = utcToZoned(p.at, SD).date; perDay[d] = (perDay[d] ?? 0) + 1; });
    expect(Math.max(...Object.values(perDay))).toBeLessThanOrEqual(2);
  });
  it("reports what does not fit", () => {
    const posts = Array.from({ length: 20 }, (_, i) => ({ id: `p${i}`, platforms: ["YouTube"], format: "short" }));
    const r = schedule({ ...base, posts }); // 1 YouTube slot x 7 days
    expect(r.placed).toHaveLength(7);
    expect(r.unplaced).toHaveLength(13);
  });
  it("never schedules in the past and avoids taken slots", () => {
    const taken = [{ platform: "Instagram", at: zonedToUtc("2027-01-11", "12:00", SD) }];
    const r = schedule({ ...base, taken, posts: [{ id: "a", platforms: ["Instagram"], format: "post" }] });
    expect(r.placed[0].at.getTime()).toBeGreaterThan(now.getTime());
    expect(r.placed[0].at.toISOString()).toBe(zonedToUtc("2027-01-11", "19:00", SD).toISOString());
  });
  it("spreads posts across days instead of filling the first day", () => {
    const posts = Array.from({ length: 4 }, (_, i) => ({ id: `p${i}`, platforms: ["Instagram"], format: i % 2 ? "carrusel" : "reel" }));
    const r = schedule({ ...base, posts });
    const days = new Set(r.placed.map((p) => utcToZoned(p.at, SD).date));
    expect(days.size).toBe(4);
  });
  it("keeps campaign order", () => {
    const posts = [3, 1, 2].map((d) => ({ id: `c${d}`, platforms: ["Instagram"], format: "post", campaign_id: "camp", campaign_day: d }));
    const r = schedule({ ...base, posts });
    const at = (id: string) => r.placed.find((p) => p.id === id)!.at.getTime();
    expect(at("c1")).toBeLessThan(at("c2"));
    expect(at("c2")).toBeLessThan(at("c3"));
  });
});

describe("campaignToPosts", () => {
  it("keeps day offsets from the start date and never lands in the past", () => {
    const pieces = [
      { day: 1, platform: "Instagram", format: "reel", title: "A", type: "educativo", caption: "", hashtags: [] },
      { day: 3, platform: "TikTok", format: "reel", title: "B", type: "venta", caption: "", hashtags: [] },
    ] as any;
    const r = campaignToPosts(pieces, "2027-01-11", SD, DEFAULT_SLOTS, now);
    expect(utcToZoned(new Date(r[0].scheduled_at!), SD).date).toBe("2027-01-11");
    expect(utcToZoned(new Date(r[1].scheduled_at!), SD)).toMatchObject({ date: "2027-01-13", time: "13:00" });
    expect(r.every((p) => new Date(p.scheduled_at!).getTime() > now.getTime())).toBe(true);
    expect(r[0]).toMatchObject({ status: "borrador", platforms: ["Instagram"], campaign_day: 1 });
  });
  it("maps platform names it does not know to Instagram and stories elsewhere to post", () => {
    const r = campaignToPosts([{ day: 1, platform: "YouTube", format: "historia", title: "X", type: "venta", caption: "", hashtags: [] }] as any, "2027-01-12", SD, DEFAULT_SLOTS, now);
    expect(r[0].format).toBe("post");
  });
});

describe("campaignToPosts without stacking", () => {
  const piece = (day: number) => ({ day, platform: "Instagram", format: "post", title: `D${day}`, type: "venta", caption: "", hashtags: [] }) as any;
  it("gives pieces of the same day different slots and respects max per day", () => {
    const r = campaignToPosts([piece(2), piece(2), piece(2)], "2027-01-11", SD, DEFAULT_SLOTS, now, { maxPerDay: 2 });
    const at = r.map((p) => p.scheduled_at);
    expect(new Set(at).size).toBe(3);
    expect(utcToZoned(new Date(at[2]!), SD).date).toBe("2027-01-13");
  });
  it("avoids slots already taken in the calendar", () => {
    const taken = [{ platform: "Instagram", at: zonedToUtc("2027-01-12", "12:00", SD) }];
    const r = campaignToPosts([piece(2)], "2027-01-11", SD, DEFAULT_SLOTS, now, { taken });
    expect(utcToZoned(new Date(r[0].scheduled_at!), SD).time).toBe("19:00");
  });
  it("falls back to default hours when a platform has none", () => {
    const r = campaignToPosts([piece(2)], "2027-01-11", SD, { ...DEFAULT_SLOTS, Instagram: [] }, now);
    expect(r[0].scheduled_at).not.toBeNull();
  });
});

describe("schedule with empty slots", () => {
  it("uses default hours instead of failing", () => {
    const r = schedule({ ...base, slots: { ...DEFAULT_SLOTS, Instagram: [] }, posts: [{ id: "a", platforms: ["Instagram"], format: "post" }] });
    expect(r.placed).toHaveLength(1);
  });
});
