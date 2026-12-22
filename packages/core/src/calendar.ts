import type { Piece } from "./campaign";

export const STATUSES = ["borrador", "en_edicion", "pendiente_aprobacion", "aprobada", "programada", "publicada"] as const;
export type Status = (typeof STATUSES)[number];
export const STATUS_LABEL: Record<Status, string> = {
  borrador: "Borrador",
  en_edicion: "En edición",
  pendiente_aprobacion: "Pendiente de aprobación",
  aprobada: "Aprobada",
  programada: "Programada",
  publicada: "Publicada",
};
export const PLATFORMS = ["Instagram", "TikTok", "Facebook", "YouTube", "Pinterest"] as const;
export type Platform = (typeof PLATFORMS)[number];
export const FORMATS = ["reel", "short", "carrusel", "historia", "post", "live"] as const;
export type Format = (typeof FORMATS)[number];
export const FORMAT_LABEL: Record<Format, string> = { reel: "Reel", short: "Short", carrusel: "Carrusel", historia: "Historia", post: "Post", live: "Live" };

export const DEFAULT_SLOTS: Record<Platform, string[]> = {
  Instagram: ["12:00", "19:00"],
  TikTok: ["13:00", "20:00"],
  Facebook: ["12:00", "18:00"],
  YouTube: ["17:00"],
  Pinterest: ["21:00"],
};
export const DEFAULT_MAX_PER_DAY = 2;

/** The user's hours for a platform, or the defaults when the list is empty or missing. */
export function slotsFor(slots: Record<string, string[]>, platform: string): string[] {
  const own = (slots[platform] ?? []).filter((t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t));
  return [...(own.length ? own : DEFAULT_SLOTS[platform as Platform] ?? DEFAULT_SLOTS.Instagram)].sort();
}

const SUPPORTS: Record<Format, Platform[]> = {
  reel: ["Instagram", "TikTok", "Facebook", "YouTube", "Pinterest"],
  short: ["Instagram", "TikTok", "Facebook", "YouTube"],
  carrusel: ["Instagram", "TikTok", "Facebook", "Pinterest"],
  historia: ["Instagram", "Facebook"],
  post: ["Instagram", "TikTok", "Facebook", "Pinterest"],
  live: ["Instagram", "TikTok", "Facebook", "YouTube"],
};

/** Null when every platform accepts the format, else a Spanish message. */
export function compatible(format: string, platforms: string[]): string | null {
  if (!platforms.length) return "Elige al menos una red.";
  const ok = SUPPORTS[format as Format];
  if (!ok) return "Formato no válido.";
  const bad = platforms.filter((p) => !ok.includes(p as Platform));
  if (!bad.length) return null;
  if (format === "historia") return `Las historias solo se pueden programar en Instagram y Facebook (quita ${bad.join(", ")}).`;
  return `${bad.join(", ")} no admite ${FORMAT_LABEL[format as Format].toLowerCase()}.`;
}

/** Null when the status change is allowed. */
export function canTransition(from: string, to: string, post: { scheduled_at: string | null }): string | null {
  if (!STATUSES.includes(to as Status)) return "Estado no válido.";
  if (to === "programada") {
    if (!post.scheduled_at) return "Para programar, elige fecha y hora.";
    if (from !== "aprobada" && from !== "programada") return "La publicación tiene que estar aprobada antes de programarla.";
  }
  return null;
}

// ───────────── time zones (Intl only) ─────────────
const fmtCache = new Map<string, Intl.DateTimeFormat>();
function parts(d: Date, tz: string) {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    fmtCache.set(tz, f);
  }
  const o: Record<string, number> = {};
  for (const p of f.formatToParts(d)) if (p.type !== "literal") o[p.type] = Number(p.value);
  return o as { year: number; month: number; day: number; hour: number; minute: number; second: number };
}
const offsetMs = (d: Date, tz: string) => {
  const p = parts(d, tz);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(d.getTime() / 1000) * 1000;
};
const pad = (n: number) => String(n).padStart(2, "0");

/** Local date and time in a time zone → the UTC instant. */
export function zonedToUtc(date: string, time: string, tz: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, h, mi);
  const o1 = offsetMs(new Date(guess), tz);
  let t = guess - o1;
  const o2 = offsetMs(new Date(t), tz);
  if (o2 !== o1) t = guess - o2;
  return new Date(t);
}

