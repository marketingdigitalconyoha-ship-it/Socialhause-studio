import { openAsBlob } from "node:fs";
import { extname } from "node:path";
import { open } from "node:fs/promises";
import { adaptCaption, type Platform } from "@sh/core";

/** One publish attempt on one network. Media URLs are short-lived signed links; video `path` is a local file for uploads. */
export interface PublishCtx {
  accessToken: string;
  externalId: string;
  settings: Record<string, any>;
  post: { id: string; title: string; format: string; caption: string; hashtags: string[]; platform_options: Record<string, any> };
  media: { video?: { url: string; path: string; size: number; duration?: number }; images: { url: string }[] };
  fetchFn: typeof fetch;
  sleep: (ms: number) => Promise<void>;
}
export interface PublishResult {
  externalId: string;
  permalink: string | null;
  note: string | null;
}
export class PublishError extends Error {
  /** uncertain: the network may already have the post; never retried automatically. */
  constructor(message: string, public kind: "transient" | "permanent" | "auth" | "uncertain") {
    super(message);
    this.name = "PublishError";
  }
}

const IG = `https://graph.instagram.com/${process.env.META_GRAPH_VERSION || "v23.0"}`;
const FB = `https://graph.facebook.com/${process.env.META_GRAPH_VERSION || "v23.0"}`;

const uncertain = (platform: string) =>
  new PublishError(`${platform} pudo haber recibido la publicación, pero no confirmó el resultado. Revisa tu perfil antes de reintentar.`, "uncertain");
const META_AUTH_SUBCODES = [458, 459, 460, 463, 464, 467];
const TIKTOK_AUTH = ["access_token_invalid", "scope_not_authorized", "token_expired"];

/**
 * Calls an API and turns failures into PublishError, without ever echoing the token.
 * `commit`: this call may create the post, so a timeout or server error is "uncertain", not retryable.
 */
async function api(c: PublishCtx, platform: string, url: string, init?: RequestInit, opts: { commit?: boolean } = {}): Promise<any> {
  let res: Response;
  try {
    res = await c.fetchFn(url, init);
  } catch {
    if (opts.commit) throw uncertain(platform);
    throw new PublishError(`${platform} no respondió. Lo intentaremos de nuevo.`, "transient");
  }
  const text = await res.text();
  let j: any = {};
  try {
    j = text ? JSON.parse(text) : {};
  } catch {
    j = {};
  }
  const errCode = j.error?.code;
  const hasError = !res.ok || (j.error && typeof j.error === "object" && errCode !== "ok" && (errCode !== undefined || j.error.message));
  if (!hasError) return j;
  const raw = String(j.error?.message ?? j.message ?? j.error_description ?? "").replaceAll(c.accessToken, "***").slice(0, 200);
  const transient = res.status === 429 || res.status >= 500 || j.error?.is_transient === true || [1, 2, 4, 17, 32, 341, 613].includes(errCode) || /rate_limit|spam_risk_too_many|internal_error/.test(String(errCode));
  if (transient) {
    if (opts.commit) throw uncertain(platform);
    throw new PublishError(`${platform} pidió esperar (límite de publicaciones o servicio ocupado). Lo intentaremos de nuevo.`, "transient");
  }
  const auth =
    res.status === 401 ||
    [190, 102, 10].includes(errCode) ||
    (typeof errCode === "number" && errCode >= 200 && errCode <= 299) ||
    META_AUTH_SUBCODES.includes(j.error?.error_subcode) ||
    TIKTOK_AUTH.includes(String(errCode));
  if (auth) throw new PublishError(`La sesión de ${platform} venció o se retiraron permisos. Vuelve a conectar la cuenta en Redes.`, "auth");
  if (errCode === "unaudited_client_can_only_post_to_private_accounts") {
    throw new PublishError("TikTok solo permite publicar en cuentas privadas hasta que la app pase su auditoría. Pon tu cuenta en privado o espera la aprobación.", "permanent");
  }
  if (j.code === 29 || /Trial access/i.test(raw)) {
    throw new PublishError("Pinterest no permite crear pines con el acceso de prueba. Solicita el acceso estándar de la app.", "permanent");
  }
  throw new PublishError(`${platform} rechazó la publicación${raw ? `: ${raw}` : "."}`, "permanent");
}
const form = (o: Record<string, string>) => ({ method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(o).toString() });

