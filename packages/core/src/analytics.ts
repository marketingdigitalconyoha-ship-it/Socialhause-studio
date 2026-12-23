import { z } from "zod";
import { FORMATS, PLATFORMS, utcToZoned } from "./calendar";

export const MIN_POSTS_FOR_AI = 5;
const VIDEO = ["reel", "short"];

export interface Snapshot {
  publication_id: string;
  day: string;
  views: number | null;
  reach: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
}
export interface PubInfo {
  id: string;
  platform: string;
  format: string;
  type: string | null;
  title: string;
  hook?: string | null;
  published_at: string;
  scheduled_at?: string | null;
}
export interface AnalyticsInput {
  now: Date;
  days: number;
  tz: string;
  outputs: { status: string; updated_at: string }[];
  publications: PubInfo[];
  snapshots: Snapshot[];
  accountStats: { platform: string; day: string; followers: number | null }[];
  clicks: { day: string; clicks: number }[];
  sales: { status: string; amount: number | null; currency: string | null; occurred_at: string }[];
}

export interface PostPerf {
  id: string;
  title: string;
  hook: string | null;
  platform: string;
  format: string;
  type: string | null;
  views: number | null;
  reach: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  interactions: number | null;
  /** interactions ÷ views (or ÷ reach when there are no views), as a fraction */
  rate: number | null;
  block: "mañana" | "tarde" | "noche";
}
export interface Breakdown {
  key: string;
  posts: number;
  views: number | null;
  interactions: number | null;
  /** average engagement rate of the posts that have one, as a fraction */
  rate: number | null;
}
export interface Kpis {
  videosCreated: number;
  videosPublished: number;
  posts: number;
  reach: number | null;
  views: number | null;
  interactions: number | null;
  newFollowers: number | null;
  clicks: number;
  sales: number;
  revenue: Record<string, number>;
}
export interface Summary {
  days: number;
  from: string;
  to: string;
  kpis: Kpis;
  previous: Kpis;
  daily: { day: string; views: number }[];
  followers: { byPlatform: Record<string, number>; series: Record<string, { day: string; followers: number }[]> };
  byFormat: Breakdown[];
  byType: Breakdown[];
  byPlatform: Breakdown[];
  byBlock: Breakdown[];
  top: PostPerf[];
  bottom: PostPerf[];
  postsWithMetrics: number;
}

const sumOrNull = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => typeof x === "number");
  return v.length ? v.reduce((a, b) => a + b, 0) : null;
};
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const APPROVED = ["approved", "completed", "aprobada", "complete"];

function perf(p: PubInfo, latest: Snapshot | undefined, tz: string): PostPerf {
  const m = latest ?? ({} as Partial<Snapshot>);
  const interactions = sumOrNull([m.likes ?? null, m.comments ?? null, m.shares ?? null, m.saves ?? null]);
  const base = m.views ?? m.reach ?? null;
  const hour = Number(utcToZoned(new Date(p.scheduled_at || p.published_at), tz).time.slice(0, 2));
  return {
    id: p.id,
    title: p.title,
    hook: p.hook ?? null,
    platform: p.platform,
    format: p.format,
    type: p.type,
    views: m.views ?? null,
    reach: m.reach ?? null,
    likes: m.likes ?? null,
    comments: m.comments ?? null,
    shares: m.shares ?? null,
    saves: m.saves ?? null,
    interactions,
    rate: interactions != null && base ? interactions / base : null,
    block: hour < 12 ? "mañana" : hour < 18 ? "tarde" : "noche",
  };
}

function breakdown(posts: PostPerf[], key: (p: PostPerf) => string | null): Breakdown[] {
  const groups = new Map<string, PostPerf[]>();
  for (const p of posts) {
    const k = key(p);
    if (!k) continue;
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  return [...groups.entries()]
    .map(([k, list]) => {
      const rates = list.map((p) => p.rate).filter((r): r is number => r != null);
      return { key: k, posts: list.length, views: sumOrNull(list.map((p) => p.views)), interactions: sumOrNull(list.map((p) => p.interactions)), rate: rates.length ? rates.reduce((a, b) => a + b, 0) / rates.length : null };
    })
    .sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1));
}