export function utcToZoned(d: Date, tz: string): { date: string; time: string; weekday: number } {
  const p = parts(d, tz);
  return {
    date: `${p.year}-${pad(p.month)}-${pad(p.day)}`,
    time: `${pad(p.hour)}:${pad(p.minute)}`,
    weekday: new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay(),
  };
}

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}
export function daysBetween(a: string, b: string): number {
  const [y1, m1, d1] = a.split("-").map(Number);
  const [y2, m2, d2] = b.split("-").map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

// ───────────── smart scheduler ─────────────
export interface SchedPost {
  id: string;
  platforms: string[];
  format: string;
  type?: string | null;
  campaign_id?: string | null;
  campaign_day?: number | null;
}
export interface ScheduleInput {
  posts: SchedPost[];
  taken: { platform: string; at: Date }[];
  from: string;
  to: string;
  tz: string;
  slots: Record<string, string[]>;
  maxPerDay: number;
  now: Date;
}

/** Interleaves posts so the same type and format don't run back to back. */
function interleave(posts: SchedPost[]): SchedPost[] {
  const groups = new Map<string, SchedPost[]>();
  for (const p of posts) {
    const k = `${p.type ?? ""}|${p.format}`;
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  const out: SchedPost[] = [];
  const lists = [...groups.values()];
  while (lists.some((l) => l.length)) for (const l of lists) if (l.length) out.push(l.shift()!);
  return out;
}

/**
 * Places unscheduled posts in the platform slots between `from` and `to` (inclusive, local dates in `tz`):
 * future slots only, one post per platform slot, at most `maxPerDay` per platform per day,
 * spread across days, campaign pieces kept in order and roughly at their distance.
 */
export function schedule(input: ScheduleInput): { placed: { id: string; at: Date }[]; unplaced: string[] } {
  const { tz, slots, maxPerDay, now } = input;
  const nDays = daysBetween(input.from, input.to) + 1;
  const days = Array.from({ length: Math.max(0, nDays) }, (_, i) => addDays(input.from, i));
  const slotUsed = new Set(input.taken.map((t) => `${t.platform}|${t.at.getTime()}`));
  const dayCount = new Map<string, number>();
  for (const t of input.taken) {
    const k = `${t.platform}|${utcToZoned(t.at, tz).date}`;
    dayCount.set(k, (dayCount.get(k) ?? 0) + 1);
  }
  const load = new Map<string, number>(); // posts placed in this run per day, to spread them

  const campaigns = new Map<string, SchedPost[]>();
  const loose: SchedPost[] = [];
  for (const p of input.posts) {
    if (p.campaign_id) campaigns.set(p.campaign_id, [...(campaigns.get(p.campaign_id) ?? []), p]);
    else loose.push(p);
  }

  const placed: { id: string; at: Date }[] = [];
  const unplaced: string[] = [];

  const slotOn = (p: SchedPost, day: string, after: number): Date | null => {
    const plats = p.platforms.length ? p.platforms : ["Instagram"];
    if (plats.some((pl) => (dayCount.get(`${pl}|${day}`) ?? 0) >= maxPerDay)) return null;
    for (const t of slotsFor(slots, plats[0])) {
      const at = zonedToUtc(day, t, tz);
      if (at.getTime() <= Math.max(now.getTime(), after)) continue;
      if (plats.some((pl) => slotUsed.has(`${pl}|${at.getTime()}`))) continue;
      return at;
    }
    return null;
  };
  const commit = (p: SchedPost, at: Date) => {
    const day = utcToZoned(at, tz).date;
    for (const pl of p.platforms.length ? p.platforms : ["Instagram"]) {
      slotUsed.add(`${pl}|${at.getTime()}`);
      dayCount.set(`${pl}|${day}`, (dayCount.get(`${pl}|${day}`) ?? 0) + 1);
    }
    load.set(day, (load.get(day) ?? 0) + 1);
    placed.push({ id: p.id, at });
  };

  // campaigns: keep order and distance
  for (const list of campaigns.values()) {
    list.sort((a, b) => (a.campaign_day ?? 0) - (b.campaign_day ?? 0));
    let prevIdx = -1;
    let prevDay = list[0]?.campaign_day ?? 1;
    let prevAt = 0;
    for (const p of list) {
      const gap = prevIdx < 0 ? 0 : Math.max(0, (p.campaign_day ?? prevDay) - prevDay);
      const startIdx = Math.max(0, prevIdx < 0 ? 0 : prevIdx + gap);
      let done = false;
      for (let i = startIdx; i < days.length && !done; i++) {
        const at = slotOn(p, days[i], prevAt);
        if (at) {
          commit(p, at);
          prevIdx = i;
          prevAt = at.getTime();
          done = true;
        }
      }
      if (!done) unplaced.push(p.id);
      prevDay = p.campaign_day ?? prevDay;
    }
  }

  // loose posts: least-loaded day first, earliest on ties
  for (const p of interleave(loose)) {
    const order = days.map((d, i) => ({ d, i, l: load.get(d) ?? 0 })).sort((a, b) => a.l - b.l || a.i - b.i);
    let done = false;
    for (const { d } of order) {
      const at = slotOn(p, d, 0);
      if (at) {
        commit(p, at);
        done = true;
        break;
      }
    }
    if (!done) unplaced.push(p.id);
  }
  return { placed, unplaced };
}

// ───────────── campaign → calendar drafts ─────────────
export interface PostDraft {
  title: string;
  platforms: Platform[];
  format: Format;
  status: Status;
  type: string | null;
  caption: string;
  hashtags: string[];
  notes: string;
  scheduled_at: string | null;
  campaign_day: number | null;
}

export function campaignToPosts(
  pieces: Piece[],
  startDate: string,
  tz: string,
  slots: Record<string, string[]>,
  now: Date,
  opts: { taken?: { platform: string; at: Date }[]; maxPerDay?: number } = {},
): PostDraft[] {
  const maxPerDay = opts.maxPerDay ?? DEFAULT_MAX_PER_DAY;
  const used = new Set((opts.taken ?? []).map((t) => `${t.platform}|${t.at.getTime()}`));
  const perDay = new Map<string, number>();
  for (const t of opts.taken ?? []) {
    const k = `${t.platform}|${utcToZoned(t.at, tz).date}`;
    perDay.set(k, (perDay.get(k) ?? 0) + 1);
  }
  const order = pieces.map((pc, i) => ({ pc, i })).sort((a, b) => a.pc.day - b.pc.day || a.i - b.i);
  const out: PostDraft[] = new Array(pieces.length);
  for (const { pc, i } of order) {
    const platform: Platform = (PLATFORMS as readonly string[]).includes(pc.platform) ? (pc.platform as Platform) : "Instagram";
    let format: Format = (FORMATS as readonly string[]).includes(pc.format) ? (pc.format as Format) : "post";
    let platforms: Platform[] = [platform];
    if (compatible(format, platforms) && format === "historia") format = "post";
    if (compatible(format, platforms)) platforms = ["Instagram"];
    const pl = platforms[0];
    const times = slotsFor(slots, pl);
    let day = addDays(startDate, Math.max(0, pc.day - 1));
    let at: Date | null = null;
    for (let tries = 0; tries < 90 && !at; tries++) {
      if ((perDay.get(`${pl}|${day}`) ?? 0) < maxPerDay) {
        for (const t of times) {
          const cand = zonedToUtc(day, t, tz);
          if (cand.getTime() > now.getTime() && !used.has(`${pl}|${cand.getTime()}`)) {
            at = cand;
            break;
          }
        }
      }
      if (!at) day = addDays(day, 1);
    }
    if (at) {
      used.add(`${pl}|${at.getTime()}`);
      perDay.set(`${pl}|${day}`, (perDay.get(`${pl}|${day}`) ?? 0) + 1);
    }
    const notes = [pc.hook && `Gancho: ${pc.hook}`, pc.script && `Guion:\n${pc.script}`, pc.cta && `CTA: ${pc.cta}`, pc.needs_real_testimonial && "Usa un testimonio real de una clienta, con su permiso."]
      .filter(Boolean)
      .join("\n\n");
    out[i] = {
      title: pc.title,
      platforms,
      format,
      status: "borrador" as Status,
      type: pc.type,
      caption: pc.caption,
      hashtags: pc.hashtags,
      notes,
      scheduled_at: at ? at.toISOString() : null,
      campaign_day: pc.day,
    };
  }
  return out;
}