// ───────────── Instagram (API with Instagram Login) ─────────────
async function igWait(c: PublishCtx, id: string) {
  for (let i = 0; i < 60; i++) {
    const s = await api(c, "Instagram", `${IG}/${id}?${new URLSearchParams({ fields: "status_code", access_token: c.accessToken })}`);
    if (s.status_code === "FINISHED") return;
    if (s.status_code === "ERROR" || s.status_code === "EXPIRED") throw new PublishError("Instagram no pudo procesar el archivo (formato, duración o tamaño no admitidos).", "permanent");
    await c.sleep(5000);
  }
  throw new PublishError("Instagram tardó demasiado en procesar el video. Lo intentaremos de nuevo.", "transient");
}
async function instagram(c: PublishCtx): Promise<PublishResult> {
  const { text } = adaptCaption(c.post, "Instagram");
  const base = { access_token: c.accessToken };
  const create = (o: Record<string, string>) => api(c, "Instagram", `${IG}/${c.externalId}/media`, form({ ...o, ...base }));
  let container: string;
  const f = c.post.format;
  if (f === "carrusel") {
    const imgs = c.media.images.slice(0, 10);
    if (imgs.length < 2) throw new PublishError("Un carrusel de Instagram necesita al menos 2 imágenes.", "permanent");
    const children: string[] = [];
    for (const im of imgs) children.push((await create({ image_url: im.url, is_carousel_item: "true" })).id);
    container = (await create({ media_type: "CAROUSEL", children: children.join(","), caption: text })).id;
  } else if (f === "historia") {
    container = (await create(c.media.video ? { media_type: "STORIES", video_url: c.media.video.url } : { media_type: "STORIES", image_url: c.media.images[0]?.url ?? "" })).id;
  } else if (f === "post" && !c.media.video) {
    container = (await create({ image_url: c.media.images[0]?.url ?? "", caption: text })).id;
  } else {
    if (!c.media.video) throw new PublishError("Falta el video.", "permanent");
    container = (await create({ media_type: "REELS", video_url: c.media.video.url, caption: text, share_to_feed: "true" })).id;
  }
  await igWait(c, container);
  const pub = await api(c, "Instagram", `${IG}/${c.externalId}/media_publish`, form({ creation_id: container, ...base }), { commit: true });
  let permalink: string | null = null;
  try {
    permalink = (await api(c, "Instagram", `${IG}/${pub.id}?${new URLSearchParams({ fields: "permalink", ...base })}`)).permalink ?? null;
  } catch {
    /* published anyway */
  }
  return { externalId: String(pub.id), permalink, note: null };
}

// ───────────── Facebook Pages ─────────────
async function fbVideo(c: PublishCtx, edge: "video_reels" | "video_stories", description: string): Promise<string> {
  const t = { access_token: c.accessToken };
  const start = await api(c, "Facebook", `${FB}/${c.externalId}/${edge}?${new URLSearchParams({ upload_phase: "start", ...t })}`, { method: "POST" });
  await api(c, "Facebook", start.upload_url, { method: "POST", headers: { Authorization: `OAuth ${c.accessToken}`, file_url: c.media.video!.url } });
  const finish = new URLSearchParams({ upload_phase: "finish", video_id: String(start.video_id), ...t, ...(edge === "video_reels" ? { video_state: "PUBLISHED", description } : {}) });
  await api(c, "Facebook", `${FB}/${c.externalId}/${edge}?${finish}`, { method: "POST" }, { commit: true });
  return String(start.video_id);
}
async function facebook(c: PublishCtx): Promise<PublishResult> {
  const { text } = adaptCaption(c.post, "Facebook");
  const t = { access_token: c.accessToken };
  const f = c.post.format;
  if ((f === "reel" || f === "short" || (f === "post" && c.media.video)) && c.media.video) {
    const id = await fbVideo(c, "video_reels", text);
    return { externalId: id, permalink: `https://www.facebook.com/reel/${id}`, note: null };
  }
  if (f === "historia") {
    if (c.media.video) return { externalId: await fbVideo(c, "video_stories", ""), permalink: null, note: null };
    const photo = await api(c, "Facebook", `${FB}/${c.externalId}/photos`, form({ url: c.media.images[0]?.url ?? "", published: "false", ...t }));
    const st = await api(c, "Facebook", `${FB}/${c.externalId}/photo_stories`, form({ photo_id: String(photo.id), ...t }), { commit: true });
    return { externalId: String(st.post_id ?? st.id ?? photo.id), permalink: null, note: null };
  }
  if (f === "carrusel") {
    const ids: string[] = [];
    for (const im of c.media.images.slice(0, 10)) ids.push(String((await api(c, "Facebook", `${FB}/${c.externalId}/photos`, form({ url: im.url, published: "false", ...t }))).id));
    const body = new URLSearchParams({ message: text, ...t });
    ids.forEach((id, i) => body.append(`attached_media[${i}]`, JSON.stringify({ media_fbid: id })));
    const post = await api(c, "Facebook", `${FB}/${c.externalId}/feed`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: body.toString() }, { commit: true });
    return { externalId: String(post.id), permalink: `https://www.facebook.com/${post.id}`, note: null };
  }
  const photo = await api(c, "Facebook", `${FB}/${c.externalId}/photos`, form({ url: c.media.images[0]?.url ?? "", caption: text, published: "true", ...t }), { commit: true });
  const id = String(photo.post_id ?? photo.id);
  return { externalId: id, permalink: `https://www.facebook.com/${id}`, note: null };
}

