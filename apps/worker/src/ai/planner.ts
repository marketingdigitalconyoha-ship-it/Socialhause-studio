import { APPROACHES, approachById, validatePlan, type EditPlan, type Word, type ApproachId } from "@sh/core";
import { UserError } from "../errors";

export interface PlanInput {
  approach: ApproachId;
  transcripts: { index: number; duration: number; words: Word[] }[];
  brand: { tone: string; audience: string; handle: string };
  /** Extra instruction when a previous plan came out too short after cleanup. */
  feedback?: string;
}
export interface PlannerOpts {
  apiKey?: string;
  model?: string;
  fetchFn?: typeof fetch;
}

/** Groups words into short timed phrases the model can choose from. */
export function phrases(words: Word[]): { s: number; e: number; text: string }[] {
  const out: { s: number; e: number; text: string }[] = [];
  let cur: Word[] = [];
  const flush = () => {
    if (cur.length) out.push({ s: cur[0].s, e: cur[cur.length - 1].e, text: cur.map((w) => w.w).join(" ") });
    cur = [];
  };
  for (const w of words) {
    const prev = cur[cur.length - 1];
    if (prev && (w.s - prev.e > 0.7 || cur.length >= 18)) flush();
    cur.push(w);
    if (/[.!?…]$/.test(w.w)) flush();
  }
  flush();
  return out;
}

function systemPrompt(input: PlanInput): string {
  const a = approachById(input.approach)!;
  return [
    "Eres editora de videos cortos verticales para Instagram Reels, TikTok y YouTube Shorts.",
    `Vas a armar el video "${a.label}". Enfoque: ${a.brief}`,
    `Duración total: entre ${a.minSec} y ${a.maxSec} segundos.`,
    `Marca: ${input.brand.handle || "sin usuario"}. Tono: ${input.brand.tone || "cercano y profesional"}. Público: ${input.brand.audience || "general"}.`,
    "Elige fragmentos de las transcripciones usando SOLO los tiempos que aparecen. Corta en límites de frase. Puedes combinar fragmentos de distintos videos y reordenarlos para que la historia fluya.",
    "El primer fragmento debe funcionar como gancho. Marca zoom=true en 1 de cada 3 fragmentos aproximadamente, en los momentos más intensos.",
    "El gancho en pantalla y el CTA van en español, de máximo 8 palabras cada uno. emphasis lista de 2 a 6 palabras clave que se dicen en el video.",
    'Responde SOLO con JSON: {"approach":N,"segments":[{"source":N,"start":seg,"end":seg,"zoom":bool}],"hook":"...","cta":"...","emphasis":["..."]}',
  ].join("\n");
}

function userPrompt(input: PlanInput): string {
  return input.transcripts
    .map((t) => `VIDEO source=${t.index} (duración ${t.duration.toFixed(1)} s)\n` + phrases(t.words).map((p) => `[${p.s.toFixed(2)}-${p.e.toFixed(2)}] ${p.text}`).join("\n"))
    .join("\n\n");
}

const extractJson = (text: string): unknown => {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) throw new Error("sin JSON");
  return JSON.parse(m[0]);
};

export async function planEdits(input: PlanInput, o: PlannerOpts = {}): Promise<EditPlan> {
  const apiKey = o.apiKey ?? process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("Falta ANTHROPIC_API_KEY");
  const fetchFn = o.fetchFn ?? fetch;
  const model = o.model ?? process.env.ANTHROPIC_MODEL ?? "claude-sonnet-4-5";
  const sources = input.transcripts.map((t) => ({ index: t.index, duration: t.duration }));
  const first = userPrompt(input) + (input.feedback ? `\n\nIMPORTANTE: ${input.feedback}` : "");
  const messages: { role: "user" | "assistant"; content: string }[] = [{ role: "user", content: first }];

  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetchFn("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model, max_tokens: 2000, system: systemPrompt(input), messages }),
    });
    if (!res.ok) {
      if (attempt === 1) throw new UserError("El servicio de IA no respondió. Intenta regenerar este video.");
      continue;
    }
    const j: any = await res.json();
    const text = (j.content ?? []).map((c: any) => c.text ?? "").join("");
    let reason: string;
    try {
      const r = validatePlan({ ...(extractJson(text) as object), approach: input.approach }, sources);
      if (r.ok) return r.plan;
      reason = r.reason;
    } catch {
      reason = "La respuesta no era JSON válido.";
    }
    messages.push({ role: "assistant", content: text }, { role: "user", content: `Ese plan no sirve: ${reason} Corrígelo y responde solo con el JSON.` });
  }
  throw new UserError("No pudimos armar este video. Intenta regenerarlo.");
}

export { APPROACHES };
