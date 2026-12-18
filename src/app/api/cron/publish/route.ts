import { NextResponse, type NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { fbPublish, igContainerStatus, igCreateContainer, igPublish, igRefresh } from "@/lib/meta";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Post = {
  id: string;
  user_id: string;
  title: string;
  platform: string;
  caption: string | null;
  media_path: string;
  media_type: "video" | "image";
  cover_path: string | null;
  container_id: string | null;
  scheduled_at: string;
  attempts: number;
};
type Conn = { account_id: string; access_token: string; expires_at: string | null };

const MAX_ATTEMPTS = 3;

export async function GET(req: NextRequest) {
  if (req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "no autorizado" }, { status: 401 });
  }
  const db = supabaseAdmin();
  const log: string[] = [];

  /* 1) Renueva tokens de Instagram que vencen en menos de 7 días. */
  const soon = new Date(Date.now() + 7 * 86400000).toISOString();
  const { data: old } = await db.from("connections").select("*").eq("platform", "instagram").lt("expires_at", soon);
  for (const c of old ?? []) {
    try {
      const r = await igRefresh(c.access_token);
      await db.from("connections").update({ access_token: r.token, expires_at: r.expiresAt, updated_at: new Date().toISOString() })
        .eq("user_id", c.user_id).eq("platform", "instagram");
      log.push(`token IG renovado ${c.user_id}`);
    } catch (e) {
      log.push(`no se pudo renovar token IG ${c.user_id}: ${msg(e)}`);
    }
  }

  const conns = new Map<string, Conn>();
  async function conn(userId: string, platform: "instagram" | "facebook") {
    const k = `${userId}:${platform}`;
    if (!conns.has(k)) {
      const { data } = await db.from("connections").select("account_id,access_token,expires_at")
        .eq("user_id", userId).eq("platform", platform).maybeSingle();
      if (data) conns.set(k, data);
    }
    return conns.get(k);
  }
  const signed = async (path: string) => {
    const { data, error } = await db.storage.from("media").createSignedUrl(path, 7200);
    if (error || !data) throw new Error("No se pudo preparar el archivo para subirlo.");
    return data.signedUrl;
  };
  const fail = async (p: Post, e: unknown) => {
    const attempts = p.attempts + 1;
    const again = attempts < MAX_ATTEMPTS;
    await db.from("posts").update({
      status: again ? "queued" : "failed",
      attempts,
      container_id: null,
      error: again ? null : msg(e),
    }).eq("id", p.id);
    log.push(`${p.id} ${again ? "reintento" : "falló"}: ${msg(e)}`);
  };

  /* 2) Instagram: termina los videos que ya procesó. */
  const { data: processing } = await db.from("posts").select("*").eq("status", "processing").not("container_id", "is", null).limit(20);
  for (const p of (processing ?? []) as Post[]) {
    const c = await conn(p.user_id, "instagram");
    if (!c) { await fail({ ...p, attempts: MAX_ATTEMPTS }, "Instagram no está conectado."); continue; }
    try {
      const s = await igContainerStatus(p.container_id!, c.access_token);
      if (s.code === "FINISHED") {
        const id = await igPublish(c.account_id, c.access_token, p.container_id!);
        await db.from("posts").update({ status: "published", external_id: id, published_at: new Date().toISOString(), error: null }).eq("id", p.id);
        log.push(`${p.id} publicado en Instagram`);
      } else if (s.code === "ERROR" || s.code === "EXPIRED") {
        await fail(p, `Instagram no pudo procesar el archivo (${s.detail ?? s.code}). Revisa que sea MP4 vertical de 3 s a 15 min.`);
      } else if (Date.now() - new Date(p.scheduled_at).getTime() > 45 * 60000) {
        await fail({ ...p, attempts: MAX_ATTEMPTS }, "Instagram tardó demasiado procesando el video.");
      }
    } catch (e) {
      await fail(p, e);
    }
  }

  /* 3) Toma los posts a los que ya les tocó. */
  const { data: due } = await db.from("posts").select("*").eq("status", "queued")
    .lte("scheduled_at", new Date().toISOString()).order("scheduled_at").limit(10);

  for (const p of (due ?? []) as Post[]) {
    // Lo reservamos para que otra corrida no lo publique dos veces.
    const { data: claimed } = await db.from("posts").update({ status: "processing" })
      .eq("id", p.id).eq("status", "queued").select("id");
    if (!claimed?.length) continue;

    try {
      if (p.platform === "tt" || p.platform === "yt") {
        await db.from("posts").update({ status: "manual" }).eq("id", p.id);
        log.push(`${p.id} listo para subir a mano`);
        continue;
      }

      const caption = p.caption || p.title;
      const mediaUrl = await signed(p.media_path);

      if (p.platform === "fb") {
        const c = await conn(p.user_id, "facebook");
        if (!c) throw Object.assign(new Error("Facebook no está conectado. Ve a Conexiones."), { final: true });
        const id = await fbPublish(c.account_id, c.access_token, { kind: p.media_type, mediaUrl, caption, title: p.title });
        await db.from("posts").update({ status: "published", external_id: id, published_at: new Date().toISOString(), error: null }).eq("id", p.id);
        log.push(`${p.id} publicado en Facebook`);
        continue;
      }

      // igr / igp
      const c = await conn(p.user_id, "instagram");
      if (!c) throw Object.assign(new Error("Instagram no está conectado. Ve a Conexiones."), { final: true });
      const coverUrl = p.cover_path ? await signed(p.cover_path) : undefined;
      const container = await igCreateContainer(c.account_id, c.access_token, {
        kind: p.platform === "igr" ? "reel" : "image",
        mediaUrl,
        caption,
        coverUrl,
      });
      await db.from("posts").update({ container_id: container }).eq("id", p.id);
      // Las fotos suelen quedar listas al instante; los videos se terminan en la próxima corrida.
      if (p.platform === "igp") {
        const s = await igContainerStatus(container, c.access_token).catch(() => null);
        if (s?.code === "FINISHED") {
          const id = await igPublish(c.account_id, c.access_token, container);
          await db.from("posts").update({ status: "published", external_id: id, published_at: new Date().toISOString(), error: null }).eq("id", p.id);
          log.push(`${p.id} publicado en Instagram`);
          continue;
        }
      }
      log.push(`${p.id} enviado a Instagram, procesando`);
    } catch (e) {
      const final = typeof e === "object" && e !== null && "final" in e;
      await fail(final ? { ...p, attempts: MAX_ATTEMPTS } : p, e);
    }
  }

  return NextResponse.json({ ok: true, log });
}

function msg(e: unknown) {
  return e instanceof Error ? e.message : typeof e === "string" ? e : "Error desconocido";
}
