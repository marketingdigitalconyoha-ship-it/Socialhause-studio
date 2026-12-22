import type { Format, Platform } from "./calendar";

/** Formats each platform publishes automatically through its official API in this version. */
export const AUTO: Record<Platform, Format[]> = {
  Instagram: ["reel", "short", "carrusel", "historia", "post"],
  Facebook: ["reel", "short", "carrusel", "historia", "post"],
  TikTok: ["reel", "short"],
  YouTube: ["reel", "short"],
  Pinterest: ["post", "carrusel"],
};
const VIDEO_FORMATS = ["reel", "short"];

export interface ReadinessCtx {
  accounts: { platform: string; status: string }[];
  /** video: a video is attached; images: number of images available (carousel export or uploads). */
  media: { video: boolean; images: number };
}
export interface Readiness {
  platform: string;
  ok: boolean;
  reason: string | null;
}

/** For each platform of a post: can it publish automatically, and if not, why. */
export function readiness(post: { platforms: string[]; format: string }, ctx: ReadinessCtx): Readiness[] {
  return post.platforms.map((platform) => {
    const fail = (reason: string) => ({ platform, ok: false, reason });
    const auto = AUTO[platform as Platform] ?? [];
    if (!auto.includes(post.format as Format)) return fail(`${platform} no publica este formato automáticamente: publícalo a mano.`);
    const acc = ctx.accounts.find((a) => a.platform === platform);
    if (!acc || acc.status === "desconectada") return fail(`Conecta tu cuenta de ${platform} en Redes.`);
    if (acc.status !== "conectada") return fail(`Vuelve a conectar ${platform}: la sesión venció.`);
    const needsVideo = VIDEO_FORMATS.includes(post.format);
    if (needsVideo && !ctx.media.video) return fail("Falta el video: vincula un video aprobado o súbelo aquí.");
    if (post.format === "carrusel" && ctx.media.images < 2) return fail("Un carrusel necesita de 2 a 10 imágenes: prepara el carrusel para publicar.");
    if (post.format === "carrusel" && ctx.media.images > 10) return fail("Un carrusel admite hasta 10 imágenes.");
    if ((post.format === "post" || post.format === "historia") && !ctx.media.video && ctx.media.images < 1) return fail("Falta la imagen o el video de esta publicación.");
    if (post.format === "post" && platform === "Pinterest" && ctx.media.images < 1) return fail("Pinterest necesita una imagen.");
    return { platform, ok: true, reason: null };
  });
}

const clip = (s: string, n: number) => (s.length <= n ? s : s.slice(0, n - 1).trimEnd() + "…");
const tagList = (h: string[]) => h.map((t) => (t.startsWith("#") ? t : `#${t}`).replace(/\s+/g, ""));

/** Caption, title and tags shaped for each platform's limits. */
export function adaptCaption(post: { title: string; caption: string; hashtags: string[] }, platform: string): { text: string; title?: string; tags?: string[] } {
  const tags = tagList(post.hashtags);
  const join = (body: string, t: string[], max: number) => {
    const tail = t.length ? `\n\n${t.join(" ")}` : "";
    return clip(body, Math.max(0, max - tail.length)) + tail;
  };
  switch (platform) {
    case "Instagram":
      return { text: join(post.caption, tags.slice(0, 30), 2200) };
    case "TikTok":
      return { text: join(post.caption || post.title, tags.slice(0, 20), 2200) };
    case "Facebook":
      return { text: join(post.caption, tags.slice(0, 10), 5000) };
    case "YouTube": {
      const desc = join(post.caption, [...tags.slice(0, 10), "#Shorts"], 5000);
      return { title: clip(post.title.replace(/[<>]/g, ""), 100), text: desc, tags: tags.map((t) => t.slice(1)).slice(0, 15) };
    }
    case "Pinterest":
      return { title: clip(post.title, 100), text: join(post.caption, tags.slice(0, 5), 800) };
    default:
      return { text: post.caption };
  }
}
