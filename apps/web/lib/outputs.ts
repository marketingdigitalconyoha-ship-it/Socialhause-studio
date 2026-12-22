import type { Word } from "@sh/core/web";

export interface OutputStore {
  getOutput(id: string): Promise<{ id: string; user_id: string; status: string; plan: any; words: Word[] | null; file_path: string | null } | null>;
  update(id: string, patch: Record<string, unknown>): Promise<void>;
  requestRender(id: string): Promise<void>;
  setStatus(id: string, status: "aprobado" | "descartado"): Promise<void>;
  signedUrl(path: string, download?: string): Promise<string>;
}

export type Result = { status: number; body: unknown };
const err = (status: number, error: string): Result => ({ status, body: { error } });

/** Replaces caption text, keeping word timings when the count matches; otherwise spreads words evenly over the same span. */
export function applyTextEdit(words: Word[], text: string): Word[] {
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length || !tokens.length) return [];
  if (tokens.length === words.length) return words.map((w, i) => ({ ...w, w: tokens[i] }));
  const s = words[0].s;
  const e = words[words.length - 1].e;
  const step = (e - s) / tokens.length;
  return tokens.map((w, i) => ({ w, s: +(s + i * step).toFixed(3), e: +(s + (i + 1) * step).toFixed(3) }));
}

/** Shared logic of /api/outputs/[id]. The store is scoped to the signed-in user (RLS), so others' rows read as null. */
export async function handleOutput(store: OutputStore, id: string, method: string, body: any): Promise<Result> {
  const out = await store.getOutput(id);
  if (!out) return err(404, "Video no encontrado");

  if (method === "GET") {
    if (!["listo", "aprobado"].includes(out.status) || !out.file_path) return err(409, "Este video todavía no está listo.");
    if (!out.file_path.startsWith(`${out.user_id}/`)) return err(404, "Video no encontrado");
    return { status: 200, body: { url: await store.signedUrl(out.file_path, body?.download) } };
  }

  if (method === "PATCH") {
    if (body?.action === "approve" || body?.action === "discard") {
      if (out.status === "generando") return err(409, "Espera a que termine de generarse.");
      const status = body.action === "approve" ? "aprobado" : "descartado";
      await store.setStatus(id, status);
      return { status: 200, body: { status } };
    }
    return err(400, "Acción no válida");
  }

  if (method === "POST" && body?.action === "regenerate") {
    if (out.status === "generando") return err(409, "Este video ya se está generando.");
    if (body.fresh || !out.plan) {
      await store.update(id, { plan: null, words: null });
    } else {
      const hook = String(body.hook ?? out.plan.hook).slice(0, 120);
      const cta = String(body.cta ?? out.plan.cta).slice(0, 120);
      const words = typeof body.text === "string" && out.words ? applyTextEdit(out.words, body.text.slice(0, 5000)) : out.words;
      await store.update(id, { plan: { ...out.plan, hook, cta }, words });
    }
    await store.requestRender(id);
    return { status: 200, body: { status: "generando" } };
  }
  return err(405, "Método no permitido");
}
