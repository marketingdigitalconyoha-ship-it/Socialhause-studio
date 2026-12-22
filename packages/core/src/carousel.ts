import { z } from "zod";
import { looksLikeTestimonial } from "./campaign";

export type CarouselStyle = "minimalista" | "editorial" | "beauty" | "luxury" | "educativo" | "motivacional" | "comercial";

export interface StyleDef {
  id: CarouselStyle;
  label: string;
  bg: string;
  ink: string;
  accent: string;
  soft: string;
  titleFont: string;
  bodyFont: string;
  layout: "center" | "left" | "split";
  voice: string;
}

export const CAROUSEL_STYLES: StyleDef[] = [
  { id: "minimalista", label: "Minimalista", bg: "#ffffff", ink: "#0b0b0c", accent: "#e6007e", soft: "#f2f2f3", titleFont: "Inter", bodyFont: "Inter", layout: "left", voice: "Frases cortas, mucho aire, una idea por diapositiva." },
  { id: "editorial", label: "Editorial", bg: "#f7f5f2", ink: "#141414", accent: "#e6007e", soft: "#e9e4dc", titleFont: "Playfair Display", bodyFont: "Inter", layout: "left", voice: "Tono de revista: títulos elegantes y párrafos breves con criterio." },
  { id: "beauty", label: "Beauty aesthetic", bg: "#fbe9ef", ink: "#3a1f2b", accent: "#d63384", soft: "#ffffff", titleFont: "Cormorant Garamond", bodyFont: "Josefin Sans", layout: "center", voice: "Suave, sensorial y cálido, con rituales y detalles." },
  { id: "luxury", label: "Luxury", bg: "#0b0b0c", ink: "#f5f1e8", accent: "#e6007e", soft: "#1c1c1f", titleFont: "DM Serif Display", bodyFont: "Raleway", layout: "center", voice: "Exclusivo y seguro, pocas palabras con peso." },
  { id: "educativo", label: "Educativo", bg: "#ffffff", ink: "#111827", accent: "#e6007e", soft: "#fde6f2", titleFont: "Poppins", bodyFont: "Inter", layout: "left", voice: "Claro y paso a paso, con listas y ejemplos concretos." },
  { id: "motivacional", label: "Motivacional", bg: "#e6007e", ink: "#ffffff", accent: "#0b0b0c", soft: "#ff4fa6", titleFont: "Bebas Neue", bodyFont: "Montserrat", layout: "center", voice: "Energía, frases que empujan a actuar, segunda persona." },
  { id: "comercial", label: "Comercial", bg: "#0b0b0c", ink: "#ffffff", accent: "#e6007e", soft: "#26262b", titleFont: "Archivo Black", bodyFont: "Inter", layout: "split", voice: "Problema, beneficio, prueba y oferta, directo a la compra." },
];
export const styleById = (id: string): StyleDef => CAROUSEL_STYLES.find((s) => s.id === id) ?? CAROUSEL_STYLES[0];

export const SLIDE_KINDS = ["portada", "contenido", "consejo", "cta"] as const;
export type SlideKind = (typeof SLIDE_KINDS)[number];

const SlideSchema = z.object({
  kind: z.enum(SLIDE_KINDS).catch("contenido"),
  title: z.string().max(140).default(""),
  body: z.string().max(600).default(""),
  bullets: z.array(z.string().max(160)).max(6).default([]),
});
const DraftSchema = z.object({
  title: z.string().min(1).max(120),
  slides: z.array(SlideSchema).min(1),
  caption: z.string().max(2200).default(""),
  hashtags: z.array(z.string().max(60)).max(30).default([]),
});
export type Slide = z.infer<typeof SlideSchema>;
export type CarouselDraft = z.infer<typeof DraftSchema> & { needs_real_testimonial: boolean };

export const MIN_SLIDES = 5;
export const MAX_SLIDES = 10;

/** Normalizes the model's carousel: cover first, a single CTA last, 5–10 slides. */
export function validateCarousel(x: unknown): { ok: true; value: CarouselDraft } | { ok: false; reason: string } {
  const p = DraftSchema.safeParse(x);
  if (!p.success) return { ok: false, reason: "Formato inválido: " + p.error.issues.map((i) => i.path.join(".") + " " + i.message).join("; ") };
  const d = p.data;
  const ctas = d.slides.filter((s) => s.kind === "cta");
  let rest = d.slides.filter((s) => s.kind !== "cta");
  if (rest.length + 1 < MIN_SLIDES) return { ok: false, reason: `Necesito entre ${MIN_SLIDES} y ${MAX_SLIDES} diapositivas y llegaron ${d.slides.length}.` };
  rest = rest.slice(0, MAX_SLIDES - 1);
  rest[0] = { ...rest[0], kind: "portada" };
  for (let i = 1; i < rest.length; i++) if (rest[i].kind === "portada") rest[i] = { ...rest[i], kind: "contenido" };
  const cta = ctas[ctas.length - 1] ?? { kind: "cta" as const, title: "¿Te sirvió?", body: "Guárdalo y compártelo con alguien que lo necesite.", bullets: [] };
  const hashtags = d.hashtags.map((h) => (h.startsWith("#") ? h : `#${h}`).replace(/\s+/g, ""));
  const all = [...rest, cta];
  const needs_real_testimonial = looksLikeTestimonial(all.map((x) => [x.title, x.body, ...x.bullets].join("\n")).join("\n") + "\n" + d.caption);
  return { ok: true, value: { ...d, slides: all, hashtags, needs_real_testimonial } };
}

export interface BrandVoice {
  tone: string;
  audience: string;
  handle: string;
}

export function carouselPrompt(i: { source: { kind: "tema" | "proyecto" | "producto"; text: string }; style: CarouselStyle; slides: number; brand: BrandVoice }) {
  const s = styleById(i.style);
  const n = Math.min(MAX_SLIDES, Math.max(MIN_SLIDES, Math.round(i.slides)));
  const system = [
    "Eres estratega de contenido para Instagram y escribes carruseles en español que se guardan y se comparten.",
    `Escribe exactamente ${n} diapositivas. Estilo "${s.label}": ${s.voice}`,
    "Diapositiva 1 (kind \"portada\"): un título gancho de máximo 9 palabras que prometa un resultado o abra curiosidad. body opcional de una línea.",
    "Diapositivas intermedias (kind \"contenido\" o \"consejo\"): una idea por diapositiva, título de máximo 8 palabras, body de máximo 220 caracteres o hasta 4 bullets cortos.",
    `Última diapositiva (kind "cta"): llamado a la acción claro (guardar, comentar, escribir por DM o comprar) mencionando ${i.brand.handle || "la cuenta"}.`,
    `Tono: ${i.brand.tone || "cercano y profesional"}. Público: ${i.brand.audience || "general"}.`,
    "No inventes datos, cifras, estudios, precios, testimonios, citas de clientas ni promociones. Usa solo la información de la fuente. Si el enfoque pide un testimonio, deja una diapositiva que diga dónde va el testimonio real, sin escribirlo.",
    "caption: 3 a 6 líneas que amplían el carrusel y cierran con el CTA. hashtags: de 8 a 15 relevantes en español.",
    'Responde SOLO con JSON: {"title":"...","slides":[{"kind":"portada|contenido|consejo|cta","title":"...","body":"...","bullets":["..."]}],"caption":"...","hashtags":["#..."]}',
  ].join("\n");
  const label = { tema: "TEMA", proyecto: "TRANSCRIPCIÓN DE MIS VIDEOS", producto: "PRODUCTO" }[i.source.kind];
  return { system, user: `${label}:\n${i.source.text}` };
}
