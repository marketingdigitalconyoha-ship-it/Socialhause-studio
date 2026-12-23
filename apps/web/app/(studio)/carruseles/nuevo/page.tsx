"use client";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CAROUSEL_STYLES } from "@sh/core/web";
import { supabaseBrowser } from "@/lib/supabase/client";

type Source = "tema" | "proyecto" | "producto" | "campana";

function Nuevo() {
  const sb = supabaseBrowser();
  const router = useRouter();
  const q = useSearchParams();
  const fromCampaign = q.get("source") === "campana";
  const [source, setSource] = useState<Source>(fromCampaign ? "campana" : q.get("product") ? "producto" : "tema");
  const [topic, setTopic] = useState((q.get("topic") ?? "").slice(0, 2000));
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([]);
  const [products, setProducts] = useState<{ id: string; name: string }[]>([]);
  const [projectId, setProjectId] = useState("");
  const [productId, setProductId] = useState(q.get("product") ?? "");
  const [style, setStyle] = useState(q.get("style") ?? (fromCampaign ? "comercial" : "editorial"));
  const [slides, setSlides] = useState(7);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const brief = q.get("brief") ?? "";

  useEffect(() => {
    sb.from("projects").select("id,name").eq("status", "listo").order("created_at", { ascending: false }).then(({ data }) => setProjects(data ?? []));
    sb.from("products").select("id,name").order("created_at", { ascending: false }).then(({ data }) => setProducts(data ?? []));
  }, []);

  async function generate() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/carousels", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ source, topic, projectId, productId, brief, style, slides }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) {
      setBusy(false);
      return setError(j.error || "No pudimos crear el carrusel.");
    }
    router.push(`/carruseles/${j.id}`);
  }
  const ready = source === "tema" ? topic.trim().length > 3 : source === "proyecto" ? !!projectId : !!productId;

  return (
    <>
      <div className="head">
        <div>
          <h1>Nuevo carrusel</h1>
          <p>Elige de dónde sale el contenido y el estilo. La IA escribe portada, desarrollo, consejos y llamado a la acción.</p>
        </div>
      </div>
      <div className="form" style={{ maxWidth: 860 }}>
        {!fromCampaign && (
          <div className="tabs" role="group" aria-label="Fuente">
            {([["tema", "Un tema"], ["proyecto", "Mis videos"], ["producto", "Un producto"]] as const).map(([k, l]) => (
              <button key={k} aria-pressed={source === k} onClick={() => setSource(k)}>{l}</button>
            ))}
          </div>
        )}
        {source === "tema" && (
          <label className="f">¿De qué trata?
            <textarea className="i" value={topic} maxLength={2000} onChange={(e) => setTopic(e.target.value)} placeholder="Ej. 5 errores al cobrar tu primer contenido UGC y cómo evitarlos" />
          </label>
        )}
        {source === "proyecto" && (
          <label className="f">Proyecto
            <select className="i" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">Elige un proyecto</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <span>{projects.length ? "Usaremos lo que dijiste en esos videos." : "Primero transforma un video: aquí aparecen los proyectos listos."}</span>
          </label>
        )}
        {(source === "producto" || source === "campana") && (
          <label className="f">Producto
            <select className="i" value={productId} onChange={(e) => setProductId(e.target.value)} disabled={fromCampaign}>
              <option value="">Elige un producto</option>
              {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        )}
        {fromCampaign && brief && <div className="card small"><b>Pieza de la campaña</b><p className="muted" style={{ marginTop: 6, whiteSpace: "pre-wrap" }}>{brief.slice(0, 400)}</p></div>}

        <div className="f">Estilo
          <div className="styles">
            {CAROUSEL_STYLES.map((s) => (
              <button key={s.id} className="style-opt" aria-pressed={style === s.id} onClick={() => setStyle(s.id)}>
                <div className="sw" style={{ background: s.bg, color: s.ink, fontFamily: `"${s.titleFont}", serif` }}>
                  <span>Tu título<br /><span style={{ color: s.accent }}>aquí</span></span>
                </div>
                <div className="nm">{s.label}</div>
              </button>
            ))}
          </div>
        </div>
        <label className="f">Diapositivas: {slides}
          <input type="range" min={5} max={10} value={slides} onChange={(e) => setSlides(Number(e.target.value))} style={{ accentColor: "var(--fuchsia)" }} />
        </label>
        {error && <div className="alert err">{error}</div>}
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <button className="btn" onClick={generate} disabled={busy || !ready}>{busy ? "Escribiendo tu carrusel…" : "Crear carrusel"}</button>
          {busy && <span className="small muted">Tarda entre 15 y 40 segundos.</span>}
        </div>
      </div>
      <link rel="stylesheet" href={`https://fonts.googleapis.com/css2?${[...new Set(CAROUSEL_STYLES.map((s) => s.titleFont))].map((f) => `family=${f.replace(/ /g, "+")}:wght@700`).join("&")}&display=swap`} />
    </>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Nuevo />
    </Suspense>
  );
}
