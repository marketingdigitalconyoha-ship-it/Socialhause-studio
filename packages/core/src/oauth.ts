import { createHmac, timingSafeEqual } from "node:crypto";
import type { Platform } from "./calendar";

/** Server only. Official OAuth flows for each network (authorize URL, code exchange, refresh). */

export interface OAuthEnv {
  siteUrl: string;
  META_APP_ID?: string;
  META_APP_SECRET?: string;
  INSTAGRAM_APP_ID?: string;
  INSTAGRAM_APP_SECRET?: string;
  TIKTOK_CLIENT_KEY?: string;
  TIKTOK_CLIENT_SECRET?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  PINTEREST_APP_ID?: string;
  PINTEREST_APP_SECRET?: string;
  META_GRAPH_VERSION?: string;
}

export function envFromProcess(): OAuthEnv {
  const e = process.env;
  return {
    siteUrl: (e.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, ""),
    META_APP_ID: e.META_APP_ID,
    META_APP_SECRET: e.META_APP_SECRET,
    INSTAGRAM_APP_ID: e.INSTAGRAM_APP_ID,
    INSTAGRAM_APP_SECRET: e.INSTAGRAM_APP_SECRET,
    TIKTOK_CLIENT_KEY: e.TIKTOK_CLIENT_KEY,
    TIKTOK_CLIENT_SECRET: e.TIKTOK_CLIENT_SECRET,
    GOOGLE_CLIENT_ID: e.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: e.GOOGLE_CLIENT_SECRET,
    PINTEREST_APP_ID: e.PINTEREST_APP_ID,
    PINTEREST_APP_SECRET: e.PINTEREST_APP_SECRET,
    META_GRAPH_VERSION: e.META_GRAPH_VERSION,
  };
}

const graph = (env: OAuthEnv) => `https://graph.facebook.com/${env.META_GRAPH_VERSION || "v23.0"}`;
export const redirectUri = (p: Platform, env: OAuthEnv) => `${env.siteUrl}/api/social/${p.toLowerCase()}/callback`;

export const PROVIDERS: Record<Platform, { scopes: string[]; configured: (env: OAuthEnv) => boolean }> = {
  Instagram: { scopes: ["instagram_business_basic", "instagram_business_content_publish"], configured: (e) => !!(e.INSTAGRAM_APP_ID && e.INSTAGRAM_APP_SECRET) },
  Facebook: { scopes: ["pages_show_list", "pages_manage_posts", "pages_read_engagement"], configured: (e) => !!(e.META_APP_ID && e.META_APP_SECRET) },
  TikTok: { scopes: ["user.info.basic", "video.publish"], configured: (e) => !!(e.TIKTOK_CLIENT_KEY && e.TIKTOK_CLIENT_SECRET) },
  YouTube: {
    scopes: ["https://www.googleapis.com/auth/youtube.upload", "https://www.googleapis.com/auth/youtube.readonly"],
    configured: (e) => !!(e.GOOGLE_CLIENT_ID && e.GOOGLE_CLIENT_SECRET),
  },
  Pinterest: { scopes: ["boards:read", "boards:write", "pins:read", "pins:write", "user_accounts:read"], configured: (e) => !!(e.PINTEREST_APP_ID && e.PINTEREST_APP_SECRET) },
};

// ───────────── state (CSRF) ─────────────
const b64u = (b: Buffer | string) => Buffer.from(b).toString("base64url");
const STATE_TTL = 10 * 60_000;

export function signState(s: { uid: string; platform: string; nonce: string }, secret: string, now = Date.now()): string {
  const body = b64u(JSON.stringify({ ...s, exp: now + STATE_TTL }));
  return `${body}.${b64u(createHmac("sha256", secret).update(body).digest())}`;
}