// ───────────── TikTok (Direct Post, FILE_UPLOAD) ─────────────
const MB = 1024 * 1024;
export function tiktokChunks(size: number): { chunkSize: number; total: number } {
  if (size <= 64 * MB) return { chunkSize: size, total: 1 };
  const chunkSize = 10 * MB;
  return { chunkSize, total: Math.floor(size / chunkSize) };
}
async function tiktok(c: PublishCtx): Promise<PublishResult> {
  const v = c.media.video;
  if (!v) throw new PublishError("Falta el video.", "permanent");
  const auth = { Authorization: `Bearer ${c.accessToken}`, "content-type": "application/json; charset=UTF-8" };
  const opts = c.post.platform_options?.tiktok ?? {};
  const info = await api(c, "TikTok", "https://open.tiktokapis.com/v2/post/publish/creator_info/query/", { method: "POST", headers: auth });
  const allowed: string[] = info.data?.privacy_level_options ?? [];
  if (!opts.privacy_level || !allowed.includes(opts.privacy_level)) {
    throw new PublishError("La privacidad elegida para TikTok ya no está disponible en tu cuenta. Edita la publicación y elígela de nuevo.", "permanent");
  }
  const maxSec = Number(info.data?.max_video_post_duration_sec) || 0;
  if (maxSec && v.duration && v.duration > maxSec + 0.5) {
    throw new PublishError(`El video dura ${Math.round(v.duration)} s y tu cuenta de TikTok permite hasta ${maxSec} s.`, "permanent");
  }
  const { chunkSize, total } = tiktokChunks(v.size);
  const contentType = extname(v.path).toLowerCase() === ".mov" ? "video/quicktime" : "video/mp4";
  const init = await api(c, "TikTok", "https://open.tiktokapis.com/v2/post/publish/video/init/", {
    method: "POST",
    headers: auth,
    body: JSON.stringify({
      post_info: {
        title: adaptCaption(c.post, "TikTok").text,
        privacy_level: opts.privacy_level,
        disable_comment: !opts.allow_comment || !!info.data?.comment_disabled,
        disable_duet: !opts.allow_duet || !!info.data?.duet_disabled,
        disable_stitch: !opts.allow_stitch || !!info.data?.stitch_disabled,
        brand_content_toggle: !!opts.brand_content,
        brand_organic_toggle: !!opts.brand_organic,
      },
      source_info: { source: "FILE_UPLOAD", video_size: v.size, chunk_size: chunkSize, total_chunk_count: total },
    }),
  });
  const fh = await open(v.path, "r");
  try {
    for (let i = 0; i < total; i++) {
      const start = i * chunkSize;
      const end = i === total - 1 ? v.size - 1 : start + chunkSize - 1;
      const buf = Buffer.alloc(end - start + 1);
      await fh.read(buf, 0, buf.length, start);
      const last = i === total - 1;
      let res: Response;
      try {
        res = await c.fetchFn(init.data.upload_url, {
          method: "PUT",
          headers: { "Content-Type": contentType, "Content-Length": String(buf.length), "Content-Range": `bytes ${start}-${end}/${v.size}` },
          body: buf,
        });
      } catch {
        // after the last chunk TikTok may already be publishing
        throw last ? uncertain("TikTok") : new PublishError("No se pudo subir el video a TikTok. Lo intentaremos de nuevo.", "transient");
      }
      if (!res.ok) throw last && res.status >= 500 ? uncertain("TikTok") : new PublishError("No se pudo subir el video a TikTok. Lo intentaremos de nuevo.", "transient");
    }
  } finally {
    await fh.close();
  }
  for (let i = 0; i < 60; i++) {
    const s = await api(c, "TikTok", "https://open.tiktokapis.com/v2/post/publish/status/fetch/", { method: "POST", headers: auth, body: JSON.stringify({ publish_id: init.data.publish_id }) }, { commit: true });
    if (s.data?.status === "PUBLISH_COMPLETE") {
      const id = s.data.publicaly_available_post_id?.[0];
      const note = opts.privacy_level === "SELF_ONLY" ? "Se publicó como privada (solo tú la ves)." : null;
      return { externalId: String(id ?? init.data.publish_id), permalink: id ? `https://www.tiktok.com/video/${id}` : null, note };
    }
    if (s.data?.status === "FAILED") throw new PublishError(`TikTok no pudo publicar el video (${String(s.data.fail_reason ?? "motivo desconocido").slice(0, 80)}).`, "permanent");
    await c.sleep(5000);
  }
  throw new PublishError("TikTok sigue procesando el video. Revisa tu perfil antes de reintentar.", "permanent");
}

