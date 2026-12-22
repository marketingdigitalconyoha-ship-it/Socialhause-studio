"use client";
import { useEffect, useState } from "react";
import { approachById, type Word } from "@sh/core/web";
import AddToCalendar from "./AddToCalendar";

export interface Output {
  id: string;
  approach: number;
  version: number;
  status: string;
  plan: { hook: string; cta: string } | null;
  words: Word[] | null;
  error: string | null;
  duration: number | null;
  updated_at: string;
}

const LABEL: Record<string, [string, string]> = {
  generando: ["Generando", "fuchsia"],
  listo: ["Listo para revisar", ""],
  aprobado: ["Aprobado", "ok"],
  descartado: ["Descartado", ""],
  error: ["Error", "err"],
};

async function call(id: string, method: string, body?: object) {
  const res = await fetch(`/api/outputs/${id}`, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || "Algo falló.");
  return j;
}

export default function OutputCard({ output, onChange }: { output: Output; onChange: () => void }) {
  const a = approachById(output.approach);
  const [url, setUrl] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [hook, setHook] = useState(output.plan?.hook ?? "");
  const [cta, setCta] = useState(output.plan?.cta ?? "");
  const [text, setText] = useState((output.words ?? []).map((w) => w.w).join(" "));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const ready = output.status === "listo" || output.status === "aprobado";

  useEffect(() => {
    setUrl(null);
    if (ready) call(output.id, "GET").then((j) => setUrl(j.url)).catch(() => setUrl(null));
  }, [output.id, output.version, ready]);
  useEffect(() => {
    setHook(output.plan?.hook ?? "");
    setCta(output.plan?.cta ?? "");
    setText((output.words ?? []).map((w) => w.w).join(" "));
  }, [output.version]);

  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setErr(null);
    try {
      await fn();
      onChange();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function download() {
    await act(async () => {
      const r = await fetch(`/api/outputs/${output.id}?download=1`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      window.location.href = j.url;
    });
  }
  const [label, tone] = LABEL[output.status] ?? [output.status, ""];

  return (
    <article className="out">
      <div className="media">
        {output.status === "generando" ? (
          <div style={{ display: "grid", gap: 12, justifyItems: "center", padding: 20, textAlign: "center" }}>
            <div className="spinner" />
            <span className="small">Editando este video…</span>
          </div>
        ) : url ? (
          <video src={url} controls playsInline preload="metadata" />
        ) : output.status === "error" ? (
          <span className="small" style={{ padding: 20, textAlign: "center" }}>{output.error || "No pudimos crear este video."}</span>
        ) : (
          <span className="small">{output.status === "descartado" ? "Descartado" : "Cargando…"}</span>
        )}
      </div>
      <div className="meta">
        <div className="row">
          <b>{output.approach}. {a?.label}</b>
          <span className={`pill ${tone}`}>{label}</span>
        </div>
        <span className="small muted">
          {output.duration ? `${Math.round(output.duration)} s · ` : ""}Versión {output.version}
          {output.plan?.hook ? ` · Gancho: “${output.plan.hook}”` : ""}
        </span>
        {err && <div className="alert err small">{err}</div>}
        <div className="acts">
          {ready && output.status !== "aprobado" && <button className="btn sm" disabled={busy} onClick={() => act(() => call(output.id, "PATCH", { action: "approve" }))}>Aprobar</button>}
          {ready && <button className="btn dark sm" disabled={busy} onClick={download}>Descargar</button>}
          {output.status === "aprobado" && <AddToCalendar kind="output" id={output.id} />}
          {output.status !== "generando" && <button className="btn ghost sm" disabled={busy} onClick={() => setEditing((v) => !v)}>{editing ? "Cerrar edición" : "Editar"}</button>}
          {ready && output.status !== "descartado" && <button className="btn line sm" disabled={busy} onClick={() => act(() => call(output.id, "PATCH", { action: "discard" }))}>Descartar</button>}
        </div>
        {editing && (
          <div className="editor">
            {output.plan && (
              <>
                <label className="f">
                  Gancho en pantalla
                  <input className="i" value={hook} maxLength={120} onChange={(e) => setHook(e.target.value)} />
                </label>
                <label className="f">
                  Llamado a la acción
                  <input className="i" value={cta} maxLength={120} onChange={(e) => setCta(e.target.value)} />
                </label>
                <label className="f">
                  Texto de los subtítulos
                  <textarea className="i" value={text} onChange={(e) => setText(e.target.value)} />
                  <span>Corrige palabras mal escritas. Si mantienes el mismo número de palabras, conservan su tiempo exacto.</span>
                </label>
                <button className="btn sm" disabled={busy} onClick={() => act(async () => { await call(output.id, "POST", { action: "regenerate", hook, cta, text }); setEditing(false); })}>
                  Aplicar cambios
                </button>
              </>
            )}
            <button className="btn line sm" disabled={busy} onClick={() => act(async () => { await call(output.id, "POST", { action: "regenerate", fresh: true }); setEditing(false); })}>
              Crear una versión nueva con IA
            </button>
          </div>
        )}
      </div>
    </article>
  );
}
