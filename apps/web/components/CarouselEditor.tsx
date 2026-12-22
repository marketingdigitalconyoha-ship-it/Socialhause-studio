"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CAROUSEL_STYLES, styleById } from "@sh/core/web";
import { supabaseBrowser } from "@/lib/supabase/client";
import { FONTS } from "@/lib/validation";
import { validatePhoto } from "@/lib/commerce";
import Slide, { SlidePreview, type SlideData, type Theme } from "./Slide";
import AddToCalendar from "./AddToCalendar";

export interface CarouselRow {
  id: string;
  title: string;
  style: string;
  product_id: string | null;
  slides: SlideData[];
  theme: Theme;
  caption: string;
  hashtags: string[];
  status: string;
  needs_real_testimonial?: boolean;
  export_paths?: string[];
  exported_at?: string | null;
}

const KINDS: [SlideData["kind"], string][] = [["portada", "Portada"], ["contenido", "Contenido"], ["consejo", "Consejo"], ["cta", "Llamado a la acción"]];
const uid = () => globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2);

export default function CarouselEditor({ initial, productPhotos }: { initial: CarouselRow; productPhotos: string[] }) {
  const sb = supabaseBrowser();
  const [c, setC] = useState<CarouselRow>(initial);
  const [sel, setSel] = useState(0);
  const [saved, setSaved] = useState<"ok" | "saving" | "err">("ok");
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [previewW, setPreviewW] = useState(420);
  const [overflow, setOverflow] = useState<Record<string, boolean>>({});
  const [exportedAt, setExportedAt] = useState<string | null>(initial.exported_at ?? null);
  const [editedSinceExport, setEditedSinceExport] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const exportRefs = useRef<(HTMLDivElement | null)[]>([]);
  const first = useRef(true);
  const s = c.slides[Math.min(sel, c.slides.length - 1)];

  // signed URLs for every image in use or offered
  useEffect(() => {
    const need = [...new Set([...c.slides.map((x) => x.image).filter(Boolean), ...productPhotos] as string[])].filter((p) => !urls[p]);
    if (!need.length) return;
    sb.storage.from("media").createSignedUrls(need, 3600).then(({ data }) => {
      const next: Record<string, string> = {};
      data?.forEach((d) => d.path && d.signedUrl && (next[d.path] = d.signedUrl));
      setUrls((u) => ({ ...u, ...next }));
    });
  }, [c.slides, productPhotos]);

  // autosave
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setSaved("saving");
    setEditedSinceExport(true);
    const t = setTimeout(async () => {
      const { error } = await sb
        .from("carousels")
        .update({ title: c.title, style: c.style, slides: c.slides, theme: c.theme, caption: c.caption, hashtags: c.hashtags, status: c.status, updated_at: new Date().toISOString() })
        .eq("id", c.id);
      setSaved(error ? "err" : "ok");
    }, 1500);
    return () => clearTimeout(t);
  }, [c]);

  // preview size follows the stage width
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setPreviewW(Math.min(520, el.clientWidth)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const setSlide = (p: Partial<SlideData>) => setC((x) => ({ ...x, slides: x.slides.map((sl, i) => (i === sel ? { ...sl, ...p } : sl)) }));
  const setTheme = (p: Partial<Theme>) => setC((x) => ({ ...x, theme: { ...x.theme, ...p } }));
  const move = (d: -1 | 1) => {
    const j = sel + d;
    if (j < 0 || j >= c.slides.length) return;
    setC((x) => {
      const sl = [...x.slides];
      [sl[sel], sl[j]] = [sl[j], sl[sel]];
      return { ...x, slides: sl };
    });
    setSel(j);
  };
  const add = () => {
    if (c.slides.length >= 10) return setMsg("Un carrusel de Instagram admite hasta 10 diapositivas.");
    const n: SlideData = { id: uid(), kind: "contenido", title: "Nueva idea", body: "", bullets: [], image: null, imageMode: "none" };
    setC((x) => ({ ...x, slides: [...x.slides.slice(0, sel + 1), n, ...x.slides.slice(sel + 1)] }));
    setSel(sel + 1);
  };
  const dup = () => {
    if (c.slides.length >= 10) return setMsg("Un carrusel de Instagram admite hasta 10 diapositivas.");
    setC((x) => ({ ...x, slides: [...x.slides.slice(0, sel + 1), { ...s, id: uid() }, ...x.slides.slice(sel + 1)] }));
    setSel(sel + 1);
  };
  const remove = () => {
    if (c.slides.length <= 1) return;
    setC((x) => ({ ...x, slides: x.slides.filter((_, i) => i !== sel) }));
    setSel(Math.max(0, sel - 1));
  };
  const changeStyle = (id: string) => {
    const st = styleById(id);
    setC((x) => ({ ...x, style: id, theme: { ...x.theme, bg: st.bg, ink: st.ink, soft: st.soft, titleFont: st.titleFont, bodyFont: st.bodyFont, layout: st.layout, accent: id === "motivacional" ? st.accent : x.theme.accent } }));
  };

  async function upload(file: File | undefined) {
    if (!file) return;
    const problem = validatePhoto(file);
    if (problem) return setMsg(problem);
    setBusy("Subiendo imagen…");
    const {
      data: { user },
    } = await sb.auth.getUser();
    const path = `${user!.id}/slides/${Date.now()}.${file.type.split("/")[1].replace("jpeg", "jpg")}`;
    const { error } = await sb.storage.from("media").upload(path, file, { contentType: file.type });
    setBusy(null);
    if (error) return setMsg("No pudimos subir la imagen.");
    setUrls((u) => ({ ...u, [path]: URL.createObjectURL(file) }));
    setSlide({ image: path, imageMode: s.imageMode === "none" ? "arriba" : s.imageMode });
  }

  async function doExport(kind: "zip" | "pdf") {
    setBusy(kind === "zip" ? "Preparando imágenes…" : "Preparando PDF…");
    setMsg(null);
    try {
      const { exportZip, exportPdf } = await import("./exporter");
      const nodes = exportRefs.current.slice(0, c.slides.length).filter(Boolean) as HTMLElement[];
      if (kind === "zip") await exportZip(nodes, c.title);
      else await exportPdf(nodes, c.title);
    } catch {
      setMsg("No pudimos exportar. Revisa tu conexión e intenta de nuevo.");
    } finally {
      setBusy(null);
    }
  }
  async function prepareForPublishing() {
    if (c.slides.some((sl) => overflow[sl.id])) return setMsg("Primero arregla las diapositivas con demasiado texto.");
    if (c.slides.length < 2) return setMsg("Un carrusel necesita al menos 2 diapositivas.");
    setBusy("Preparando imágenes para publicar…");
    setMsg(null);
    try {
      const { renderAll } = await import("./exporter");
      const nodes = exportRefs.current.slice(0, c.slides.length).filter(Boolean) as HTMLElement[];
      const pngs = await renderAll(nodes);
      const { data: { user } } = await sb.auth.getUser();
      const paths: string[] = [];
      for (let i = 0; i < pngs.length; i++) {
        const blob = await (await fetch(pngs[i])).blob();
        const path = `${user!.id}/carousels/${c.id}/${String(i + 1).padStart(2, "0")}.png`;
        const { error } = await sb.storage.from("post-media").upload(path, blob, { contentType: "image/png", upsert: true });
        if (error) throw error;
        paths.push(path);
      }
      const at = new Date().toISOString();
      const { error } = await sb.from("carousels").update({ export_paths: paths, exported_at: at }).eq("id", c.id);
      if (error) throw error;
      setExportedAt(at);
      setEditedSinceExport(false);
      setMsg("Listo: las imágenes quedaron preparadas para publicarse solas.");
    } catch {
      setMsg("No pudimos preparar las imágenes. Revisa tu conexión e intenta de nuevo.");
    } finally {
      setBusy(null);
    }
  }
  const copyCaption = async () => {
    try {
      await navigator.clipboard.writeText(`${c.caption}\n\n${c.hashtags.join(" ")}`);
      setMsg("Caption copiado.");
    } catch {
      setMsg("No pudimos copiar. Selecciona el texto manualmente.");
    }
  };
  const fontsHref = `https://fonts.googleapis.com/css2?${FONTS.map((f) => `family=${f.replace(/ /g, "+")}:wght@400;600;700`).join("&")}&display=swap`;

  return (
    <>
      <link rel="stylesheet" href={fontsHref} crossOrigin="anonymous" />
      <div className="head">
        <div style={{ flex: 1, minWidth: 240 }}>
          <Link href="/carruseles" className="small muted">← Carruseles</Link>
          <input className="title-input" value={c.title} maxLength={160} onChange={(e) => setC({ ...c, title: e.target.value })} aria-label="Título del carrusel" />
          <p className="small">{saved === "saving" ? "Guardando…" : saved === "err" ? "No se pudo guardar. Revisa tu conexión." : "Cambios guardados"} · {c.slides.length} diapositivas</p>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button className="btn ghost" onClick={prepareForPublishing} disabled={!!busy} title="Guarda las imágenes en la nube para que el carrusel se publique solo">
            {exportedAt && !editedSinceExport ? "Preparado ✓" : "Preparar para publicar"}
          </button>
          <AddToCalendar kind="carousel" id={c.id} small={false} />
          <button className="btn dark" onClick={() => doExport("zip")} disabled={!!busy}>PNG (ZIP)</button>
          <button className="btn dark" onClick={() => doExport("pdf")} disabled={!!busy}>PDF</button>
          <button className={`btn ${c.status === "aprobado" ? "ghost" : ""}`} onClick={() => setC({ ...c, status: c.status === "aprobado" ? "borrador" : "aprobado" })}>
            {c.status === "aprobado" ? "Aprobado ✓" : "Aprobar"}
          </button>
        </div>
      </div>
      {(busy || msg) && <div className="alert" style={{ marginBottom: 16 }}>{busy || msg}</div>}
      {c.slides.length < 5 && <div className="alert" style={{ marginBottom: 16 }}>Recomendamos entre 5 y 10 diapositivas.</div>}
      {c.needs_real_testimonial && <div className="alert" style={{ marginBottom: 16 }}>Este carrusel parece incluir un testimonio. Usa solo palabras reales de una clienta, con su permiso. Si no lo tienes, cambia o elimina ese texto antes de publicar.</div>}
      {c.slides.some((sl) => overflow[sl.id]) && (
        <div className="alert err" style={{ marginBottom: 16 }}>
          Hay demasiado texto en la diapositiva {c.slides.findIndex((sl) => overflow[sl.id]) + 1}: no cabe completo ni con letra más pequeña. Acórtalo o divídelo en dos.
        </div>
      )}

      <div className="editor-grid">
        <div className="strip" aria-label="Diapositivas">
          {c.slides.map((sl, i) => (
            <button key={sl.id} className={`thumb${i === sel ? " on" : ""}`} onClick={() => setSel(i)} aria-label={`Diapositiva ${i + 1}`}>
              <SlidePreview slide={sl} theme={c.theme} index={i} total={c.slides.length} imageUrl={sl.image ? urls[sl.image] : null} width={96} />
              <span>{i + 1}</span>
            </button>
          ))}
          <button className="thumb add" onClick={add} aria-label="Agregar diapositiva">+</button>
        </div>

        <div className="stage" ref={stage}>
          {s && <SlidePreview slide={s} theme={c.theme} index={sel} total={c.slides.length} imageUrl={s.image ? urls[s.image] : null} width={previewW} />}
          <div className="stage-tools">
            <button className="btn line sm" onClick={() => move(-1)} disabled={sel === 0} aria-label="Mover a la izquierda">←</button>
            <button className="btn line sm" onClick={() => move(1)} disabled={sel === c.slides.length - 1} aria-label="Mover a la derecha">→</button>
            <button className="btn line sm" onClick={dup}>Duplicar</button>
            <button className="btn line sm" onClick={remove} disabled={c.slides.length <= 1}>Eliminar</button>
          </div>
        </div>

        <div className="panel">
          {s && (
            <section className="form">
              <h3>Diapositiva {sel + 1}</h3>
              <label className="f">Tipo
                <select className="i" value={s.kind} onChange={(e) => setSlide({ kind: e.target.value as SlideData["kind"] })}>
                  {KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </label>
              <label className="f">Título<textarea className="i" style={{ minHeight: 70 }} value={s.title} maxLength={140} onChange={(e) => setSlide({ title: e.target.value })} /></label>
              <label className="f">Texto<textarea className="i" value={s.body} maxLength={600} onChange={(e) => setSlide({ body: e.target.value })} /></label>
              <label className="f">Puntos<textarea className="i" value={s.bullets.join("\n")} onChange={(e) => setSlide({ bullets: e.target.value.split("\n").filter((l, i, a) => l.trim() || i === a.length - 1).slice(0, 6) })} /><span>Uno por línea, máximo 6.</span></label>
              <div className="f">
                Imagen
                <div className="seg">
                  {(["none", "arriba", "fondo"] as const).map((m) => (
                    <button key={m} className={s.imageMode === m ? "on" : ""} onClick={() => setSlide({ imageMode: m })} disabled={m !== "none" && !s.image}>{{ none: "Sin imagen", arriba: "Arriba", fondo: "De fondo" }[m]}</button>
                  ))}
                </div>
                <label className="btn ghost sm" style={{ width: "fit-content" }}>
                  Subir imagen
                  <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />
                </label>
                {!!productPhotos.length && (
                  <div className="pick">
                    {productPhotos.map((p) => urls[p] && (
                      <button key={p} onClick={() => setSlide({ image: p, imageMode: s.imageMode === "none" ? "arriba" : s.imageMode })} className={s.image === p ? "on" : ""} aria-label="Usar foto del producto">
                        <img src={urls[p]} alt="" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}
          <section className="form">
            <h3>Diseño</h3>
            <label className="f">Estilo
              <select className="i" value={c.style} onChange={(e) => changeStyle(e.target.value)}>
                {CAROUSEL_STYLES.map((st) => <option key={st.id} value={st.id}>{st.label}</option>)}
              </select>
            </label>
            <div className="grid3">
              <label className="f">Fondo<input className="i" type="color" value={c.theme.bg} onChange={(e) => setTheme({ bg: e.target.value })} /></label>
              <label className="f">Texto<input className="i" type="color" value={c.theme.ink} onChange={(e) => setTheme({ ink: e.target.value })} /></label>
              <label className="f">Acento<input className="i" type="color" value={c.theme.accent} onChange={(e) => setTheme({ accent: e.target.value })} /></label>
            </div>
            <div className="grid2">
              <label className="f">Títulos<select className="i" value={c.theme.titleFont} onChange={(e) => setTheme({ titleFont: e.target.value })}>{FONTS.map((f) => <option key={f}>{f}</option>)}</select></label>
              <label className="f">Texto<select className="i" value={c.theme.bodyFont} onChange={(e) => setTheme({ bodyFont: e.target.value })}>{FONTS.map((f) => <option key={f}>{f}</option>)}</select></label>
            </div>
            <label className="f">Usuario en el pie<input className="i" value={c.theme.handle ?? ""} maxLength={40} onChange={(e) => setTheme({ handle: e.target.value })} /></label>
          </section>
          <section className="form">
            <h3>Caption</h3>
            <textarea className="i" style={{ minHeight: 140 }} value={c.caption} maxLength={2200} onChange={(e) => setC({ ...c, caption: e.target.value })} aria-label="Caption" />
            <label className="f">Hashtags<input className="i" value={c.hashtags.join(" ")} onChange={(e) => setC({ ...c, hashtags: e.target.value.split(/\s+/).filter(Boolean).slice(0, 30) })} /></label>
            <button className="btn ghost sm" style={{ width: "fit-content" }} onClick={copyCaption}>Copiar caption y hashtags</button>
          </section>
        </div>
      </div>

      {/* full-size copies used only for export */}
      <div aria-hidden style={{ position: "fixed", left: -20000, top: 0, pointerEvents: "none" }}>
        {c.slides.map((sl, i) => (
          <Slide key={sl.id} ref={(el) => { exportRefs.current[i] = el; }} slide={sl} theme={c.theme} index={i} total={c.slides.length} imageUrl={sl.image ? urls[sl.image] : null} onFit={(fits) => setOverflow((o) => (o[sl.id] === !fits ? o : { ...o, [sl.id]: !fits }))} />
        ))}
      </div>
    </>
  );
}
