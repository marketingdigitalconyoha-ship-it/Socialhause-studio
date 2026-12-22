import { readiness, type Platform } from "@sh/core";
import { OAuthError } from "@sh/core/oauth";
import { PublishError, type PublishCtx, type PublishResult } from "./social";

export const BACKOFF_MIN = [5, 15, 45];
export const MAX_ATTEMPTS = 3;
const MAX_PER_TICK = 10;

export interface Pub {
  id: string;
  user_id: string;
  post_id: string;
  platform: string;
  status: string;
  attempts: number;
}
export interface PostRow {
  id: string;
  user_id: string;
  title: string;
  platforms: string[];
  format: string;
  status: string;
  publish_consent_at: string | null;
  scheduled_at?: string | null;
  caption: string;
  hashtags: string[];
  platform_options: Record<string, any>;
  media: { path: string; kind: "image" | "video" }[];
  output_id: string | null;
  carousel_id: string | null;
}
export interface AccountRow {
  id: string;
  platform: string;
  status: string;
  external_id: string;
  settings: Record<string, any>;
  expires_at: string | null;
  accessToken: string;
  refreshToken: string | null;
}
export interface PubDeps {
  now(): Date;
  reap(): Promise<Pub[]>;
  enqueue(): Promise<number>;
  claim(): Promise<Pub | null>;
  getPost(id: string): Promise<PostRow | null>;
  getAccount(userId: string, platform: string): Promise<AccountRow | null>;
  saveTokens(accountId: string, t: { accessToken: string; refreshToken: string | null; expiresAt: string | null }): Promise<void>;
  updateAccount(id: string, patch: Record<string, unknown>): Promise<void>;
  updatePublication(id: string, patch: Record<string, unknown>): Promise<void>;
  listPublications(postId: string): Promise<Pub[]>;
  updatePost(id: string, patch: Record<string, unknown>): Promise<void>;
  notify(n: { user_id: string; kind: "publicada" | "error" | "aviso"; title: string; body?: string; link?: string }): Promise<void>;
  resolveMedia(post: PostRow, platform: string): Promise<{ media: PublishCtx["media"]; cleanup: () => Promise<void> }>;
  adapters: Record<Platform, (c: PublishCtx) => Promise<PublishResult>>;
  refresh(platform: Platform, t: { accessToken: string; refreshToken: string | null }): Promise<{ accessToken: string; refreshToken: string | null; expiresAt: string | null } | null>;
  fetchFn?: typeof fetch;
}

const link = (postId: string) => `/calendario?post=${postId}`;

/** One pass: unblock stuck rows, queue due posts, publish what is ready. Never throws. */
export async function publishTick(d: PubDeps): Promise<void> {
  try {
    for (const r of await d.reap()) {
      await d.notify({ user_id: r.user_id, kind: "error", title: `Revisa ${r.platform}`, body: "Una publicación quedó a medias. Revisa en la red si salió antes de reintentar.", link: link(r.post_id) });
    }
    await d.enqueue();
    for (let i = 0; i < MAX_PER_TICK; i++) {
      const p = await d.claim();
      if (!p) break;
      await publishOne(d, p);
    }
  } catch (e) {
    console.error("[publisher]", e);
  }
}

async function fail(d: PubDeps, p: Pub, post: PostRow | null, msg: string, retry: boolean) {
  if (retry && p.attempts < MAX_ATTEMPTS) {
    const wait = BACKOFF_MIN[Math.min(p.attempts, BACKOFF_MIN.length) - 1] * 60_000;
    await d.updatePublication(p.id, { status: "pendiente", error: msg, next_attempt_at: new Date(d.now().getTime() + wait).toISOString() });
    return;
  }
  await d.updatePublication(p.id, { status: "error", error: msg });
  await d.notify({ user_id: p.user_id, kind: "error", title: `No se pudo publicar en ${p.platform}`, body: `${post?.title ? `"${post.title}": ` : ""}${msg}`, link: link(p.post_id) });
}