// ───────────── YouTube (resumable upload) ─────────────
async function youtube(c: PublishCtx): Promise<PublishResult> {
  const v = c.media.video;
  if (!v) throw new PublishError("Falta el video.", "permanent");
  const cap = adaptCaption(c.post, "YouTube");
  let start: Response;
  try {
    start = await c.fetchFn("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
      method: "POST",
      headers: { Authorization: `Bearer ${c.accessToken}`, "content-type": "application/json; charset=UTF-8", "X-Upload-Content-Length": String(v.size), "X-Upload-Content-Type": "video/mp4" },
      body: JSON.stringify({
        snippet: { title: cap.title || c.post.title.slice(0, 100), description: cap.text, tags: cap.tags, categoryId: "22" },
        status: { privacyStatus: "public", selfDeclaredMadeForKids: false },
      }),
    });
  } catch {
    throw new PublishError("YouTube no respondió. Lo intentaremos de nuevo.", "transient");
  }
  const location = start.headers.get("location");
  if (!start.ok || !location) {
    if (start.status === 401) throw new PublishError("La sesión de YouTube venció. Vuelve a conectar la cuenta en Redes.", "auth");
    if (start.status === 403 && /quota/i.test(await start.text().catch(() => ""))) throw new PublishError("Se agotó la cuota diaria de YouTube. Lo intentaremos de nuevo.", "transient");
    throw new PublishError("YouTube rechazó la subida.", start.status >= 500 ? "transient" : "permanent");
  }
  const video = await api(
    c,
    "YouTube",
    location,
    { method: "PUT", headers: { "Content-Type": extname(v.path).toLowerCase() === ".mov" ? "video/quicktime" : "video/mp4", "Content-Length": String(v.size) }, body: await openAsBlob(v.path) },
    { commit: true },
  );
  const note = video.status?.privacyStatus && video.status.privacyStatus !== "public" ? "YouTube dejó el video privado (el proyecto de Google aún no pasa la auditoría de la API)." : null;
  return { externalId: String(video.id), permalink: `https://youtube.com/shorts/${video.id}`, note };
}

// ───────────── Pinterest ─────────────
async function pinterest(c: PublishCtx): Promise<PublishResult> {
  const board = c.settings?.board_id;
  if (!board) throw new PublishError("Elige un tablero de Pinterest en Redes.", "permanent");
  const cap = adaptCaption(c.post, "Pinterest");
  const imgs = c.media.images;
  if (!imgs.length) throw new PublishError("Pinterest necesita una imagen.", "permanent");
  const carousel = c.post.format === "carrusel" && imgs.length > 1;
  const items = imgs.slice(0, 5);
  const media_source = carousel ? { source_type: "multiple_image_urls", items: items.map((i) => ({ url: i.url })) } : { source_type: "image_url", url: imgs[0].url };
  const link = typeof c.post.platform_options?.pinterest?.link === "string" && /^https:\/\//.test(c.post.platform_options.pinterest.link) ? c.post.platform_options.pinterest.link : undefined;
  const pin = await api(c, "Pinterest", "https://api.pinterest.com/v5/pins", {
    method: "POST",
    headers: { Authorization: `Bearer ${c.accessToken}`, "content-type": "application/json" },
    body: JSON.stringify({ board_id: board, title: cap.title, description: cap.text, ...(link ? { link } : {}), media_source }),
  }, { commit: true });
  const note = carousel && imgs.length > 5 ? "Pinterest admite hasta 5 imágenes por pin: se publicaron las primeras 5." : null;
  return { externalId: String(pin.id), permalink: `https://www.pinterest.com/pin/${pin.id}/`, note };
}

export const ADAPTERS: Record<Platform, (c: PublishCtx) => Promise<PublishResult>> = {
  Instagram: instagram,
  Facebook: facebook,
  TikTok: tiktok,
  YouTube: youtube,
  Pinterest: pinterest,
};
