"use client";
import { useState } from "react";
import Link from "next/link";
import { GOALS, PIECE_TYPES, type CampaignDraft, type Piece } from "@sh/core/web";

const TYPE: Record<string, string> = { educativo: "Educativo", conexion: "Conexión", venta: "Venta" };
const FORMAT: Record<string, string> = { reel: "Reel", carrusel: "Carrusel", historia: "Historia", post: "Post", live: "Live" };

function Copy({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button className="btn line sm" onClick={async () => { try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); } catch {} }}>
      {done ? "Copiado ✓" : "Copiar"}
    </button>
  );
}

export default function CampaignView({ campaign }: { campaign: { id: string; name: string; goal: keyof typeof GOALS; days: number; plan: CampaignDraft; product_id: string; products: { name: string } | null } }) {
  const plan = campaign.plan;
  const [filter, setFilter] = useState<string>("todas");
  const pieces = plan.pieces.filter((p) => filter === "todas" || p.type === filter);
  const byDay = new Map<number, Piece[]>();
  pieces.forEach((p) => byDay.set(p.day, [...(byDay.get(p.day) ?? []), p]));
  const total = plan.pieces.length;
  const brief = (p: Piece) => `${p.title}\nGancho: ${p.hook}\n${p.script}`.slice(0, 1400);

  return (
    <>
      <div className="head">
        <div>
          <Link href={`/productos/${campaign.product_id}`} className="small muted">← {campaign.products?.name ?? "Producto"}</Link>
          <h1 style={{ marginTop: 8 }}>{campaign.name}</h1>
          <p>{GOALS[campaign.goal]} · {campaign.days} días · {total} piezas · {plan.emails.length} correos</p>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1.4fr) minmax(0,1fr)", gap: 22, marginBottom: 26 }} className="camp-top">
        <div className="card"><h3 style={{ marginBottom: 10 }}>Estrategia</h3><p style={{ whiteSpace: "pre-wrap" }}>{plan.summary}</p></div>
        <div className="card mix">
          <h3 style={{ marginBottom: 6 }}>Mezcla de contenido</h3>
          {PIECE_TYPES.map((t) => {
            const n = plan.pieces.filter((p) => p.type === t).length;
            return (
              <div className="mix-row" key={t}>
                <span className={`pill ${t}`}>{TYPE[t]}</span>
                <div className="bar"><i style={{ width: `${(n / total) * 100}%` }} /></div>
                <b>{Math.round((n / total) * 100)}%</b>
              </div>
            );
          })}
          <span className="small muted">Las piezas guardan su día. En la fase 3 se programan en el calendario.</span>
        </div>
      </div>

      <div className="tabs" style={{ marginBottom: 8 }}>
        {["todas", ...PIECE_TYPES].map((t) => <button key={t} aria-pressed={filter === t} onClick={() => setFilter(t)}>{t === "todas" ? "Todas" : TYPE[t]}</button>)}
      </div>

      {[...byDay.entries()].map(([day, list]) => (
        <div className="day" key={day}>
          <b><small>Día</small>{day}</b>
          <div>
            {list.map((p, i) => (
              <article className="piece" key={i}>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <span className={`pill ${p.type}`}>{TYPE[p.type]}</span>
                  <span className="pill">{FORMAT[p.format]}</span>
                  <span className="small muted">{p.platform}</span>
                </div>
                <h3>{p.title}</h3>
                {p.needs_real_testimonial && <div className="alert small">Pide este testimonio a una clienta real y usa sus palabras. No publiques un testimonio inventado.</div>}
                {p.hook && <p><b>Gancho:</b> {p.hook}</p>}
                {p.script && (
                  <details>
                    <summary style={{ cursor: "pointer", fontWeight: 600 }}>{p.format === "reel" || p.format === "live" ? "Guion" : "Contenido"}</summary>
                    <pre style={{ marginTop: 8 }}>{p.script}</pre>
                  </details>
                )}
                {p.caption && <pre>{p.caption}{p.hashtags.length ? `\n\n${p.hashtags.join(" ")}` : ""}</pre>}
                {p.cta && <p className="small"><b>CTA:</b> {p.cta}</p>}
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <Copy text={`${p.caption}\n\n${p.hashtags.join(" ")}`} />
                  {p.script && <Copy text={p.script} />}
                  {p.format === "carrusel" && (
                    <Link className="btn sm" href={`/carruseles/nuevo?source=campana&product=${campaign.product_id}&style=comercial&brief=${encodeURIComponent(brief(p))}`}>Diseñar carrusel</Link>
                  )}
                </div>
              </article>
            ))}
          </div>
        </div>
      ))}

      {!!plan.emails.length && (
        <section style={{ marginTop: 34 }}>
          <h2 style={{ marginBottom: 14 }}>Secuencia de correos</h2>
          <div style={{ display: "grid", gap: 12 }}>
            {plan.emails.map((e, i) => (
              <details className="piece" key={i}>
                <summary style={{ cursor: "pointer" }}><b>Día {e.day}:</b> {e.subject}</summary>
                <pre style={{ marginTop: 10 }}>{e.body}</pre>
                <div><Copy text={`Asunto: ${e.subject}\n\n${e.body}`} /></div>
              </details>
            ))}
          </div>
        </section>
      )}
      <style>{`@media(max-width:860px){.camp-top{grid-template-columns:minmax(0,1fr)!important}}`}</style>
    </>
  );
}
