"use client";
import { useState } from "react";
import Link from "next/link";
import type { Summary, Breakdown, PostPerf, Kpis } from "@sh/core/web";

const nf = new Intl.NumberFormat("es");
const n = (x: number | null | undefined) => (x == null ? "—" : nf.format(x));
const pct = (x: number | null) => (x == null ? "—" : `${(x * 100).toLocaleString("es", { maximumFractionDigits: 1 })} %`);
const money = (r: Record<string, number>) => {
  const e = Object.entries(r);
  return e.length ? e.map(([c, v]) => new Intl.NumberFormat("es", { style: "currency", currency: c, maximumFractionDigits: 0 }).format(v)).join(" · ") : "—";
};
const LABEL: Record<string, string> = { reel: "Reel", short: "Short", carrusel: "Carrusel", historia: "Historia", post: "Post", live: "Live", educativo: "Educativo", conexion: "Conexión", venta: "Venta" };
const label = (k: string) => LABEL[k] ?? k;

function delta(cur: number | null, prev: number | null) {
  if (cur == null || prev == null || prev === 0) return null;
  const d = (cur - prev) / prev;
  return <span className="small" style={{ color: d >= 0 ? "var(--ok)" : "var(--err)", fontWeight: 600 }}>{d >= 0 ? "▲" : "▼"} {Math.abs(d * 100).toLocaleString("es", { maximumFractionDigits: 0 })} % vs. periodo anterior</span>;
}

function Kpi({ title, value, cur, prev, hint }: { title: string; value: string; cur?: number | null; prev?: number | null; hint?: string }) {
  return (
    <div className="stat">
      <span className="small muted">{title}</span>
      <b>{value}</b>
      {cur !== undefined ? delta(cur ?? null, prev ?? null) : null}
      {hint && <span className="small muted" style={{ display: "block" }}>{hint}</span>}
    </div>
  );
}

