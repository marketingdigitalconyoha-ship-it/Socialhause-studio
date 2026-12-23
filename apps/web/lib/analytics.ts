import { FORMATS, PLATFORMS, compatible, AiError, MIN_POSTS_FOR_AI, allowedNumbers, insightsPrompt, summarize, validateInsights, type AnalyticsInput, type Check, type Insights } from "@sh/core/web";

export type Result = { status: number; body: unknown };
const fail = (status: number, error: string): Result => ({ status, body: { error } });

export const RANGES = [7, 30, 90] as const;
export const rangeDays = (v: string | null | undefined): number => {
  const n = Number(v);
  return (RANGES as readonly number[]).includes(n) ? n : 30;
};

export interface InsightsDeps {
  now(): Date;
  loadInput(days: number, now: Date): Promise<AnalyticsInput>;
  loadBrand(): Promise<{ tone: string; audience: string; handle: string }>;
  consumeCredit(): Promise<void>;
  refundCredit(): Promise<void>;
  ai<T>(o: { system: string; user: string; validate: Check<T>; maxTokens?: number }): Promise<T>;
  save(row: { days: number; report: Insights & { generated_at: string; posts: number } }): Promise<string>;
}

/** AI recommendations from the creator's own numbers. Needs enough data; every figure it cites must exist in the summary. */
export async function runInsights(d: InsightsDeps, days: number): Promise<Result> {
  const now = d.now();
  const summary = summarize(await d.loadInput(days, now));
  if (summary.postsWithMetrics < MIN_POSTS_FOR_AI) {
    return fail(400, `Necesitamos al menos ${MIN_POSTS_FOR_AI} publicaciones con estadísticas en este periodo para recomendar con datos reales (tienes ${summary.postsWithMetrics}).`);
  }
  try {
    await d.consumeCredit();
  } catch (e: any) {
    return fail(429, e?.message || "Llegaste al límite de generaciones de hoy.");
  }
  const allowed = allowedNumbers(summary);
  const p = insightsPrompt(summary, await d.loadBrand());
  try {
    const report = await d.ai({ ...p, validate: (x) => validateInsights(x, allowed), maxTokens: 3000 });
    const full = { ...report, generated_at: now.toISOString(), posts: summary.postsWithMetrics };
    const id = await d.save({ days, report: full });
    return { status: 200, body: { id, report: full } };
  } catch (e) {
    await d.refundCredit().catch(() => {});
    return fail(502, e instanceof AiError ? e.message : "No pudimos generar recomendaciones confiables. Intenta de nuevo.");
  }
}

// ───────────── Hotmart webhook ─────────────
const EVENT_STATUS: Record<string, string> = {
  PURCHASE_APPROVED: "approved",
  PURCHASE_COMPLETE: "completed",
  PURCHASE_REFUNDED: "refunded",
  PURCHASE_CHARGEBACK: "chargeback",
  PURCHASE_CANCELED: "canceled",
  PURCHASE_PROTEST: "dispute",
  PURCHASE_DELAYED: "delayed",
  PURCHASE_EXPIRED: "expired",
  PURCHASE_BILLET_PRINTED: "waiting_payment",
};

export interface HotmartEvent {
  hottok: string | null;
  transaction: string;
  status: string;
  productId: string | null;
  productName: string | null;
  amount: number | null;
  currency: string | null;
  sck: string | null;
  src: string | null;
  at: string;
}

/** Only what the dashboard needs: no buyer name, email, document or address is ever read out of the payload. */
export function parseHotmart(body: any, header: (name: string) => string | null): HotmartEvent | null {
  if (!body || typeof body !== "object") return null;
  const purchase = body.data?.purchase;
  const transaction = purchase?.transaction;
  if (!transaction || typeof transaction !== "string") return null;
  const str = (x: unknown) => (x == null || x === "" ? null : String(x));
  const amount = Number(purchase.price?.value);
  const at = Number(purchase.approved_date ?? body.creation_date);
  return {
    hottok: header("x-hotmart-hottok") ?? str(body.hottok),
    transaction: transaction.slice(0, 100),
    status: EVENT_STATUS[String(body.event)] ?? String(purchase.status ?? "unknown").toLowerCase().slice(0, 40),
    productId: str(body.data?.product?.id),
    productName: str(body.data?.product?.name),
    amount: Number.isFinite(amount) ? amount : null,
    currency: str(purchase.price?.currency_value),
    sck: str(purchase.origin?.sck),
    src: str(purchase.origin?.src),
    at: Number.isFinite(at) && at > 0 ? new Date(at).toISOString() : new Date().toISOString(),
  };
}

// ───────────── recommendation → calendar draft ─────────────
type Rec = { title: string; why: string; action: string; format: string; platform: string; type: string | null; hooks: string[] };

export function ideaToPost(r: Rec) {
  if (!r || typeof r.title !== "string" || !r.title.trim() || !(FORMATS as readonly string[]).includes(r.format)) return null;
  let platforms = (PLATFORMS as readonly string[]).includes(r.platform) ? [r.platform] : ["Instagram"];
  if (compatible(r.format, platforms)) platforms = ["Instagram"];
  if (compatible(r.format, platforms)) return null;
  const hooks = (Array.isArray(r.hooks) ? r.hooks : []).filter((h) => typeof h === "string").slice(0, 3);
  const notes = [`Idea de Analítica: ${r.action ?? ""}`, r.why ? `Por qué: ${r.why}` : "", hooks.length ? `Ganchos:\n${hooks.map((h) => `• ${h}`).join("\n")}` : ""].filter(Boolean).join("\n\n");
  return {
    title: r.title.trim().slice(0, 200),
    format: r.format,
    platforms,
    type: ["educativo", "conexion", "venta"].includes(r.type ?? "") ? r.type : null,
    status: "borrador" as const,
    notes: notes.slice(0, 5000),
  };
}

/** Hotmart attributes a sale to a link through the sck parameter; we add ours unless the creator already set one. */
export function withAttribution(target: string, code: string): string {
  try {
    const u = new URL(target);
    if (!/(^|\.)hotmart\.com$/i.test(u.hostname) || u.searchParams.has("sck")) return target;
    u.searchParams.set("sck", `sh_${code}`);
    return u.toString();
  } catch {
    return target;
  }
}

/** Supabase returns at most 1,000 rows per request: read in pages. */
export async function pageAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>, size = 1000, max = 50_000): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < max; from += size) {
    const { data, error } = await page(from, from + size - 1);
    if (error) throw new Error(error.message ?? "No pudimos leer los datos.");
    out.push(...(data ?? []));
    if (!data || data.length < size) break;
  }
  return out;
}

/** Link-preview fetchers and bots open the link without a person behind them. */
export function isPreviewBot(ua: string | null): boolean {
  if (!ua) return true;
  return /bot|crawler|spider|preview|facebookexternalhit|facebookcatalog|meta-externalagent|whatsapp|telegram|slack|discord|skype|linkedin|embedly|quora link|pinterest|vkshare|w3c_validator|curl|wget|python-requests|httpclient|headless/i.test(ua);
}