export async function publishOne(d: PubDeps, p: Pub): Promise<void> {
  // ── before anything is sent: every failure here is safe to retry ──
  let post: PostRow | null = null;
  let acc: AccountRow;
  let token: string;
  let resolved: Awaited<ReturnType<PubDeps["resolveMedia"]>> | null = null;
  const platform = p.platform as Platform;
  try {
    post = await d.getPost(p.post_id);
    if (!post || post.user_id !== p.user_id || post.status !== "programada" || !post.publish_consent_at || !post.platforms.includes(p.platform)) {
      await d.updatePublication(p.id, { status: "omitida", error: "Ya no estaba programada o autorizada para esta red." });
      return;
    }
    if (post.scheduled_at && new Date(post.scheduled_at).getTime() > d.now().getTime() + 60_000) {
      await d.updatePublication(p.id, { status: "omitida", error: "Se reprogramó: saldrá en la nueva fecha." });
      return;
    }
    const account = await d.getAccount(p.user_id, platform);
    const ready = readiness({ platforms: [platform], format: post.format }, { accounts: account ? [account] : [], media: { video: true, images: 10 } })[0];
    if (!ready.ok) return fail(d, p, post, ready.reason!, false);
    acc = account!;
    token = acc.accessToken;
    if (acc.expires_at && new Date(acc.expires_at).getTime() < d.now().getTime() + 60 * 60_000) {
      try {
        const n = await d.refresh(platform, { accessToken: acc.accessToken, refreshToken: acc.refreshToken });
        if (n) {
          token = n.accessToken;
          await d.saveTokens(acc.id, n);
        }
      } catch (e) {
        if (e instanceof OAuthError && e.reconnect) {
          await d.updateAccount(acc.id, { status: "reconectar", last_error: "La sesión venció." });
          return fail(d, p, post, `La sesión de ${platform} venció. Vuelve a conectar la cuenta en Redes.`, false);
        }
        return fail(d, p, post, `No pudimos renovar la sesión de ${platform}. Lo intentaremos de nuevo.`, true);
      }
    }
    resolved = await d.resolveMedia(post, platform);
  } catch (e) {
    await resolved?.cleanup().catch(() => {});
    if (e instanceof PublishError) return fail(d, p, post, e.message, e.kind === "transient");
    console.error(`[publisher] ${p.id} before publishing`, e);
    return fail(d, p, post, "No pudimos preparar la publicación. Lo intentaremos de nuevo.", true);
  }

  // ── sending: errors are classified by the adapter ──
  let result: PublishResult;
  try {
    result = await d.adapters[platform]({
      accessToken: token,
      externalId: acc.external_id,
      settings: acc.settings ?? {},
      post: { id: post.id, title: post.title, format: post.format, caption: post.caption, hashtags: post.hashtags, platform_options: post.platform_options ?? {} },
      media: resolved.media,
      fetchFn: d.fetchFn ?? fetch,
      sleep: (ms) => new Promise((res) => setTimeout(res, ms)),
    });
  } catch (e) {
    await resolved.cleanup().catch(() => {});
    if (e instanceof PublishError) {
      if (e.kind === "auth") await d.updateAccount(acc.id, { status: "reconectar", last_error: e.message }).catch(() => {});
      return fail(d, p, post, e.message, e.kind === "transient");
    }
    // unknown error while talking to the network: it may have gone out, so never retry automatically
    console.error(`[publisher] ${p.id} while publishing`, e);
    return fail(d, p, post, `${platform} pudo haber recibido la publicación, pero algo falló. Revisa tu perfil antes de reintentar.`, false);
  }
  await resolved.cleanup().catch(() => {});

  // ── it is live: record it; if the database fails, leave the row "publicando" (the reaper asks the user to check, never re-publishes) ──
  try {
    await d.updatePublication(p.id, { status: "publicada", external_id: result.externalId, permalink: result.permalink, error: result.note, published_at: d.now().toISOString() });
    await finalize(d, post);
  } catch (e) {
    console.error(`[publisher] ${p.id} published but not recorded`, e);
  }
}

/** When every platform of a post is done, the post is publicada. */
async function finalize(d: PubDeps, post: PostRow) {
  const pubs = await d.listPublications(post.id);
  const done = pubs.filter((x) => x.status === "publicada");
  if (!done.length || pubs.some((x) => x.status !== "publicada" && x.status !== "omitida")) return;
  await d.updatePost(post.id, { status: "publicada", published_at: d.now().toISOString() });
  await d.notify({ user_id: post.user_id, kind: "publicada", title: `Publicado: ${post.title}`, body: `En ${done.map((x) => x.platform).join(", ")}.`, link: link(post.id) });
}