/** Daily views (sum of daily deltas): single series, one hue, crosshair + tooltip on hover. */
function ViewsChart({ data }: { data: { day: string; views: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  if (data.length < 2) return <p className="muted small">Cuando tengamos al menos dos días de estadísticas verás aquí la evolución de tus reproducciones.</p>;
  const W = 720, H = 220, L = 48, R = 12, T = 14, B = 28;
  const max = Math.max(...data.map((d) => d.views), 1);
  const nice = Math.pow(10, Math.floor(Math.log10(max)));
  const top = Math.ceil(max / nice) * nice;
  const x = (i: number) => L + (i * (W - L - R)) / (data.length - 1);
  const y = (v: number) => T + (1 - v / top) * (H - T - B);
  const line = data.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d.views).toFixed(1)}`).join("");
  const area = `${line}L${x(data.length - 1)},${y(0)}L${x(0)},${y(0)}Z`;
  const ticks = [0, top / 2, top];
  const fmtDay = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("es", { day: "numeric", month: "short" });
  const h = hover == null ? null : data[hover];
  return (
    <div style={{ position: "relative" }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Reproducciones por día" onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const px = ((e.clientX - r.left) / r.width) * W;
          setHover(Math.max(0, Math.min(data.length - 1, Math.round(((px - L) / (W - L - R)) * (data.length - 1)))));
        }}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth={1} />
            <text x={L - 8} y={y(t) + 4} textAnchor="end" fontSize={11} fill="var(--mut)">{nf.format(t)}</text>
          </g>
        ))}
        <text x={L} y={H - 8} fontSize={11} fill="var(--mut)">{fmtDay(data[0].day)}</text>
        <text x={W - R} y={H - 8} fontSize={11} fill="var(--mut)" textAnchor="end">{fmtDay(data[data.length - 1].day)}</text>
        <path d={area} fill="var(--fuchsia-soft)" />
        <path d={line} fill="none" stroke="#c4006b" strokeWidth={2} strokeLinejoin="round" />
        {h && (
          <g>
            <line x1={x(hover!)} x2={x(hover!)} y1={T} y2={y(0)} stroke="var(--mut)" strokeWidth={1} strokeDasharray="3 3" />
            <circle cx={x(hover!)} cy={y(h.views)} r={5} fill="#c4006b" stroke="var(--white)" strokeWidth={2} />
          </g>
        )}
      </svg>
      {h && (
        <div role="status" style={{ position: "absolute", top: 0, left: `${(x(hover!) / W) * 100}%`, transform: `translateX(${hover! > data.length / 2 ? "-105%" : "5%"})`, background: "var(--ink)", color: "#fff", borderRadius: 10, padding: "6px 10px", fontSize: 13, pointerEvents: "none", whiteSpace: "nowrap" }}>
          {fmtDay(h.day)} · <b>{n(h.views)}</b> reproducciones
        </div>
      )}
      <details style={{ marginTop: 8 }}>
        <summary className="small muted" style={{ cursor: "pointer" }}>Ver como tabla</summary>
        <table className="small" style={{ width: "100%", borderCollapse: "collapse", marginTop: 6 }}>
          <tbody>{data.map((d) => <tr key={d.day}><td>{fmtDay(d.day)}</td><td style={{ textAlign: "right" }}>{n(d.views)}</td></tr>)}</tbody>
        </table>
      </details>
    </div>
  );
}

/** Engagement rate by group: one-series horizontal bars, values written as text next to each bar. */
function Bars({ title, rows }: { title: string; rows: Breakdown[] }) {
  const withRate = rows.filter((r) => r.rate != null);
  const max = Math.max(...withRate.map((r) => r.rate!), 0.0001);
  return (
    <section className="card">
      <h3 style={{ fontSize: 22, marginBottom: 4 }}>{title}</h3>
      <p className="small muted" style={{ margin: "0 0 12px" }}>Tasa de interacción promedio (interacciones ÷ reproducciones).</p>
      {!rows.length ? <p className="small muted">Sin publicaciones en este periodo.</p> : (
        <div style={{ display: "grid", gap: 10 }}>
          {rows.map((r) => (
            <div key={r.key} title={`${label(r.key)}: ${pct(r.rate)} · ${r.posts} publicaciones · ${n(r.views)} reproducciones`}>
              <div className="small" style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <span><b>{label(r.key)}</b> <span className="muted">· {r.posts} {r.posts === 1 ? "publicación" : "publicaciones"}</span></span>
                <span style={{ fontWeight: 600 }}>{pct(r.rate)}</span>
              </div>
              <div style={{ height: 10, background: "var(--gray)", borderRadius: 4, marginTop: 4 }}>
                {r.rate != null && <div style={{ width: `${Math.max(2, (r.rate / max) * 100)}%`, height: "100%", background: "#c4006b", borderRadius: "0 4px 4px 0" }} />}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function PostTable({ title, posts }: { title: string; posts: PostPerf[] }) {
  return (
    <section className="card" style={{ overflowX: "auto" }}>
      <h3 style={{ fontSize: 22, marginBottom: 10 }}>{title}</h3>
      {!posts.length ? <p className="small muted">Aún no hay publicaciones con estadísticas.</p> : (
        <table className="small" style={{ width: "100%", borderCollapse: "collapse", minWidth: 560 }}>
          <thead><tr className="muted" style={{ textAlign: "left" }}><th>Publicación</th><th>Red</th><th style={{ textAlign: "right" }}>Reproducciones</th><th style={{ textAlign: "right" }}>Interacciones</th><th style={{ textAlign: "right" }}>Tasa</th></tr></thead>
          <tbody>
            {posts.map((p) => (
              <tr key={p.id} style={{ borderTop: "1px solid var(--line)" }}>
                <td style={{ padding: "8px 8px 8px 0" }}><b>{p.title}</b><br /><span className="muted">{label(p.format)}{p.type ? ` · ${label(p.type)}` : ""} · {p.block}</span></td>
                <td>{p.platform}</td>
                <td style={{ textAlign: "right" }}>{n(p.views)}</td>
                <td style={{ textAlign: "right" }}>{n(p.interactions)}</td>
                <td style={{ textAlign: "right", fontWeight: 600 }}>{pct(p.rate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

type Report = { id: string; created_at: string; report: any } | null;

function Recommendations({ days, minPosts, have, initial }: { days: number; minPosts: number; have: number; initial: Report }) {
  const [rep, setRep] = useState<any>(initial?.report ?? null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [added, setAdded] = useState<Record<number, string>>({});
  const run = async () => {
    setBusy(true); setErr("");
    const r = await fetch("/api/insights", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ days }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setErr(j.error || "No pudimos generar recomendaciones.");
    setRep(j.report);
  };
  const toCalendar = async (i: number, rec: any) => {
    const r = await fetch("/api/calendar/idea", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(rec) });
    const j = await r.json().catch(() => ({}));
    setAdded((a) => ({ ...a, [i]: r.ok ? "ok" : j.error || "Error" }));
  };
  const enough = have >= minPosts;
  return (
    <section className="card" style={{ borderColor: "var(--fuchsia)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
        <div>
          <h2 style={{ fontSize: 28 }}>Qué crear después</h2>
          <p className="small muted" style={{ margin: "4px 0 0" }}>La IA solo usa tus cifras reales de este periodo. Si cita un número que no está en tus datos, la respuesta se descarta.</p>
        </div>
        <button className="btn" onClick={run} disabled={busy || !enough}>{busy ? "Analizando…" : rep ? "Actualizar recomendaciones" : "Generar recomendaciones"}</button>
      </div>
      {!enough && <p className="alert" style={{ marginTop: 14 }}>Necesitas al menos {minPosts} publicaciones con estadísticas en este periodo (tienes {have}). Publica desde el Calendario con tus redes conectadas y vuelve en unos días.</p>}
      {err && <p className="alert err" style={{ marginTop: 14 }} role="alert">{err}</p>}
      {rep && (
        <div style={{ marginTop: 16, display: "grid", gap: 14 }}>
          <p style={{ margin: 0 }}>{rep.summary}</p>
          <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))" }}>
            {rep.recommendations?.map((r: any, i: number) => (
              <article key={i} style={{ border: "1px solid var(--line)", borderRadius: 16, padding: 16, display: "grid", gap: 8, alignContent: "start" }}>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <span className="pill dark">{label(r.format)}</span>
                  <span className="pill">{r.platform}</span>
                  {r.type && <span className={`pill ${r.type}`}>{label(r.type)}</span>}
                </div>
                <b style={{ fontSize: 17 }}>{r.title}</b>
                <span className="small"><b>Por qué:</b> {r.why}</span>
                <span className="small"><b>Haz esto:</b> {r.action}</span>
                {r.hooks?.length > 0 && <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{r.hooks.map((h: string, k: number) => <li key={k}>“{h}”</li>)}</ul>}
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
                  {r.format === "carrusel" && <Link className="btn line sm" href={`/carruseles/nuevo?topic=${encodeURIComponent(`${r.title}. ${r.action}`)}`}>Crear carrusel</Link>}
                  {r.format !== "carrusel" && <Link className="btn line sm" href="/nuevo">Crear video</Link>}
                  <button className="btn line sm" onClick={() => toCalendar(i, r)} disabled={added[i] === "ok"}>{added[i] === "ok" ? "✓ En el calendario (borrador)" : "Agregar al calendario"}</button>
                </div>
                {added[i] && added[i] !== "ok" && <span className="small" style={{ color: "var(--err)" }}>{added[i]}</span>}
              </article>
            ))}
          </div>
          {rep.stop_doing?.length > 0 && (
            <div><b className="small">Conviene dejar de hacer</b><ul className="small" style={{ margin: "4px 0 0", paddingLeft: 18 }}>{rep.stop_doing.map((s: string, i: number) => <li key={i}>{s}</li>)}</ul></div>
          )}
          {rep.generated_at && <span className="small muted">Generado el {new Date(rep.generated_at).toLocaleString("es")} con {rep.posts} publicaciones.</span>}
        </div>
      )}
    </section>
  );
}

export default function Analytics({ summary: s, days, minPosts, report }: { summary: Summary; days: number; minPosts: number; report: Report }) {
  const k: Kpis = s.kpis, p: Kpis = s.previous;
  const followers = Object.entries(s.followers.byPlatform);
  return (
    <div style={{ display: "grid", gap: 22 }}>
      <div className="stats" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))", marginBottom: 0 }}>
        <Kpi title="Videos creados" value={n(k.videosCreated)} cur={k.videosCreated} prev={p.videosCreated} />
        <Kpi title="Videos publicados" value={n(k.videosPublished)} cur={k.videosPublished} prev={p.videosPublished} hint={`${n(k.posts)} publicaciones en total`} />
        <Kpi title="Reproducciones" value={n(k.views)} cur={k.views} prev={p.views} />
        <Kpi title="Alcance" value={n(k.reach)} cur={k.reach} prev={p.reach} hint="Instagram y Facebook" />
        <Kpi title="Interacciones" value={n(k.interactions)} cur={k.interactions} prev={p.interactions} hint="Me gusta, comentarios, compartidos y guardados" />
        <Kpi title="Seguidores nuevos" value={k.newFollowers == null ? "—" : (k.newFollowers > 0 ? "+" : "") + n(k.newFollowers)} hint={followers.length ? followers.map(([pl, v]) => `${pl} ${v > 0 ? "+" : ""}${nf.format(v)}`).join(" · ") : "Se calcula desde el segundo día de datos"} />
        <Kpi title="Clics en enlaces" value={n(k.clicks)} cur={k.clicks} prev={p.clicks} />
        <Kpi title="Ventas" value={n(k.sales)} cur={k.sales} prev={p.sales} hint={money(k.revenue)} />
      </div>
      <section className="card">
        <h3 style={{ fontSize: 22, marginBottom: 10 }}>Reproducciones por día</h3>
        <ViewsChart data={s.daily} />
      </section>
      <Recommendations days={days} minPosts={minPosts} have={s.postsWithMetrics} initial={report} />
      <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
        <Bars title="Por formato" rows={s.byFormat} />
        <Bars title="Por tipo de contenido" rows={s.byType} />
        <Bars title="Por red" rows={s.byPlatform} />
        <Bars title="Por horario" rows={s.byBlock} />
      </div>
      <PostTable title="Lo que mejor funcionó" posts={s.top} />
      {s.bottom.length > 0 && <PostTable title="Lo que menos funcionó" posts={s.bottom} />}
    </div>
  );
}