function window(input: AnalyticsInput, end: Date) {
  const startMs = end.getTime() - input.days * 86400000;
  const from = ymd(new Date(startMs));
  const to = ymd(end);
  const inRange = (iso: string) => {
    const t = new Date(iso).getTime();
    return t > startMs && t <= end.getTime();
  };
  const inDays = (d: string) => d > from && d <= to;
  const pubs = input.publications.filter((p) => inRange(p.published_at));
  const ids = new Set(pubs.map((p) => p.id));
  const snapsBy = new Map<string, Snapshot[]>();
  for (const s of input.snapshots) if (ids.has(s.publication_id) && s.day <= to) snapsBy.set(s.publication_id, [...(snapsBy.get(s.publication_id) ?? []), s]);
  for (const l of snapsBy.values()) l.sort((a, b) => a.day.localeCompare(b.day));
  const posts = pubs.map((p) => perf(p, snapsBy.get(p.id)?.at(-1), input.tz));

  // followers: last − first snapshot per platform within the window
  const byPlatform: Record<string, number> = {};
  const series: Record<string, { day: string; followers: number }[]> = {};
  for (const s of input.accountStats) {
    if (s.followers == null || !(s.day >= from && s.day <= to)) continue;
    (series[s.platform] ??= []).push({ day: s.day, followers: s.followers });
  }
  for (const [pl, list] of Object.entries(series)) {
    list.sort((a, b) => a.day.localeCompare(b.day));
    if (list.length >= 2) byPlatform[pl] = list[list.length - 1].followers - list[0].followers;
  }
  const revenue: Record<string, number> = {};
  const sales = input.sales.filter((s) => APPROVED.includes(s.status) && inRange(s.occurred_at));
  for (const s of sales) if (s.amount != null) revenue[s.currency || "USD"] = Math.round(((revenue[s.currency || "USD"] ?? 0) + s.amount) * 100) / 100;

  const kpis: Kpis = {
    videosCreated: input.outputs.filter((o) => ["listo", "aprobado"].includes(o.status) && inRange(o.updated_at)).length,
    videosPublished: pubs.filter((p) => VIDEO.includes(p.format)).length,
    posts: pubs.length,
    reach: sumOrNull(posts.map((p) => p.reach)),
    views: sumOrNull(posts.map((p) => p.views)),
    interactions: sumOrNull(posts.map((p) => p.interactions)),
    newFollowers: Object.keys(byPlatform).length ? Object.values(byPlatform).reduce((a, b) => a + b, 0) : null,
    clicks: input.clicks.filter((c) => inDays(c.day)).reduce((a, c) => a + c.clicks, 0),
    sales: sales.length,
    revenue,
  };
  return { from, to, pubs, posts, snapsBy, kpis, byPlatform, series, inDays };
}

/** Everything the analytics page and the AI need, from raw rows. Missing metrics stay null. */
export function summarize(input: AnalyticsInput): Summary {
  const w = window(input, input.now);
  const prev = window(input, new Date(input.now.getTime() - input.days * 86400000));
  const daily = new Map<string, number>();
  for (const list of w.snapsBy.values()) {
    let last = 0;
    for (const s of list) {
      if (s.views == null) continue;
      const delta = Math.max(0, s.views - last);
      last = s.views;
      if (w.inDays(s.day)) daily.set(s.day, (daily.get(s.day) ?? 0) + delta);
    }
  }
  const measured = w.posts.filter((p) => [p.views, p.reach, p.likes, p.comments, p.shares, p.saves].some((x) => x != null));
  const ranked = measured.filter((p) => p.rate != null).sort((a, b) => b.rate! - a.rate!);
  return {
    days: input.days,
    from: w.from,
    to: w.to,
    kpis: w.kpis,
    previous: prev.kpis,
    daily: [...daily.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([day, views]) => ({ day, views })),
    followers: { byPlatform: w.byPlatform, series: w.series },
    byFormat: breakdown(w.posts, (p) => p.format),
    byType: breakdown(w.posts, (p) => p.type),
    byPlatform: breakdown(w.posts, (p) => p.platform),
    byBlock: breakdown(w.posts, (p) => p.block),
    top: ranked.slice(0, 5),
    bottom: ranked.length > 5 ? ranked.slice(-5).reverse() : [],
    postsWithMetrics: measured.length,
  };
}

// ───────────── grounded AI insights ─────────────
const pct = (x: number | null) => (x == null ? null : Math.round(x * 1000) / 10);

/** The summary the AI receives: numbers only, rates as percentages with one decimal. */
export function aiPayload(s: Summary) {
  const b = (l: Breakdown[]) => l.map((x) => ({ grupo: x.key, publicaciones: x.posts, reproducciones: x.views, interacciones: x.interactions, tasa_interaccion_pct: pct(x.rate) }));
  const p = (l: PostPerf[]) =>
    l.map((x) => ({ titulo: x.title, gancho: x.hook, red: x.platform, formato: x.format, tipo: x.type, horario: x.block, reproducciones: x.views, alcance: x.reach, interacciones: x.interactions, guardados: x.saves, compartidos: x.shares, tasa_interaccion_pct: pct(x.rate) }));
  const change = (a: number | null, b: number | null) => (a == null || b == null || b === 0 ? null : Math.round(((a - b) / b) * 1000) / 10);
  return {
    periodo_dias: s.days,
    totales: { ...s.kpis, revenue: s.kpis.revenue },
    cambio_vs_periodo_anterior_pct: { reproducciones: change(s.kpis.views, s.previous.views), alcance: change(s.kpis.reach, s.previous.reach), interacciones: change(s.kpis.interactions, s.previous.interactions), clics: change(s.kpis.clicks, s.previous.clicks) },
    seguidores_nuevos_por_red: s.followers.byPlatform,
    por_formato: b(s.byFormat),
    por_tipo: b(s.byType),
    por_red: b(s.byPlatform),
    por_horario: b(s.byBlock),
    mejores: p(s.top),
    peores: p(s.bottom),
  };
}

