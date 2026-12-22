import { mkdtempSync, rmSync, statSync } from "node:fs";
import { join, extname } from "node:path";
import { tmpdir } from "node:os";
import type { SupabaseClient } from "@supabase/supabase-js";
import { decrypt, encrypt } from "@sh/core";
import { envFromProcess, refreshTokens } from "@sh/core/oauth";
import { ADAPTERS } from "./social";
import type { PubDeps, PostRow } from "./publisher";
import { supabaseStorage } from "./storage";

const URL_PLATFORMS = ["Instagram", "Facebook", "Pinterest"];
const must = <T>(r: { data: T | null; error: any }): T => {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
};

export function supabasePubDeps(sb: SupabaseClient): PubDeps {
  const storage = supabaseStorage(sb);
  const signed = async (bucket: string, path: string) => {
    const { data, error } = await sb.storage.from(bucket).createSignedUrl(path, 3600);
    if (error || !data) throw new Error(`Archivo no disponible (${bucket}).`);
    return data.signedUrl;
  };
  const own = (uid: string, path: string) => {
    if (!path.startsWith(`${uid}/`) || path.includes("..")) throw new Error("Archivo no válido.");
    return path;
  };
  return {
    now: () => new Date(),
    reap: async () => must(await sb.rpc("reap_publications")) as any,
    enqueue: async () => must(await sb.rpc("enqueue_due_publications")) as number,
    claim: async () => {
      const r = must(await sb.rpc("claim_publication")) as any;
      return r?.id ? r : null;
    },
    getPost: async (id) => (await sb.from("posts").select("*").eq("id", id).maybeSingle()).data as any,
    getAccount: async (uid, platform) => {
      const { data: a } = await sb.from("social_accounts").select("id,platform,status,external_id,settings,expires_at").eq("user_id", uid).eq("platform", platform).maybeSingle();
      if (!a) return null;
      const { data: t } = await sb.from("social_tokens").select("access_token,refresh_token").eq("account_id", a.id).maybeSingle();
      if (!t) return { ...(a as any), status: a.status === "conectada" ? "reconectar" : a.status, accessToken: "", refreshToken: null };
      return { ...(a as any), accessToken: decrypt(t.access_token), refreshToken: t.refresh_token ? decrypt(t.refresh_token) : null };
    },
    saveTokens: async (id, t) => {
      must(await sb.from("social_tokens").update({ access_token: encrypt(t.accessToken), ...(t.refreshToken ? { refresh_token: encrypt(t.refreshToken) } : {}), updated_at: new Date().toISOString() }).eq("account_id", id));
      must(await sb.from("social_accounts").update({ expires_at: t.expiresAt, updated_at: new Date().toISOString() }).eq("id", id));
    },
    updateAccount: async (id, patch) => void must(await sb.from("social_accounts").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id)),
    updatePublication: async (id, patch) => void must(await sb.from("publications").update(patch).eq("id", id)),
    listPublications: async (postId) => must(await sb.from("publications").select("id,user_id,post_id,platform,status,attempts").eq("post_id", postId)) as any,
    updatePost: async (id, patch) => void must(await sb.from("posts").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id)),
    notify: async (n) => void must(await sb.from("notifications").insert({ body: "", ...n })),
    refresh: (platform, t) => refreshTokens(platform, t, envFromProcess()),
    adapters: ADAPTERS,
    resolveMedia: async (post: PostRow, platform: string) => {
      const uid = post.user_id;
      let video: { bucket: string; path: string } | null = null;
      let images: { bucket: string; path: string }[] = [];
      if (post.output_id) {
        const { data: o } = await sb.from("outputs").select("file_path,user_id,status").eq("id", post.output_id).maybeSingle();
        if (o?.file_path && o.user_id === uid) video = { bucket: "outputs", path: own(uid, o.file_path) };
      }
      if (!video) {
        const v = (post.media ?? []).find((m) => m.kind === "video");
        if (v) video = { bucket: "post-media", path: own(uid, v.path) };
      }
      if (post.carousel_id) {
        const { data: c } = await sb.from("carousels").select("user_id,export_paths,exported_at,updated_at").eq("id", post.carousel_id).maybeSingle();
        if (c && c.user_id === uid && c.export_paths?.length) {
          if (c.exported_at && c.updated_at && new Date(c.updated_at).getTime() > new Date(c.exported_at).getTime() + 5000) {
            throw new Error("Un carrusel cambió después de prepararlo para publicar. Ábrelo y vuelve a prepararlo.");
          }
          images = c.export_paths.map((p: string) => ({ bucket: "post-media", path: own(uid, p) }));
        }
      }
      if (!images.length) images = (post.media ?? []).filter((m) => m.kind === "image").map((m) => ({ bucket: "post-media", path: own(uid, m.path) }));

      let dir: string | null = null;
      const media: any = { images: [] as { url: string }[] };
      if (video) {
        const url = await signed(video.bucket, video.path);
        if (URL_PLATFORMS.includes(platform)) media.video = { url, path: "", size: 0 };
        else {
          dir = mkdtempSync(join(process.env.WORK_DIR || tmpdir(), "pub-"));
          const file = join(dir, `video${extname(video.path) || ".mp4"}`);
          await storage.download(video.bucket, video.path, file);
          media.video = { url, path: file, size: statSync(file).size };
        }
      }
      for (const im of images) media.images.push({ url: await signed(im.bucket, im.path) });
      return { media, cleanup: async () => void (dir && rmSync(dir, { recursive: true, force: true })) };
    },
  };
}
