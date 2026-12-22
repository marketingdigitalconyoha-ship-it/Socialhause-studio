"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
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

type Campaign = { id: string; name: string; goal: keyof typeof GOALS; days: number; plan: CampaignDraft; status: string; error: string | null; product_id: string; products: { name: string } | null };

export default function CampaignView({ campaign }: { campaign: Campaign }) {
  const router = useRouter();
  const [filter, setFilter] = useState<string>("todas");
  const [start, setStart] = useState(() => new Date(Date.now() + 86400000).toLocaleDateString("en-CA"));
  const minStart = new Date().toLocaleDateString("en-CA");
  const [cal, setCal] = useState<string>("");
  useEffect(() => {
    if (campaign.status !== "generando") return;
    const t = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(t);
  }, [campaign.status]);
  const back = <Link href={`/productos/${campaign.product_id}`} className="small muted">← {campaign.products?.name ?? "Producto"}</Link>;
  if (campaign.status !== "listo") {
    return (
      <>
        <div className="head"><div>{back}<h1 style={{ marginTop: 8 }}>{campaign.name}</h1></div></div>
        {campaign.status === "generando" ? (
          <div className="card progress" aria-live="polite">
            <b>La IA está escribiendo tu campaña</b>
            <div className="bar"><i style={{ width: "60%" }} /></div>
            <span className="small muted">Suele tardar de 1 a 4 minutos. Puedes salir de esta página: la campaña aparecerá aquí y en el producto.</span>
          </div>
        ) : (
          <div className="alert err">{campaign.error || "No pudimos crear la campaña."} Vuelve al producto para intentarlo de nuevo.</div>
        )}
      </>
    );
  }
  const plan = campaign.plan;
  const addToCalendar = async () => {
    setCal("busy");
    const res = await fetch("/api/calendar/campaign", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ campaignId: campaign.id, start }) });
    const j = await res.json().catch(() => ({}));
    setCal(res.ok ? `Listo: ${j.added} piezas agregadas como borrador.` : j.error || "No pudimos agregarla.");
  };
  const pieces = plan.pieces.filter((p) => filter === "todas" || p.type === filter);
  const byDay = new Map<number, Piece[]>();
  pieces.forEach((p) => byDay.set(p.day, [...(byDay.get(p.day) ?? []), p]));
  const total = plan.pieces.length;
  const brief = (p: Piece) => `${p.title}\nGancho: ${p.hook}\n${p.script}`.slice(0, 1400);

  return (
    <>
      <div className="head">
        <div>
          {back}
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
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end", marginTop: 6 }}>
            <label className="f" style={{ flex: 1, minWidth: 150 }}>Empieza el<input className="i" type="date" min={minStart} value={start} onChange={(e) => setStart(e.target.value)} /></label>
            <button className="btn" onClick={addToCalendar} disabled={cal === "busy"}>{cal === "busy" ? "Agregando…" : "Agregar al calendario"}</button>
          </div>
          {cal && cal !== "busy" && <span className="small">{cal} {cal.startsWith("Listo") && <Link href="/calendario">Ver calendario</Link>}</span>}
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
                {e.needs_real_testimonial && <div className="alert small" style={{ marginTop: 10 }}>Este correo cita a una clienta. Usa solo un testimonio real y con su permiso.</div>}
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
