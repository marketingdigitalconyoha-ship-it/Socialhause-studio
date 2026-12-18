export type PlatformKey = "igr" | "igp" | "fb" | "tt" | "yt";

export const PLATFORMS: Record<
  PlatformKey,
  { name: string; color: string; auto: boolean; accepts: ("video" | "image")[] }
> = {
  igr: { name: "IG Reels", color: "#ff8ac2", auto: true, accepts: ["video"] },
  igp: { name: "IG Foto", color: "#ffb3d6", auto: true, accepts: ["image"] },
  fb: { name: "Facebook", color: "#8ab4ff", auto: true, accepts: ["video", "image"] },
  tt: { name: "TikTok", color: "#7ef0e8", auto: false, accepts: ["video"] },
  yt: { name: "YT Shorts", color: "#ff6b6b", auto: false, accepts: ["video"] },
};

export const STATUS_LABEL: Record<string, string> = {
  queued: "En cola",
  processing: "Procesando",
  published: "Publicado",
  failed: "Falló",
  manual: "Te toca subirlo",
  done: "Subido a mano",
};
