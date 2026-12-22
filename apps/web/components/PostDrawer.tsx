"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { sameInstant } from "@/lib/calendar";
import { readiness } from "@sh/core/web";
import { supabaseBrowser } from "@/lib/supabase/client";
import AutoPublish, { type AutoState } from "./AutoPublish";
import { FORMATS, FORMAT_LABEL, PLATFORMS, STATUSES, STATUS_LABEL, canTransition, compatible, utcToZoned, zonedToUtc } from "@sh/core/web";

export interface Post {
  id: string;
  title: string;
  platforms: string[];
  format: string;
  status: string;
  type: string | null;
  scheduled_at: string | null;
  published_at: string | null;
  caption: string;
  hashtags: string[];
  notes: string;
  output_id: string | null;
  carousel_id: string | null;
  campaign_id: string | null;
  campaign_day: number | null;
  publish_consent_at: string | null;
  platform_options: Record<string, any>;
  media: { path: string; kind: "image" | "video" }[];
  consent_snapshot?: any;
}

export const EMPTY_POST: Omit<Post, "id"> = {
  title: "",
  platforms: ["Instagram"],
  format: "reel",
  status: "borrador",
  type: null,
  scheduled_at: null,
  published_at: null,
  caption: "",
  hashtags: [],
  notes: "",
  output_id: null,
  carousel_id: null,
  campaign_id: null,
  campaign_day: null,
  publish_consent_at: null,
  platform_options: {},
  media: [],
};