/** Null when the callback's state is valid for this user, network and browser; else a Spanish reason. */
export function verifyState(state: string, secret: string, expect: { uid: string; platform: string; nonce: string }, now = Date.now()): string | null {
  const [body, sig] = String(state ?? "").split(".");
  if (!body || !sig) return "Solicitud no válida.";
  const good = createHmac("sha256", secret).update(body).digest();
  const given = Buffer.from(sig, "base64url");
  if (given.length !== good.length || !timingSafeEqual(given, good)) return "Solicitud no válida.";
  let s: any;
  try {
    s = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return "Solicitud no válida.";
  }
  if (s.exp < now) return "La conexión venció. Inténtalo de nuevo.";
  if (s.uid !== expect.uid) return "Esta conexión se inició con otra cuenta.";
  if (s.platform !== expect.platform) return "La red no coincide.";
  if (s.nonce !== expect.nonce) return "Termina la conexión en el mismo navegador donde la empezaste.";
  return null;
}

// ───────────── authorize ─────────────
export function authorizeUrl(p: Platform, state: string, env: OAuthEnv): string {
  const redirect = redirectUri(p, env);
  const scope = PROVIDERS[p].scopes;
  const q = (base: string, params: Record<string, string>) => `${base}?${new URLSearchParams(params).toString()}`;
  switch (p) {
    case "Instagram":
      return q("https://www.instagram.com/oauth/authorize", { client_id: env.INSTAGRAM_APP_ID!, redirect_uri: redirect, response_type: "code", scope: scope.join(","), state });
    case "Facebook":
      return q(`https://www.facebook.com/${env.META_GRAPH_VERSION || "v23.0"}/dialog/oauth`, { client_id: env.META_APP_ID!, redirect_uri: redirect, response_type: "code", scope: scope.join(","), state });
    case "TikTok":
      return q("https://www.tiktok.com/v2/auth/authorize/", { client_key: env.TIKTOK_CLIENT_KEY!, redirect_uri: redirect, response_type: "code", scope: scope.join(","), state });
    case "YouTube":
      return q("https://accounts.google.com/o/oauth2/v2/auth", {
        client_id: env.GOOGLE_CLIENT_ID!,
        redirect_uri: redirect,
        response_type: "code",
        scope: scope.join(" "),
        access_type: "offline",
        prompt: "consent",
        include_granted_scopes: "true",
        state,
      });
    case "Pinterest":
      return q("https://www.pinterest.com/oauth/", { client_id: env.PINTEREST_APP_ID!, redirect_uri: redirect, response_type: "code", scope: scope.join(","), state });
  }
}

// ───────────── exchange ─────────────
export interface Connected {
  externalId: string;
  name: string;
  handle: string;
  avatar: string | null;
  accessToken: string;
  refreshToken: string | null;
  expiresAt: string | null;
  scopes: string;
  settings: Record<string, unknown>;
}

export class OAuthError extends Error {
  constructor(message: string, public reconnect = false) {
    super(message);
    this.name = "OAuthError";
  }
}

async function call(fetchFn: typeof fetch, url: string, init?: RequestInit): Promise<any> {
  const res = await fetchFn(url, init);
  const j: any = await res.json().catch(() => ({}));
  if (!res.ok || j.error_message || (j.error && typeof j.error === "string") || (j.error?.code && j.error.code !== "ok")) {
    const reconnect = res.status === 400 || res.status === 401 || /invalid_grant|expired|revoked|OAuthException/i.test(JSON.stringify(j));
    throw new OAuthError("No pudimos conectar la cuenta. Intenta de nuevo y acepta todos los permisos.", reconnect);
  }
  return j;
}
const form = (o: Record<string, string>) => ({ method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(o).toString() });
const exp = (sec: number | undefined, now: number) => (sec ? new Date(now + sec * 1000).toISOString() : null);

