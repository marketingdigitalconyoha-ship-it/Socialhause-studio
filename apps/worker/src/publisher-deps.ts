import { mkdtempSync, rmSync, statSync } from "node:fs";
import { join, extname } from "node:path";
import { tmpdir } from "node:os";
import type { SupabaseClient } from "@supabase/supabase-js";
import { decrypt, encrypt, probe } from "@sh/core";
import { envFromProcess, refreshTokens } from "@sh/core/oauth";
import { ADAPTERS, PublishError } from "./social";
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
    getPost: async (id) => must(await sb.from("posts").select("*").eq("id", id).maybeSingle()) as any,
    getAccount: async (uid, platform) => {
      const a = must(await sb.from("social_accounts").select("id,platform,status,external_id,settings,expires_at").eq("user_id", uid).eq("platform", platform).maybeSingle()) as any;
      if (!a) return null;
      const t = must(await sb.from("social_tokens").select("access_token,refresh_token").eq("account_id", a.id).maybeSingle()) as any;
      const broken = async () => {
        await sb.from("social_accounts").update({ status: "reconectar", last_error: "No pudimos leer la sesión guardada.", updated_at: new Date().toISOString() }).eq("id", a.id);
        return { ...a, status: "reconectar", accessToken: "", refreshToken: null };
      };
      if (!t) return a.status === "conectada" ? broken() : { ...a, accessToken: "", refreshToken: null };
      try {
        return { ...a, accessToken: decrypt(t.access_token), refreshToken: t.refresh_token ? decrypt(t.refresh_token) : null };
      } catch {
        return broken(); // e.g. TOKEN_ENC_KEY changed
      }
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
      const snap = (post as any).consent_snapshot ?? {};
      if (post.output_id) {
        const o = must(await sb.from("outputs").select("file_path,user_id,status").eq("id", post.output_id).maybeSingle()) as any;
        if (!o || o.user_id !== uid) throw new PublishError("El video vinculado ya no existe.", "permanent");
        if (o.status !== "aprobado") throw new PublishError("El video vinculado ya no está aprobado. Apruébalo y vuelve a autorizar la publicación.", "permanent");
        if (!o.file_path || o.file_path !== snap.output_file) throw new PublishError("El video cambió después de autorizar la publicación. Revísalo y vuelve a autorizarla.", "permanent");
        video = { bucket: "outputs", path: own(uid, o.file_path) };
      }
      if (!video) {
        const v = (post.media ?? []).find((m) => m.kind === "video");
        if (v) video = { bucket: "post-media", path: own(uid, v.path) };
      }
      if (post.carousel_id) {
        const c = must(await sb.from("carousels").select("user_id,export_paths,exported_at").eq("id", post.carousel_id).maybeSingle()) as any;
        if (!c || c.user_id !== uid) throw new PublishError("El carrusel vinculado ya no existe.", "permanent");
        if (!c.export_paths?.length) throw new PublishError("Un carrusel necesita imágenes: ábrelo y toca \"Preparar para publicar\".", "permanent");
        const same = c.exported_at && snap.carousel_exported_at && new Date(c.exported_at).getTime() === new Date(snap.carousel_exported_at).getTime();
        if (!same) throw new PublishError("Las imágenes del carrusel cambiaron después de autorizar la publicación. Revísalas y vuelve a autorizarla.", "permanent");
        images = c.export_paths.map((p: string) => ({ bucket: "post-media", path: own(uid, p) }));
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
          let duration: number | undefined;
          try {
            duration = (await probe(file)).duration;
          } catch {
            duration = undefined;
          }
          media.video = { url, path: file, size: statSync(file).size, duration };
        }
      }
      for (const im of images) media.images.push({ url: await signed(im.bucket, im.path) });
      return { media, cleanup: async () => void (dir && rmSync(dir, { recursive: true, force: true })) };
    },
  };
}