export default function PostDrawer(props: {
  post: Post | (Omit<Post, "id"> & { id?: undefined });
  tz: string;
  onClose: () => void;
  onSave: (p: Partial<Post>, id?: string) => Promise<string | null>;
  onDelete: (id: string) => Promise<void>;
}) {
  const { tz } = props;
  const original = props.post;
  const [p, setP] = useState(original);
  const z = original.scheduled_at ? utcToZoned(new Date(original.scheduled_at), tz) : null;
  const [date, setDate] = useState(z?.date ?? "");
  const [time, setTime] = useState(z?.time ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [auto, setAuto] = useState<AutoState>({ media: original.media ?? [], platform_options: original.platform_options ?? {}, consent: !!original.publish_consent_at });
  const contentChanged =
    JSON.stringify([p.title, p.platforms, p.format, p.caption, p.hashtags, auto.media, auto.platform_options]) !==
    JSON.stringify([original.title, original.platforms, original.format, original.caption, original.hashtags, original.media ?? [], original.platform_options ?? {}]);
  // what was authorized changed: ask for authorization again
  useEffect(() => {
    if (contentChanged && original.publish_consent_at && auto.consent && auto.consent === !!original.publish_consent_at) setAuto((a) => ({ ...a, consent: false }));
  }, [contentChanged]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && props.onClose();
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, []);

  const togglePlatform = (pl: string) => setP({ ...p, platforms: p.platforms.includes(pl) ? p.platforms.filter((x) => x !== pl) : [...p.platforms, pl] });

  async function save() {
    setErr(null);
    if (!p.title.trim()) return setErr("Escribe un título.");
    const c = compatible(p.format, p.platforms);
    if (c) return setErr(c);
    if ((date && !time) || (!date && time)) return setErr("Elige fecha y hora, o deja ambas vacías.");
    const scheduled_at = date && time ? zonedToUtc(date, time, tz).toISOString() : null;
    const moved = !sameInstant(scheduled_at, original.scheduled_at);
    if (scheduled_at && moved && new Date(scheduled_at).getTime() < Date.now() && p.status !== "publicada") return setErr("Esa fecha ya pasó. Elige una fecha futura.");
    let status = p.status;
    if (!scheduled_at && status === "programada") status = "aprobada";
    const t = canTransition(original.status, status, { scheduled_at });
    if (t) return setErr(t);
    if (auto.consent && status === "programada") {
      const sb = supabaseBrowser();
      const { data: accounts } = await sb.from("social_accounts").select("platform,status");
      let images = auto.media.filter((m) => m.kind === "image").length;
      if (original.carousel_id) {
        const { data: c } = await sb.from("carousels").select("export_paths,exported_at,updated_at").eq("id", original.carousel_id).maybeSingle();
        const stale = !!(c?.exported_at && c.updated_at && new Date(c.updated_at).getTime() > new Date(c.exported_at).getTime() + 5000);
        if (!stale) images = c?.export_paths?.length ?? 0;
      }
      const bad = readiness({ platforms: p.platforms, format: p.format }, { accounts: (accounts as any[]) ?? [], media: { video: !!original.output_id || auto.media.some((m) => m.kind === "video"), images } }).filter((r) => !r.ok);
      if (bad.length) return setErr(`Para autorizar la publicación automática, resuelve: ${bad.map((b) => b.reason).join(" ")}`);
      if (p.platforms.includes("TikTok") && !auto.platform_options.tiktok?.privacy_level) return setErr("Elige quién puede ver el video en TikTok.");
    }
    const consentAt = auto.consent && status === "programada" ? (original.publish_consent_at && !contentChanged && !auto.reauth ? original.publish_consent_at : new Date().toISOString()) : null;
    setBusy(true);
    const e = await props.onSave(
      {
        title: p.title.trim(),
        platforms: p.platforms,
        format: p.format,
        status,
        type: p.type,
        scheduled_at,
        published_at: status === "publicada" ? original.published_at ?? new Date().toISOString() : null,
        caption: p.caption,
        hashtags: p.hashtags,
        notes: p.notes,
        media: auto.media,
        platform_options: auto.platform_options,
        publish_consent_at: consentAt,
      },
      original.id,
    );
    setBusy(false);
    if (e) setErr(e);
    else props.onClose();
  }

  return (
    <div className="drawer-bg" onClick={props.onClose}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-label="Publicación" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <h2>{original.id ? "Publicación" : "Nueva publicación"}</h2>
          <button className="btn line sm" onClick={props.onClose} aria-label="Cerrar">✕</button>
        </div>
        <div className="form">
          <label className="f">Título<input className="i" value={p.title} maxLength={200} onChange={(e) => setP({ ...p, title: e.target.value })} /></label>
          <div className="f">Redes
            <div className="tabs">{PLATFORMS.map((pl) => <button key={pl} type="button" aria-pressed={p.platforms.includes(pl)} onClick={() => togglePlatform(pl)}>{pl}</button>)}</div>
          </div>
          <div className="grid2">
            <label className="f">Formato<select className="i" value={p.format} onChange={(e) => setP({ ...p, format: e.target.value })}>{FORMATS.map((f) => <option key={f} value={f}>{FORMAT_LABEL[f]}</option>)}</select></label>
            <label className="f">Estado<select className="i" value={p.status} onChange={(e) => setP({ ...p, status: e.target.value })}>{STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</select></label>
          </div>
          <div className="grid2">
            <label className="f">Fecha<input className="i" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
            <label className="f">Hora<input className="i" type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>
          </div>
          <span className="small muted" style={{ marginTop: -8 }}>Hora de {tz.replace(/_/g, " ")}. Para programar, la publicación tiene que estar aprobada.</span>
          <label className="f">Caption<textarea className="i" value={p.caption} maxLength={2200} onChange={(e) => setP({ ...p, caption: e.target.value })} /></label>
          <label className="f">Hashtags<input className="i" value={p.hashtags.join(" ")} onChange={(e) => setP({ ...p, hashtags: e.target.value.split(/\s+/).filter(Boolean).slice(0, 30) })} /></label>
          <label className="f">Notas<textarea className="i" value={p.notes} maxLength={5000} onChange={(e) => setP({ ...p, notes: e.target.value })} /></label>
          {(p.output_id || p.carousel_id || p.campaign_id) && (
            <div className="small">
              Contenido vinculado:{" "}
              {p.carousel_id && <Link href={`/carruseles/${p.carousel_id}`}>abrir carrusel</Link>}
              {p.campaign_id && <Link href={`/campanas/${p.campaign_id}`}>ver campaña (día {p.campaign_day})</Link>}
              {p.output_id && <span>video aprobado de la biblioteca</span>}
            </div>
          )}
          <AutoPublish post={{ id: original.id, platforms: p.platforms, format: p.format, status: p.status, output_id: original.output_id, carousel_id: original.carousel_id, consent_snapshot: original.consent_snapshot, publish_consent_at: original.publish_consent_at }} value={auto} onChange={setAuto} contentChanged={contentChanged} />
          {err && <div className="alert err">{err}</div>}
          <div style={{ display: "flex", gap: 10, justifyContent: "space-between", flexWrap: "wrap" }}>
            <button className="btn" onClick={save} disabled={busy}>{busy ? "Guardando…" : "Guardar"}</button>
            {original.id && original.status === "programada" && original.publish_consent_at && (
              <button className="btn dark" disabled={busy} onClick={async () => {
                if (!window.confirm("¿Publicar ahora en las redes elegidas?")) return;
                const { error } = await supabaseBrowser().rpc("publish_now", { p: original.id });
                if (error) setErr(error.message); else { setErr(null); props.onClose(); }
              }}>Publicar ahora</button>
            )}
            {original.id && (
              <button className="btn line" onClick={async () => { if (window.confirm("¿Eliminar esta publicación del calendario?")) { await props.onDelete(original.id!); props.onClose(); } }}>
                Eliminar
              </button>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
