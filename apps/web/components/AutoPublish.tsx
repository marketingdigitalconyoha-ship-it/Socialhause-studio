"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { readiness } from "@sh/core/web";
import { supabaseBrowser } from "@/lib/supabase/client";

export interface MediaItem { path: string; kind: "image" | "video" }
export interface AutoState { media: MediaItem[]; platform_options: Record<string, any>; consent: boolean; reauth?: boolean }

const PRIVACY: Record<string, string> = {
  PUBLIC_TO_EVERYONE: "Todo el mundo",
  MUTUAL_FOLLOW_FRIENDS: "Amigos (seguidores mutuos)",
  FOLLOWER_OF_CREATOR: "Mis seguidores",
  SELF_ONLY: "Solo yo",
};

/** Auto-publishing panel inside a post: readiness per network, media, TikTok options and explicit consent. */
export default function AutoPublish(props: {
  post: { id?: string; platforms: string[]; format: string; status: string; output_id: string | null; carousel_id: string | null; consent_snapshot?: any; publish_consent_at?: string | null };
  value: AutoState;
  onChange: (v: AutoState) => void;
  contentChanged: boolean;
}) {
  const sb = supabaseBrowser();
  const { value: v, onChange } = props;
  const [accounts, setAccounts] = useState<{ platform: string; status: string }[]>([]);
  const [carouselImages, setCarouselImages] = useState(0);
  const [carouselStale, setCarouselStale] = useState(false);
  const [pubs, setPubs] = useState<any[]>([]);
  const [tiktok, setTiktok] = useState<any>(null);
  const [tiktokErr, setTiktokErr] = useState<string | null>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const hasTikTok = props.post.platforms.includes("TikTok");
  const [changedSince, setChangedSince] = useState<string | null>(null);
  // the linked video or carousel changed after it was authorized: ask again
  useEffect(() => {
    if (!props.post.publish_consent_at) return;
    const snap = props.post.consent_snapshot ?? {};
    (async () => {
      if (props.post.output_id) {
        const { data } = await sb.from("outputs").select("file_path,status").eq("id", props.post.output_id).maybeSingle();
        if (data && (data.file_path !== snap.output_file || data.status !== "aprobado")) setChangedSince("El video cambió o dejó de estar aprobado desde que autorizaste.");
      }
      if (props.post.carousel_id) {
        const { data } = await sb.from("carousels").select("exported_at").eq("id", props.post.carousel_id).maybeSingle();
        if (data && (!data.exported_at || !snap.carousel_exported_at || new Date(data.exported_at).getTime() !== new Date(snap.carousel_exported_at).getTime())) setChangedSince("Las imágenes del carrusel cambiaron desde que autorizaste.");
      }
    })();
  }, [props.post.id]);
  useEffect(() => {
    if (changedSince && v.consent && !v.reauth) onChange({ ...v, consent: false });
  }, [changedSince]);

  useEffect(() => {
    sb.from("social_accounts").select("platform,status").then(({ data }) => setAccounts((data as any[]) ?? []));
    if (props.post.id) sb.from("publications").select("id,platform,status,permalink,error").eq("post_id", props.post.id).then(({ data }) => setPubs((data as any[]) ?? []));
  }, [props.post.id]);
  useEffect(() => {
    if (!props.post.carousel_id) return;
    sb.from("carousels").select("export_paths,exported_at,updated_at").eq("id", props.post.carousel_id).maybeSingle().then(({ data }) => {
      setCarouselImages(data?.export_paths?.length ?? 0);
      setCarouselStale(!!(data?.exported_at && data.updated_at && new Date(data.updated_at).getTime() > new Date(data.exported_at).getTime() + 5000));
    });
  }, [props.post.carousel_id]);
  useEffect(() => {
    if (!hasTikTok || tiktok) return;
    fetch("/api/social/tiktok/creator").then(async (r) => {
      const j = await r.json().catch(() => ({}));
      if (r.ok) setTiktok(j);
      else setTiktokErr(j.error || "No pudimos leer tu cuenta de TikTok.");
    });
  }, [hasTikTok]);

  const media = {
    video: !!props.post.output_id || v.media.some((m) => m.kind === "video"),
    images: (props.post.carousel_id && !carouselStale ? carouselImages : 0) || v.media.filter((m) => m.kind === "image").length,
  };
  const ready = readiness(props.post, { accounts, media });
  const tt = v.platform_options.tiktok ?? {};
  const setTT = (p: Record<string, any>) => onChange({ ...v, platform_options: { ...v.platform_options, tiktok: { ...tt, ...p } } });
  const scheduled = props.post.status === "programada";

  async function upload(file: File | undefined) {
    if (!file) return;
    const kind = file.type.startsWith("video/") ? "video" : file.type.startsWith("image/") ? "image" : null;
    if (!kind || !["image/jpeg", "image/png", "image/webp", "video/mp4", "video/quicktime"].includes(file.type)) return setUploading("Sube JPG, PNG, WebP, MP4 o MOV.");
    if (file.size > (kind === "video" ? 1024 ** 3 : 8 * 1024 * 1024)) return setUploading(kind === "video" ? "El video debe pesar menos de 1 GB." : "La imagen debe pesar menos de 8 MB.");
    if (v.media.length >= 10) return setUploading("Máximo 10 archivos por publicación.");
    setUploading("Subiendo…");
    const { data: { user } } = await sb.auth.getUser();
    const path = `${user!.id}/posts/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${file.name.split(".").pop()?.toLowerCase() || "bin"}`;
    const { error } = await sb.storage.from("post-media").upload(path, file, { contentType: file.type });
    if (error) return setUploading("No pudimos subir el archivo.");
    setUploading(null);
    onChange({ ...v, media: [...v.media, { path, kind }], consent: false });
  }

  return (
    <section className="autopub">
      <b>Publicación automática</b>
      <div className="ready">
        {ready.map((r) => <div key={r.platform} className={r.ok ? "ok" : "no"}><span><b>{r.platform}:</b> {r.ok ? "lista para publicarse sola" : r.reason}{!r.ok && /Conecta|Vuelve a conectar/.test(r.reason ?? "") && <> <Link href="/redes">Ir a Redes</Link></>}</span></div>)}
      </div>
      {props.post.carousel_id && (carouselStale || !carouselImages) && (
        <div className="alert small">{carouselStale ? "Cambiaste el carrusel después de prepararlo." : "El carrusel todavía no tiene imágenes para publicar."} <Link href={`/carruseles/${props.post.carousel_id}`}>Ábrelo y toca "Preparar para publicar"</Link>.</div>
      )}
      {!props.post.output_id && !props.post.carousel_id && (
        <div className="f">
          Archivos ({v.media.length})
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {v.media.map((m, i) => (
              <span key={m.path} className="pill">{m.kind === "video" ? "Video" : `Imagen ${i + 1}`} <button type="button" aria-label="Quitar" style={{ border: 0, background: "none", cursor: "pointer" }} onClick={() => onChange({ ...v, media: v.media.filter((x) => x.path !== m.path), consent: false })}>×</button></span>
            ))}
          </div>
          <label className="btn ghost sm" style={{ width: "fit-content" }}>Subir imagen o video<input type="file" hidden accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime" onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} /></label>
          {uploading && <span className="small">{uploading}</span>}
        </div>
      )}
      {hasTikTok && (
        <div className="form" style={{ gap: 10 }}>
          <b className="small">Opciones de TikTok {tiktok?.nickname ? `(${tiktok.nickname})` : ""}</b>
          {tiktokErr ? <span className="small muted">{tiktokErr}</span> : (
            <>
              <label className="f">¿Quién puede verlo?
                <select className="i" value={tt.privacy_level ?? ""} onChange={(e) => setTT({ privacy_level: e.target.value })}>
                  <option value="">Elige</option>
                  {(tiktok?.privacy_level_options ?? []).map((o: string) => <option key={o} value={o} disabled={o === "SELF_ONLY" && !!tt.brand_content}>{PRIVACY[o] ?? o}{o === "SELF_ONLY" && tt.brand_content ? " (no disponible con contenido pagado)" : ""}</option>)}
                </select>
              </label>
              <label className="check"><input type="checkbox" checked={!!tt.allow_comment} disabled={tiktok?.comment_disabled} onChange={(e) => setTT({ allow_comment: e.target.checked })} />Permitir comentarios</label>
              <label className="check"><input type="checkbox" checked={!!tt.allow_duet} disabled={tiktok?.duet_disabled} onChange={(e) => setTT({ allow_duet: e.target.checked })} />Permitir dúos</label>
              <label className="check"><input type="checkbox" checked={!!tt.allow_stitch} disabled={tiktok?.stitch_disabled} onChange={(e) => setTT({ allow_stitch: e.target.checked })} />Permitir stitch</label>
              <label className="check"><input type="checkbox" checked={!!tt.brand_organic} onChange={(e) => setTT({ brand_organic: e.target.checked })} />Promociono mi propia marca o negocio</label>
              <label className="check"><input type="checkbox" checked={!!tt.brand_content} disabled={tt.privacy_level === "SELF_ONLY"} onChange={(e) => setTT({ brand_content: e.target.checked })} />Es contenido pagado por otra marca{tt.privacy_level === "SELF_ONLY" ? " (no se puede con \"Solo yo\")" : ""}</label>
              {(tt.brand_content || tt.brand_organic) && <span className="small muted">TikTok lo marcará como {tt.brand_content ? "\"Colaboración pagada\"" : "\"Contenido promocional\""}.</span>}
              <span className="small muted">
                Al publicar, aceptas la <a href="https://www.tiktok.com/legal/page/global/music-usage-confirmation/en" target="_blank" rel="noreferrer">Confirmación de uso de música</a> de TikTok
                {tt.brand_content ? <> y su <a href="https://www.tiktok.com/legal/page/global/bc-policy/en" target="_blank" rel="noreferrer">Política de contenido de marca</a></> : null}.
              </span>
              {tiktok && <span className="small muted">Duración máxima permitida en tu cuenta: {Math.round(tiktok.max_video_post_duration_sec / 60)} min.</span>}
            </>
          )}
        </div>
      )}
      {props.post.platforms.includes("Pinterest") && (
        <label className="f">Enlace del pin (opcional)<input className="i" type="url" placeholder="https://" value={v.platform_options.pinterest?.link ?? ""} onChange={(e) => onChange({ ...v, platform_options: { ...v.platform_options, pinterest: { link: e.target.value } } })} /></label>
      )}
      {scheduled ? (
        <label className="check">
          <input type="checkbox" checked={v.consent} onChange={(e) => onChange({ ...v, consent: e.target.checked, reauth: e.target.checked ? true : v.reauth })} />
          <span>Autorizo que SOCIALHAUS STUDIO publique esto automáticamente en las redes elegidas a la hora programada.</span>
        </label>
      ) : (
        <span className="small muted">Para que se publique sola, apruébala, prográmala y marca la autorización.</span>
      )}
      {props.contentChanged && scheduled && !v.consent && <span className="small" style={{ color: "var(--err)" }}>Cambiaste el contenido: vuelve a autorizar para que se publique sola.</span>}
      {changedSince && scheduled && !v.consent && <span className="small" style={{ color: "var(--err)" }}>{changedSince} Revísalo y vuelve a autorizar.</span>}
      {!!pubs.length && (
        <div className="ready">
          {pubs.map((x) => (
            <div key={x.id} className={x.status === "publicada" ? "ok" : x.status === "error" ? "no" : ""}>
              <span><b>{x.platform}:</b> {({ pendiente: "En cola", publicando: "Publicando…", publicada: "Publicada", error: "Error", omitida: "Omitida" } as any)[x.status]}{x.error ? ` · ${x.error}` : ""} {x.permalink && /^https:\/\//.test(x.permalink) && <a href={x.permalink} target="_blank" rel="noreferrer">Ver</a>}
                {x.status === "error" && <button type="button" className="btn line sm" style={{ marginLeft: 8 }} onClick={async () => { await sb.rpc("retry_publication", { p: x.id }); setPubs(pubs.map((y) => (y.id === x.id ? { ...y, status: "pendiente", error: null } : y))); }}>Reintentar</button>}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