/** Every number that appears in the AI payload (the only numbers a recommendation may cite). */
export function allowedNumbers(s: Summary): number[] {
  const out: number[] = [];
  const walk = (v: unknown) => {
    if (typeof v === "number" && Number.isFinite(v)) out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(aiPayload(s));
  return out;
}

interface NumToken {
  value: number;
  /** written with %, k, mil or M: never a plain count */
  marked: boolean;
}
function tokensIn(text: string): NumToken[] {
  const out: NumToken[] = [];
  for (const m of text.matchAll(/(\d+(?:[.,]\d+)*)\s*(%|k\b|K\b|mil\b|millones\b|M\b)?/g)) {
    const t = m[1];
    let v: number;
    if (t.includes(",")) v = parseFloat(t.replace(/\./g, "").replace(",", "."));
    else {
      const parts = t.split(".");
      v = parts.length > 1 && parts.slice(1).every((p) => p.length === 3) ? parseFloat(parts.join("")) : parseFloat(t);
    }
    const suf = m[2];
    if (suf && /^(k|K|mil)$/.test(suf)) v = Math.round(v * 1000);
    if (suf && /^(M|millones)$/.test(suf)) v = Math.round(v * 1_000_000);
    out.push({ value: v, marked: !!suf });
  }
  return out;
}

/** Numbers written in Spanish text: "1.500" → 1500, "14,8" → 14.8, "1,5 mil" → 1500. */
export function numbersIn(text: string): number[] {
  return tokensIn(text).map((t) => t.value);
}

const InsightsSchema = z.object({
  summary: z.string().min(1).max(700),
  recommendations: z
    .array(
      z.object({
        title: z.string().min(1).max(100),
        why: z.string().min(1).max(450),
        action: z.string().min(1).max(350),
        format: z.enum(FORMATS).catch("reel"),
        platform: z.enum([...PLATFORMS, "Todas"] as [string, ...string[]]).catch("Todas"),
        type: z.enum(["educativo", "conexion", "venta"]).nullable().catch(null),
        hooks: z.array(z.string().max(140)).min(1).max(3),
      }),
    )
    .min(3)
    .max(5),
  stop_doing: z.array(z.string().max(250)).min(1).max(3),
});
export type Insights = z.infer<typeof InsightsSchema>;

const SMALL_INT = 31; // counts like "3 reels por semana" or an hour of the day

export function validateInsights(x: unknown, allowed: number[]): { ok: true; value: Insights } | { ok: false; reason: string } {
  const p = InsightsSchema.safeParse(x);
  if (!p.success) return { ok: false, reason: "Formato inválido: " + p.error.issues.slice(0, 4).map((i) => i.path.join(".") + " " + i.message).join("; ") };
  const texts = [p.data.summary, ...p.data.recommendations.flatMap((r) => [r.title, r.why, r.action, ...r.hooks]), ...p.data.stop_doing];
  for (const t of texts) {
    for (const { value: n, marked } of tokensIn(t)) {
      if (!marked && Number.isInteger(n) && n <= SMALL_INT) continue; // "3 reels por semana", "a las 19"
      if (!marked && Number.isInteger(n) && n >= 2000 && n <= 2100) continue; // a year
      const ok = allowed.some((a) => Math.abs(n - a) <= Math.max(Math.abs(a) * 0.01, 0.05));
      if (!ok) return { ok: false, reason: `La cifra ${n} no aparece en los datos. Usa solo cifras del resumen.` };
    }
  }
  return { ok: true, value: p.data };
}

export function insightsPrompt(s: Summary, brand: { tone: string; audience: string; handle: string }) {
  const system = [
    "Eres estratega de contenido para redes sociales. Analizas los resultados de una creadora y le dices qué crear a continuación.",
    "Escribe las cifras en formato español (1.500 y 14,8 %) y copia los valores tal cual. Usa SOLO las cifras que aparecen en el resumen. No inventes números, promedios de la industria ni estudios. Si citas una tasa, usa el valor de tasa_interaccion_pct tal cual.",
    "Si hay pocos datos en un grupo (1 o 2 publicaciones), dilo con prudencia.",
    "Entre 3 y 5 recomendaciones concretas y accionables. Cada una: qué crear (formato, red, tipo), por qué (citando cifras del resumen) y 3 ganchos de ejemplo en español.",
    "stop_doing: de 1 a 3 cosas que conviene dejar de hacer, según los peores resultados.",
    `Tono de la marca: ${brand.tone || "cercano y profesional"}. Público: ${brand.audience || "general"}.`,
    `Valores válidos: format ∈ ${FORMATS.join("|")}; platform ∈ ${PLATFORMS.join("|")}|Todas; type ∈ educativo|conexion|venta|null.`,
    'Responde SOLO con JSON: {"summary":"...","recommendations":[{"title":"...","why":"...","action":"...","format":"reel","platform":"Instagram","type":"educativo","hooks":["...","...","..."]}],"stop_doing":["..."]}',
  ].join("\n");
  return { system, user: `RESUMEN DE RESULTADOS (JSON)\n${JSON.stringify(aiPayload(s))}` };
}
