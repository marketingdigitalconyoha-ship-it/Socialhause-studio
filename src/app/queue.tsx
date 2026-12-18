"use client";
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { PLATFORMS, STATUS_LABEL, type PlatformKey } from "@/lib/platforms";
import { markDone, removePost, retry } from "./actions";

export type QueuePost = {
  id: string;
  title: string;
  platform: PlatformKey;
  scheduledAt: string;
  pillar: string | null;
  caption: string;
  status: string;
  error: string | null;
  cover: string | null;
  download: string | null;
};

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

function dayLabel(d: Date) {
  const today = new Date();
  const tomorrow = new Date();
  tomorrow.setDate(today.getDate() + 1);
  if (dayKey(d) === dayKey(today)) return "Hoy";
  if (dayKey(d) === dayKey(tomorrow)) return "Mañana";
  const s = d.toLocaleDateString("es", { weekday: "long" });
  return s[0].toUpperCase() + s.slice(1);
}

export default function Queue({ posts }: { posts: QueuePost[] }) {
  const [plat, setPlat] = useState("");
  const [pillar, setPillar] = useState("");
  const [showDone, setShowDone] = useState(false);
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();

  const pillars = useMemo(() => [...new Set(posts.map((p) => p.pillar).filter(Boolean))].sort() as string[], [posts]);
  const finished = (s: string) => s === "published" || s === "done";
  const visible = posts.filter(
    (p) => (!plat || p.platform === plat) && (!pillar || p.pillar === pillar) && (showDone || !finished(p.status))
  );
  const next = posts.find((p) => p.status === "queued" && new Date(p.scheduledAt) >= new Date());
  const pend = posts.filter((p) => !finished(p.status));
  const manual = posts.filter((p) => p.status === "manual").length;

  const groups: { label: string; date: Date; items: QueuePost[] }[] = [];
  for (const p of visible) {
    const d = new Date(p.scheduledAt);
    const g = groups.find((x) => dayKey(x.date) === dayKey(d));
    if (g) g.items.push(p);
    else groups.push({ label: dayLabel(d), date: d, items: [p] });
  }

  const run = (fn: () => Promise<void>, ok: string) =>
    start(async () => {
      await fn();
      setMsg(ok);
      setTimeout(() => setMsg(""), 2000);
    });

  const copy = async (t: string) => {
    try {
      await navigator.clipboard.writeText(t);
      setMsg("Caption copiado");
    } catch {
      setMsg("No se pudo copiar");
    }
    setTimeout(() => setMsg(""), 2000);
  };

  return (
    <>
      <div className="stats">
        <div className="stat"><b>{pend.length}</b><span>en cola</span></div>
        <div className="stat"><b>{new Set(pend.map((p) => dayKey(new Date(p.scheduledAt)))).size}</b><span>días cubiertos</span></div>
        <div className="stat"><b>{posts.filter((p) => finished(p.status)).length}</b><span>publicados</span></div>
        {manual > 0 && <div className="stat" style={{ borderColor: "var(--acc)" }}><b>{manual}</b><span>te toca subir</span></div>}
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <select value={plat} onChange={(e) => setPlat(e.target.value)} style={{ width: "auto" }} aria-label="Red">
          <option value="">Todas las redes</option>
          {Object.entries(PLATFORMS).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}
        </select>
        <select value={pillar} onChange={(e) => setPillar(e.target.value)} style={{ width: "auto" }} aria-label="Pilar">
          <option value="">Todos los pilares</option>
          {pillars.map((g) => <option key={g}>{g}</option>)}
        </select>
        <label className="chip"><input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> Ver publicados</label>
        <span style={{ flex: 1 }} />
        <Link className="btn" href="/nuevo">+ Nuevo post</Link>
      </div>
      {msg && <p className="okc" role="status">{msg}</p>}

      {groups.length === 0 && (
        <div className="list" style={{ marginTop: 16 }}>
          <div className="empty">No hay posts en la cola. <Link href="/nuevo">Agrega el primero</Link>.</div>
        </div>
      )}

      {groups.map((g) => (
        <section key={dayKey(g.date)}>
          <div className="day">
            {g.label} <small>{g.date.toLocaleDateString("es", { day: "numeric", month: "short" })} · {g.items.length} posts</small>
          </div>
          <div className="list">
            {g.items.map((p) => {
              const pl = PLATFORMS[p.platform];
              const t = new Date(p.scheduledAt).toLocaleTimeString("es", { hour: "numeric", minute: "2-digit" });
              return (
                <div key={p.id} className={`item ${next?.id === p.id ? "next" : ""}`} style={{ opacity: finished(p.status) ? 0.55 : 1 }}>
                  {p.cover ? <img className="th" src={p.cover} alt="" /> : <div className="th">{p.title.trim()[0]?.toUpperCase()}</div>}
                  <div>
                    <div className="ti">{p.title}</div>
                    <div className="meta">
                      <span className="pill" style={{ color: pl.color, borderColor: pl.color }}>{pl.name}</span>
                      <span>{t}</span>
                      {p.pillar && <span className="tag">{p.pillar}</span>}
                      <span className="tag" style={{ color: p.status === "failed" ? "var(--bad)" : p.status === "manual" ? "var(--acc)" : undefined }}>
                        {next?.id === p.id ? "Sale próximo" : STATUS_LABEL[p.status]}
                      </span>
                    </div>
                    {p.error && <div className="hint err">{p.error}</div>}
                  </div>
                  <div className="act">
                    {p.download && <a href={p.download} target="_blank" rel="noreferrer">Descargar</a>}
                    <button onClick={() => copy(p.caption || p.title)}>Copiar</button>
                    {(p.status === "manual" || p.status === "failed") && (
                      <button disabled={pending} onClick={() => run(() => markDone(p.id), "Marcado como subido")}>Ya lo subí</button>
                    )}
                    {p.status === "failed" && (
                      <button disabled={pending} onClick={() => run(() => retry(p.id), "Lo intento otra vez")}>Reintentar</button>
                    )}
                    <button disabled={pending} onClick={() => run(() => removePost(p.id), "Post eliminado")}>Borrar</button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </>
  );
}
