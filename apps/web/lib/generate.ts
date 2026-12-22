import {
  AiError,
  CAMPAIGN_DAYS,
  CAROUSEL_STYLES,
  GOALS,
  carouselPrompt,
  productFacts,
  styleById,
  validateCarousel,
  type Check,
  type Goal,
  type ProductFacts,
  type Word,
} from "@sh/core/web";

export type Result = { status: number; body: unknown };
const fail = (status: number, error: string): Result => ({ status, body: { error } });

export interface Brand {
  tone: string;
  audience: string;
  handle: string;
  primary_color: string;
  font: string;
}
export interface GenDeps {
  consumeCredit(): Promise<void>;
  loadProject(id: string): Promise<{ id: string; name: string; transcripts: Word[][] } | null>;
  loadProduct(id: string): Promise<(ProductFacts & { id: string; photos: string[] }) | null>;
  loadBrand(): Promise<Brand>;
  ai<T>(o: { system: string; user: string; validate: Check<T>; maxTokens?: number }): Promise<T>;
  save(kind: "carousel" | "campaign", row: Record<string, unknown>): Promise<string>;
  /** Takes a credit and queues the campaign for the background worker; returns the campaign id. */
  requestCampaign(productId: string, goal: Goal, days: number): Promise<string>;
}

export const MAX_TRANSCRIPT_WORDS = 6000;

export interface CarouselRequest {
  source: "tema" | "proyecto" | "producto" | "campana";
  topic?: string;
  projectId?: string;
  productId?: string;
  brief?: string;
  style: string;
  slides: number;
}

async function withCredit(d: GenDeps): Promise<Result | null> {
  try {
    await d.consumeCredit();
    return null;
  } catch (e: any) {
    return fail(429, e?.message || "Llegaste al límite de generaciones de hoy.");
  }
}
const aiFail = (e: unknown): Result => fail(502, e instanceof AiError ? e.message : "No pudimos generar el contenido. Intenta de nuevo.");

const newId = () => (globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2));

export async function generateCarousel(d: GenDeps, r: CarouselRequest): Promise<Result> {
  if (!CAROUSEL_STYLES.some((s) => s.id === r.style)) return fail(400, "Elige un estilo.");
  const slides = Math.min(10, Math.max(5, Math.round(Number(r.slides) || 7)));
  let text = "";
  let kind: "tema" | "proyecto" | "producto" = "tema";
  let projectId: string | null = null;
  let productId: string | null = null;

  if (r.source === "tema") {
    text = typeof r.topic === "string" ? r.topic.trim().slice(0, 2000) : "";
    if (!text) return fail(400, "Escribe el tema del carrusel.");
  } else if (r.source === "proyecto") {
    const p = r.projectId ? await d.loadProject(r.projectId) : null;
    if (!p) return fail(404, "Proyecto no encontrado.");
    const words = p.transcripts.flat().map((w) => w.w).slice(0, MAX_TRANSCRIPT_WORDS);
    if (words.length < 20) return fail(400, "Ese proyecto todavía no tiene transcripción.");
    text = words.join(" ");
    kind = "proyecto";
    projectId = p.id;
  } else if (r.source === "producto" || r.source === "campana") {
    const p = r.productId ? await d.loadProduct(r.productId) : null;
    if (!p) return fail(404, "Producto no encontrado.");
    text = productFacts(p) + (typeof r.brief === "string" && r.brief ? `\n\nENFOQUE DE ESTE CARRUSEL:\n${r.brief.slice(0, 1500)}` : "\n\nENFOQUE: carrusel de beneficios que lleve a la compra.");
    kind = "producto";
    productId = p.id;
  } else return fail(400, "Fuente no válida.");

  const brand = await d.loadBrand();
  const blocked = await withCredit(d);
  if (blocked) return blocked;
  let draft;
  try {
    const prompt = carouselPrompt({ source: { kind, text }, style: r.style as any, slides, brand });
    draft = await d.ai({ ...prompt, validate: validateCarousel, maxTokens: 2500 });
  } catch (e) {
    return aiFail(e);
  }
  const s = styleById(r.style);
  const theme = { bg: s.bg, ink: s.ink, accent: r.style === "motivacional" ? s.accent : brand.primary_color || s.accent, soft: s.soft, titleFont: s.titleFont, bodyFont: s.bodyFont, layout: s.layout, handle: brand.handle };
  const id = await d.save("carousel", {
    title: draft.title,
    style: r.style,
    source_kind: r.source === "campana" ? "campana" : kind,
    project_id: projectId,
    product_id: productId,
    slides: draft.slides.map((sl) => ({ ...sl, id: newId(), image: null, imageMode: "none" })),
    theme,
    caption: draft.caption,
    hashtags: draft.hashtags,
    needs_real_testimonial: draft.needs_real_testimonial,
  });
  return { status: 200, body: { id } };
}

export interface CampaignRequest {
  productId: string;
  goal: Goal;
  days: (typeof CAMPAIGN_DAYS)[number];
}

export async function requestCampaign(d: GenDeps, r: CampaignRequest): Promise<Result> {
  if (!(r.goal in GOALS)) return fail(400, "Elige un objetivo.");
  if (!(CAMPAIGN_DAYS as readonly number[]).includes(Number(r.days))) return fail(400, "Elige 7, 14 o 30 días.");
  const product = r.productId ? await d.loadProduct(String(r.productId)) : null;
  if (!product) return fail(404, "Producto no encontrado.");
  try {
    const id = await d.requestCampaign(product.id, r.goal, Number(r.days));
    return { status: 200, body: { id } };
  } catch (e: any) {
    const m = e?.message || "";
    return /límite/.test(m) ? fail(429, m) : /en proceso/.test(m) ? fail(409, m) : fail(500, "No pudimos empezar la campaña.");
  }
}
