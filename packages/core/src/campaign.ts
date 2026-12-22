import { z } from "zod";
import type { BrandVoice } from "./carousel";

export const PIECE_TYPES = ["educativo", "conexion", "venta"] as const;
export const PIECE_FORMATS = ["reel", "carrusel", "historia", "post", "live"] as const;
export const GOALS = { lanzamiento: "Lanzamiento", venta_continua: "Venta continua", promocion: "Promoción" } as const;
export type Goal = keyof typeof GOALS;
export const CAMPAIGN_DAYS = [7, 14, 30] as const;

const PieceSchema = z.object({
  day: z.number().int(),
  type: z.enum(PIECE_TYPES),
  format: z.enum(PIECE_FORMATS).catch("post"),
  platform: z.string().max(30).default("Instagram"),
  title: z.string().min(1).max(140),
  hook: z.string().max(200).default(""),
  script: z.string().max(3000).default(""),
  caption: z.string().max(2200).default(""),
  hashtags: z.array(z.string().max(60)).max(30).default([]),
  cta: z.string().max(200).default(""),
  needs_real_testimonial: z.boolean().default(false),
});
const CampaignSchema = z.object({
  summary: z.string().max(1500).default(""),
  pieces: z.array(PieceSchema).min(3).max(60),
  emails: z.array(z.object({ day: z.number().int(), subject: z.string().max(150), body: z.string().max(4000), needs_real_testimonial: z.boolean().default(false) })).max(8).default([]),
});
export type Piece = z.infer<typeof PieceSchema>;
export type CampaignDraft = z.infer<typeof CampaignSchema>;

const TESTIMONIAL_WORDS = /testimoni|rese[ñn]a|opini[oó]n de (una |mi |la )?client|caso de [eé]xito|lo que dicen/i;
// a quoted sentence attributed to someone: "…" — Ana · «…», dice Laura · escribió: "…"
const QUOTE_ATTRIBUTED = /["“«][^"”»]{8,}["”»]\s*[,.]?\s*(?:[—–-]\s*\p{Lu}|(?:dice|dijo|escribi[oó]|cuenta|comenta|asegura)\s+\p{Lu})/u;
const SAYS_QUOTE = /(?:dice|dijo|escribi[oó]|cuenta|comenta|asegura)\s*:?\s*["“«][^"”»]{8,}["”»]/iu;
/** True when the text looks like a testimonial or puts words in a customer's mouth. */
export const looksLikeTestimonial = (text: string): boolean => TESTIMONIAL_WORDS.test(text) || QUOTE_ATTRIBUTED.test(text) || SAYS_QUOTE.test(text);
const MAX_SHARE = 0.6;

export function validateCampaign(x: unknown, days: number): { ok: true; value: CampaignDraft } | { ok: false; reason: string } {
  const p = CampaignSchema.safeParse(x);
  if (!p.success) return { ok: false, reason: "Formato inválido: " + p.error.issues.slice(0, 5).map((i) => i.path.join(".") + " " + i.message).join("; ") };
  const d = p.data;
  const bad = d.pieces.find((pc) => pc.day < 1 || pc.day > days);
  if (bad) return { ok: false, reason: `La pieza "${bad.title}" cae en el día ${bad.day} y la campaña dura ${days} días.` };
  for (const t of PIECE_TYPES) {
    const share = d.pieces.filter((pc) => pc.type === t).length / d.pieces.length;
    if (share === 0) return { ok: false, reason: `Falta contenido de tipo ${t}.` };
    if (share > MAX_SHARE) return { ok: false, reason: `Hay demasiado contenido de tipo ${t} (${Math.round(share * 100)} %). Ninguno debe pasar del 60 %.` };
  }
  const pieces = d.pieces
    .map((pc) => ({ ...pc, needs_real_testimonial: pc.needs_real_testimonial || looksLikeTestimonial([pc.title, pc.hook, pc.script, pc.caption, pc.cta].join("\n")) }))
    .sort((a, b) => a.day - b.day);
  const emails = d.emails
    .map((e) => ({ ...e, day: Math.min(days, Math.max(1, e.day)), needs_real_testimonial: e.needs_real_testimonial || looksLikeTestimonial(`${e.subject}\n${e.body}`) }))
    .sort((a, b) => a.day - b.day);
  return { ok: true, value: { ...d, pieces, emails } };
}

export interface ProductFacts {
  name: string;
  price: number | null;
  currency: string;
  description: string;
  benefits: string[];
  audience: string;
  buy_url: string;
  promotion: string;
}

export function productFacts(p: ProductFacts): string {
  return [
    `Nombre: ${p.name}`,
    p.price != null ? `Precio: ${p.price} ${p.currency}` : "Precio: no indicado (no menciones precio)",
    `Descripción: ${p.description || "—"}`,
    `Beneficios: ${p.benefits.length ? p.benefits.join("; ") : "—"}`,
    `Público: ${p.audience || "—"}`,
    `Enlace de compra: ${p.buy_url || "no indicado"}`,
    `Promoción: ${p.promotion || "ninguna (no inventes descuentos)"}`,
  ].join("\n");
}

export function campaignPrompt(i: { product: ProductFacts; goal: Goal; days: number; brand: BrandVoice }) {
  const perDay = i.days <= 7 ? "entre 7 y 10 piezas en total" : i.days <= 14 ? "entre 12 y 16 piezas en total" : "entre 18 y 24 piezas en total";
  const system = [
    "Eres estratega de social commerce. Creas campañas en español para vender un producto o servicio en Instagram, TikTok y Facebook.",
    `Objetivo: ${GOALS[i.goal]}. Duración: ${i.days} días (day va de 1 a ${i.days}). Ritmo: ${perDay}.`,
    "Mezcla tres tipos: educativo (enseña algo útil relacionado), conexion (historia personal, detrás de cámaras, valores) y venta (beneficios, objeciones, comparación, oferta, cierre). Ninguno puede pasar del 60 % de las piezas.",
    i.goal === "lanzamiento" ? "Estructura de lanzamiento: calentamiento (educa y conecta), apertura (anuncio y oferta), cierre (urgencia real solo si hay promoción con fecha)." : "Reparte las ventas a lo largo de la campaña, sin saturar.",
    "Formatos: reel, carrusel, historia, post o live. Para reels y lives escribe un guion hablado con gancho en los 2 primeros segundos. Guiones de máximo 700 caracteres y captions de máximo 500.",
    "Nunca inventes testimonios, reseñas, citas de clientas, cifras de resultados, estudios ni descuentos. Si una pieza es de testimonio, escribe una guía para pedirle uno a una clienta real y marca needs_real_testimonial=true.",
    "Usa el precio, el enlace y la promoción exactamente como vienen. Si no hay precio o promoción, no los menciones.",
    `Tono: ${i.brand.tone || "cercano y profesional"}. Cuenta: ${i.brand.handle || "la marca"}.`,
    "emails: secuencia de 3 a 5 correos de venta con asunto y cuerpo, con su día.",
    'Responde SOLO con JSON: {"summary":"...","pieces":[{"day":1,"type":"educativo|conexion|venta","format":"reel|carrusel|historia|post|live","platform":"Instagram|TikTok|Facebook","title":"...","hook":"...","script":"...","caption":"...","hashtags":["#..."],"cta":"...","needs_real_testimonial":false}],"emails":[{"day":1,"subject":"...","body":"..."}]}',
  ].join("\n");
  return { system, user: `PRODUCTO\n${productFacts(i.product)}\n\nPúblico de la marca: ${i.brand.audience || i.product.audience || "general"}` };
}