export async function exchangeCode(p: Platform, code: string, env: OAuthEnv, fetchFn: typeof fetch = fetch, now = Date.now()): Promise<Connected> {
  const redirect = redirectUri(p, env);
  switch (p) {
    case "Instagram": {
      const short = await call(fetchFn, "https://api.instagram.com/oauth/access_token", form({ client_id: env.INSTAGRAM_APP_ID!, client_secret: env.INSTAGRAM_APP_SECRET!, grant_type: "authorization_code", redirect_uri: redirect, code }));
      const long = await call(fetchFn, `https://graph.instagram.com/access_token?${new URLSearchParams({ grant_type: "ig_exchange_token", client_secret: env.INSTAGRAM_APP_SECRET!, access_token: short.access_token })}`);
      const me = await call(fetchFn, `https://graph.instagram.com/me?${new URLSearchParams({ fields: "user_id,username,name,profile_picture_url,account_type", access_token: long.access_token })}`);
      return {
        externalId: String(me.user_id ?? short.user_id),
        name: me.name || me.username || "",
        handle: me.username ? `@${me.username}` : "",
        avatar: me.profile_picture_url ?? null,
        accessToken: long.access_token,
        refreshToken: null,
        expiresAt: exp(long.expires_in, now),
        scopes: PROVIDERS.Instagram.scopes.join(","),
        settings: { account_type: me.account_type ?? null },
      };
    }
    case "Facebook": {
      const short = await call(fetchFn, `${graph(env)}/oauth/access_token?${new URLSearchParams({ client_id: env.META_APP_ID!, client_secret: env.META_APP_SECRET!, redirect_uri: redirect, code })}`);
      const long = await call(fetchFn, `${graph(env)}/oauth/access_token?${new URLSearchParams({ grant_type: "fb_exchange_token", client_id: env.META_APP_ID!, client_secret: env.META_APP_SECRET!, fb_exchange_token: short.access_token })}`);
      const pages = await call(fetchFn, `${graph(env)}/me/accounts?${new URLSearchParams({ fields: "id,name,access_token,picture", access_token: long.access_token })}`);
      const page = pages.data?.[0];
      if (!page) throw new OAuthError("Tu cuenta no administra ninguna página de Facebook. Crea una página o pide acceso de administradora.");
      return {
        externalId: String(page.id),
        name: page.name ?? "",
        handle: page.name ?? "",
        avatar: page.picture?.data?.url ?? null,
        accessToken: page.access_token,
        refreshToken: null,
        expiresAt: null,
        scopes: PROVIDERS.Facebook.scopes.join(","),
        settings: { pages: (pages.data ?? []).map((x: any) => ({ id: String(x.id), name: x.name })) },
      };
    }
    case "TikTok": {
      const t = await call(fetchFn, "https://open.tiktokapis.com/v2/oauth/token/", form({ client_key: env.TIKTOK_CLIENT_KEY!, client_secret: env.TIKTOK_CLIENT_SECRET!, code, grant_type: "authorization_code", redirect_uri: redirect }));
      const u = await call(fetchFn, "https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,avatar_url,username", { headers: { Authorization: `Bearer ${t.access_token}` } });
      const user = u.data?.user ?? {};
      return {
        externalId: String(t.open_id ?? user.open_id),
        name: user.display_name ?? "",
        handle: user.username ? `@${user.username}` : "",
        avatar: user.avatar_url ?? null,
        accessToken: t.access_token,
        refreshToken: t.refresh_token ?? null,
        expiresAt: exp(t.expires_in, now),
        scopes: t.scope ?? PROVIDERS.TikTok.scopes.join(","),
        settings: {},
      };
    }
    case "YouTube": {
      const t = await call(fetchFn, "https://oauth2.googleapis.com/token", form({ client_id: env.GOOGLE_CLIENT_ID!, client_secret: env.GOOGLE_CLIENT_SECRET!, code, grant_type: "authorization_code", redirect_uri: redirect }));
      const ch = await call(fetchFn, "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true", { headers: { Authorization: `Bearer ${t.access_token}` } });
      const c = ch.items?.[0];
      if (!c) throw new OAuthError("Esa cuenta de Google no tiene un canal de YouTube. Crea el canal y vuelve a conectar.");
      return {
        externalId: String(c.id),
        name: c.snippet?.title ?? "",
        handle: c.snippet?.customUrl ?? "",
        avatar: c.snippet?.thumbnails?.default?.url ?? null,
        accessToken: t.access_token,
        refreshToken: t.refresh_token ?? null,
        expiresAt: exp(t.expires_in, now),
        scopes: t.scope ?? PROVIDERS.YouTube.scopes.join(" "),
        settings: {},
      };
    }
    case "Pinterest": {
      const basic = `Basic ${Buffer.from(`${env.PINTEREST_APP_ID}:${env.PINTEREST_APP_SECRET}`).toString("base64")}`;
      const t = await call(fetchFn, "https://api.pinterest.com/v5/oauth/token", {
        method: "POST",
        headers: { Authorization: basic, "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: redirect }).toString(),
      });
      const auth = { headers: { Authorization: `Bearer ${t.access_token}` } };
      const me = await call(fetchFn, "https://api.pinterest.com/v5/user_account", auth);
      const boards = await call(fetchFn, "https://api.pinterest.com/v5/boards?page_size=100", auth);
      const list = (boards.items ?? []).map((b: any) => ({ id: String(b.id), name: b.name }));
      return {
        externalId: String(me.username),
        name: me.business_name || me.username || "",
        handle: me.username ? `@${me.username}` : "",
        avatar: me.profile_image ?? null,
        accessToken: t.access_token,
        refreshToken: t.refresh_token ?? null,
        expiresAt: exp(t.expires_in, now),
        scopes: PROVIDERS.Pinterest.scopes.join(","),
        settings: { boards: list, board_id: list[0]?.id ?? null },
      };
    }
  }
}

/** New tokens, or null when this network's token doesn't need refreshing. Throws OAuthError(reconnect) when the grant is gone. */
export async function refreshTokens(
  p: Platform,
  t: { accessToken: string; refreshToken: string | null },
  env: OAuthEnv,
  fetchFn: typeof fetch = fetch,
  now = Date.now(),
): Promise<{ accessToken: string; refreshToken: string | null; expiresAt: string | null } | null> {
  switch (p) {
    case "Facebook":
      return null;
    case "Instagram": {
      const r = await call(fetchFn, `https://graph.instagram.com/refresh_access_token?${new URLSearchParams({ grant_type: "ig_refresh_token", access_token: t.accessToken })}`);
      return { accessToken: r.access_token, refreshToken: null, expiresAt: exp(r.expires_in, now) };
    }
    case "TikTok": {
      if (!t.refreshToken) throw new OAuthError("Vuelve a conectar TikTok.", true);
      const r = await call(fetchFn, "https://open.tiktokapis.com/v2/oauth/token/", form({ client_key: env.TIKTOK_CLIENT_KEY!, client_secret: env.TIKTOK_CLIENT_SECRET!, grant_type: "refresh_token", refresh_token: t.refreshToken }));
      return { accessToken: r.access_token, refreshToken: r.refresh_token ?? t.refreshToken, expiresAt: exp(r.expires_in, now) };
    }
    case "YouTube": {
      if (!t.refreshToken) throw new OAuthError("Vuelve a conectar YouTube.", true);
      const r = await call(fetchFn, "https://oauth2.googleapis.com/token", form({ client_id: env.GOOGLE_CLIENT_ID!, client_secret: env.GOOGLE_CLIENT_SECRET!, grant_type: "refresh_token", refresh_token: t.refreshToken }));
      return { accessToken: r.access_token, refreshToken: t.refreshToken, expiresAt: exp(r.expires_in, now) };
    }
    case "Pinterest": {
      if (!t.refreshToken) throw new OAuthError("Vuelve a conectar Pinterest.", true);
      const basic = `Basic ${Buffer.from(`${env.PINTEREST_APP_ID}:${env.PINTEREST_APP_SECRET}`).toString("base64")}`;
      const r = await call(fetchFn, "https://api.pinterest.com/v5/oauth/token", {
        method: "POST",
        headers: { Authorization: basic, "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: t.refreshToken }).toString(),
      });
      return { accessToken: r.access_token, refreshToken: r.refresh_token ?? t.refreshToken, expiresAt: exp(r.expires_in, now) };
    }
  }
}
