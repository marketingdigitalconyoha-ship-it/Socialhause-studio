/** Small Claude client for JSON answers (fetch only, safe to import anywhere; call it server-side). */
export class AiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiError";
  }
}

export type Check<T> = (x: unknown) => { ok: true; value: T } | { ok: false; reason: string };

export interface ClaudeJsonOpts<T> {
  system: string;
  user: string;
  validate: Check<T>;
  apiKey: string;
  model?: string;
  fetchFn?: typeof fetch;
  maxTokens?: number;
  /** Per-attempt time limit. */
  timeoutMs?: number;
}

export function extractJson(text: string): unknown {
  const m = text.match(/[\[{][\s\S]*[\]}]/);
  if (!m) throw new Error("sin JSON");
  return JSON.parse(m[0]);
}

export async function callClaudeJson<T>(o: ClaudeJsonOpts<T>): Promise<T> {
  const fetchFn = o.fetchFn ?? fetch;
  const messages: { role: "user" | "assistant"; content: string }[] = [{ role: "user", content: o.user }];
  for (let attempt = 0; attempt < 2; attempt++) {
    const ctrl = new AbortController();
    const timer = o.timeoutMs ? setTimeout(() => ctrl.abort(), o.timeoutMs) : null;
    let res: Response;
    try {
      res = await fetchFn("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": o.apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({ model: o.model ?? "claude-sonnet-4-5", max_tokens: o.maxTokens ?? 4000, system: o.system, messages }),
        signal: ctrl.signal,
      });
    } catch {
      if (attempt === 1) throw new AiError("La IA tardó demasiado en responder. Intenta de nuevo.");
      continue;
    } finally {
      if (timer) clearTimeout(timer);
    }
    if (!res.ok) {
      if (attempt === 1) throw new AiError(res.status === 429 ? "La IA está saturada. Intenta en un minuto." : "La IA no respondió. Intenta de nuevo.");
      continue;
    }
    const j: any = await res.json();
    const text = (j.content ?? []).map((c: any) => c.text ?? "").join("");
    let reason: string;
    if (j.stop_reason === "max_tokens") {
      messages.push({ role: "assistant", content: text || "(vacío)" }, { role: "user", content: "Tu respuesta se cortó por ser demasiado larga. Repite el JSON completo pero más breve: textos más cortos y menos piezas." });
      continue;
    }
    try {
      const r = o.validate(extractJson(text));
      if (r.ok) return r.value;
      reason = r.reason;
    } catch {
      reason = "La respuesta no era JSON válido.";
    }
    messages.push({ role: "assistant", content: text || "(vacío)" }, { role: "user", content: `No sirve: ${reason} Corrígelo y responde solo con el JSON.` });
  }
  throw new AiError("No pudimos generar este contenido. Intenta de nuevo.");
}
