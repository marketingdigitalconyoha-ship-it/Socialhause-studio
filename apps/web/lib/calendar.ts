import { addDays, approachById, campaignToPosts, daysBetween, schedule, utcToZoned, type Piece } from "@sh/core/web";

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (y: number, m0: number, d: number) => {
  const t = new Date(Date.UTC(y, m0, d));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
};
const weekday = (date: string) => {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
};
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Weeks (Monday first) covering a month; month0 is 0-based. */
export function monthGrid(year: number, month0: number): string[][] {
  const first = ymd(year, month0, 1);
  const start = addDays(first, -((weekday(first) + 6) % 7));
  const last = ymd(year, month0 + 1, 0);
  const weeks: string[][] = [];
  for (let d = start; daysBetween(d, last) >= 0; d = addDays(d, 7)) weeks.push(Array.from({ length: 7 }, (_, i) => addDays(d, i)));
  return weeks;
}
export function weekDays(date: string): string[] {
  const start = addDays(date, -((weekday(date) + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

export function fromOutput(o: { id: string; approach: number; plan: { hook?: string; cta?: string } | null }) {
  const label = approachById(o.approach)?.label ?? "Video";
  return {
    title: (o.plan?.hook || label).slice(0, 200),
    platforms: ["Instagram", "TikTok"],
    format: "reel",
    status: "aprobada",
    output_id: o.id,
    notes: `Video: ${label}${o.plan?.cta ? `\nCTA: ${o.plan.cta}` : ""}`,
  };
}
export function fromCarousel(c: { id: string; title: string; status: string; caption: string; hashtags: string[] }) {
  return {
    title: c.title.slice(0, 200),
    platforms: ["Instagram"],
    format: "carrusel",
    status: c.status === "aprobado" ? "aprobada" : "en_edicion",
    carousel_id: c.id,
    caption: c.caption.slice(0, 2200),
    hashtags: c.hashtags.slice(0, 30),
  };
}

/** True when two timestamps (any ISO format, or both empty) are the same instant. */
export const sameInstant = (a: string | null, b: string | null): boolean => (a && b ? new Date(a).getTime() === new Date(b).getTime() : !a && !b);

/** What to save when a post is dropped on a date: approved posts become scheduled, like in organize. */
export const dropPatch = (p: { status: string }, scheduled_at: string): { scheduled_at: string; status?: string } =>
  p.status === "aprobada" ? { scheduled_at, status: "programada" } : { scheduled_at };

export type Result = { status: number; body: unknown };
const fail = (status: number, error: string): Result => ({ status, body: { error } });

export interface Settings {
  timezone: string;
  slots: Record<string, string[]>;
  max_per_day: number;
}
export interface UnscheduledPost {
  id: string;
  platforms: string[];
  format: string;
  status: string;
  type: string | null;
  campaign_id: string | null;
  campaign_day: number | null;
}
export interface CalDeps {
  now(): Date;
  loadSettings(): Promise<Settings>;
  loadUnscheduled(): Promise<UnscheduledPost[]>;
  loadScheduled(fromIso: string, toIso: string): Promise<{ platforms: string[]; scheduled_at: string }[]>;
  saveSchedule(updates: { id: string; scheduled_at: string; status: string }[]): Promise<void>;
  loadCampaign(id: string): Promise<{ id: string; status: string; plan: { pieces: Piece[] } } | null>;
  campaignAlreadyAdded(id: string): Promise<boolean>;
  insertPosts(rows: Record<string, unknown>[]): Promise<number>;
}

export const MAX_RANGE_DAYS = 62;

export async function organize(d: CalDeps, r: { from: string; to: string }): Promise<Result> {
  if (!DATE.test(r.from) || !DATE.test(r.to)) return fail(400, "Rango de fechas no válido.");
  const span = daysBetween(r.from, r.to);
  if (span < 0 || span >= MAX_RANGE_DAYS) return fail(400, "Elige un rango de hasta 2 meses.");
  const s = await d.loadSettings();
  const posts = await d.loadUnscheduled();
  if (!posts.length) return { status: 200, body: { placed: 0, unplaced: 0, unplacedIds: [] } };
  const pad1 = (x: string, n: number) => new Date(`${addDays(x, n)}T00:00:00Z`).toISOString();
  const scheduled = await d.loadScheduled(pad1(r.from, -1), pad1(r.to, 2));
  const taken = scheduled.flatMap((p) => p.platforms.map((platform) => ({ platform, at: new Date(p.scheduled_at) })));
  const res = schedule({ posts, taken, from: r.from, to: r.to, tz: s.timezone, slots: s.slots, maxPerDay: s.max_per_day, now: d.now() });
  const byId = new Map(posts.map((p) => [p.id, p]));
  const updates = res.placed.map((p) => {
    const st = byId.get(p.id)!.status;
    return { id: p.id, scheduled_at: p.at.toISOString(), status: st === "aprobada" ? "programada" : st };
  });
  if (updates.length) await d.saveSchedule(updates);
  return { status: 200, body: { placed: updates.length, unplaced: res.unplaced.length, unplacedIds: res.unplaced } };
}

export async function addCampaign(d: CalDeps, r: { campaignId: string; start: string }): Promise<Result> {
  if (!DATE.test(String(r.start))) return fail(400, "Elige la fecha de inicio.");
  const c = r.campaignId ? await d.loadCampaign(String(r.campaignId)) : null;
  if (!c) return fail(404, "Campaña no encontrada.");
  if (c.status !== "listo") return fail(409, "La campaña todavía no está lista.");
  if (await d.campaignAlreadyAdded(c.id)) return fail(409, "Esta campaña ya está en tu calendario.");
  const s = await d.loadSettings();
  if (r.start < utcToZoned(d.now(), s.timezone).date) return fail(400, "La fecha de inicio no puede estar en el pasado.");
  const lastDay = Math.max(1, ...(c.plan.pieces ?? []).map((p) => p.day));
  const scheduled = await d.loadScheduled(new Date(`${addDays(r.start, -1)}T00:00:00Z`).toISOString(), new Date(`${addDays(r.start, lastDay + 30)}T00:00:00Z`).toISOString());
  const taken = scheduled.flatMap((p) => p.platforms.map((platform) => ({ platform, at: new Date(p.scheduled_at) })));
  const drafts = campaignToPosts(c.plan.pieces ?? [], r.start, s.timezone, s.slots, d.now(), { taken, maxPerDay: s.max_per_day });
  const added = await d.insertPosts(drafts.map((p) => ({ ...p, campaign_id: c.id })));
  return { status: 200, body: { added } };
}
