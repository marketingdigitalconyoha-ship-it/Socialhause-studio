import "server-only";

// Versión de la Graph API. Si Meta la retira, cámbiala aquí.
export const GRAPH_VERSION = "v23.0";
const IG = `https://graph.instagram.com/${GRAPH_VERSION}`;
const FB = `https://graph.facebook.com/${GRAPH_VERSION}`;
const FB_VIDEO = `https://graph-video.facebook.com/${GRAPH_VERSION}`;

async function call(url: string, init?: RequestInit) {
  const res = await fetch(url, init);
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) {
    const msg = json.error?.error_user_msg || json.error?.message || json.error_message || res.statusText;
    throw new Error(String(msg));
  }
  return json;
}

const form = (data: Record<string, string>) => ({
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams(data),
});

/* ---------- Instagram (Instagram API con inicio de sesión de Instagram) ---------- */

export const IG_SCOPES = "instagram_business_basic,instagram_business_content_publish";

export function igAuthUrl(redirectUri: string, state: string) {
  const p = new URLSearchParams({
    client_id: process.env.INSTAGRAM_APP_ID!,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: IG_SCOPES,
    state,
  });
  return `https://www.instagram.com/oauth/authorize?${p}`;
}

export async function igExchangeCode(code: string, redirectUri: string) {
  const short = await call(
    "https://api.instagram.com/oauth/access_token",
    form({
      client_id: process.env.INSTAGRAM_APP_ID!,
      client_secret: process.env.INSTAGRAM_APP_SECRET!,
      grant_type: "authorization_code",
      redirect_uri: redirectUri,
      code,
    })
  );
  const long = await call(
    `https://graph.instagram.com/access_token?${new URLSearchParams({
      grant_type: "ig_exchange_token",
      client_secret: process.env.INSTAGRAM_APP_SECRET!,
      access_token: short.access_token,
    })}`
  );
  const me = await call(
    `${IG}/me?${new URLSearchParams({ fields: "user_id,username", access_token: long.access_token })}`
  );
  return {
    accountId: String(me.user_id ?? short.user_id),
    accountName: me.username as string,
    token: long.access_token as string,
    expiresAt: new Date(Date.now() + (long.expires_in ?? 5184000) * 1000).toISOString(),
  };
}

export async function igRefresh(token: string) {
  const r = await call(
    `https://graph.instagram.com/refresh_access_token?${new URLSearchParams({
      grant_type: "ig_refresh_token",
      access_token: token,
    })}`
  );
  return {
    token: r.access_token as string,
    expiresAt: new Date(Date.now() + (r.expires_in ?? 5184000) * 1000).toISOString(),
  };
}

/** Paso 1: crea el contenedor. Instagram descarga el archivo desde mediaUrl. */
export async function igCreateContainer(
  igUserId: string,
  token: string,
  opts: { kind: "reel" | "image"; mediaUrl: string; caption: string; coverUrl?: string }
) {
  const data: Record<string, string> = { caption: opts.caption, access_token: token };
  if (opts.kind === "reel") {
    data.media_type = "REELS";
    data.video_url = opts.mediaUrl;
    data.share_to_feed = "true";
    if (opts.coverUrl) data.cover_url = opts.coverUrl;
  } else {
    data.image_url = opts.mediaUrl;
  }
  const r = await call(`${IG}/${igUserId}/media`, form(data));
  return r.id as string;
}

/** Paso 2: revisa si Instagram terminó de procesar el video. */
export async function igContainerStatus(containerId: string, token: string) {
  const r = await call(
    `${IG}/${containerId}?${new URLSearchParams({ fields: "status_code,status", access_token: token })}`
  );
  return { code: r.status_code as string, detail: r.status as string | undefined };
}

/** Paso 3: publica. */
export async function igPublish(igUserId: string, token: string, containerId: string) {
  const r = await call(
    `${IG}/${igUserId}/media_publish`,
    form({ creation_id: containerId, access_token: token })
  );
  return r.id as string;
}

/* ---------- Facebook (página) ---------- */

export const FB_SCOPES = "pages_show_list,pages_read_engagement,pages_manage_posts";

export function fbAuthUrl(redirectUri: string, state: string) {
  const p = new URLSearchParams({
    client_id: process.env.FACEBOOK_APP_ID!,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: FB_SCOPES,
    state,
  });
  return `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth?${p}`;
}

export async function fbExchangeCode(code: string, redirectUri: string) {
  const short = await call(
    `${FB}/oauth/access_token?${new URLSearchParams({
      client_id: process.env.FACEBOOK_APP_ID!,
      client_secret: process.env.FACEBOOK_APP_SECRET!,
      redirect_uri: redirectUri,
      code,
    })}`
  );
  const long = await call(
    `${FB}/oauth/access_token?${new URLSearchParams({
      grant_type: "fb_exchange_token",
      client_id: process.env.FACEBOOK_APP_ID!,
      client_secret: process.env.FACEBOOK_APP_SECRET!,
      fb_exchange_token: short.access_token,
    })}`
  );
  // Con un token de usuario de larga duración, el token de página no caduca.
  const pages = await call(
    `${FB}/me/accounts?${new URLSearchParams({ fields: "id,name,access_token", access_token: long.access_token })}`
  );
  const page = pages.data?.[0];
  if (!page) throw new Error("No encontramos ninguna página de Facebook en esta cuenta.");
  return { accountId: page.id as string, accountName: page.name as string, token: page.access_token as string };
}

export async function fbPublish(
  pageId: string,
  token: string,
  opts: { kind: "video" | "image"; mediaUrl: string; caption: string; title: string }
) {
  if (opts.kind === "video") {
    const r = await call(
      `${FB_VIDEO}/${pageId}/videos`,
      form({ file_url: opts.mediaUrl, description: opts.caption, title: opts.title, access_token: token })
    );
    return r.id as string;
  }
  const r = await call(
    `${FB}/${pageId}/photos`,
    form({ url: opts.mediaUrl, caption: opts.caption, access_token: token })
  );
  return (r.post_id ?? r.id) as string;
}
