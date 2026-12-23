import type { Platform } from "@sh/core";

/** Metrics read from each network's official API. A value the network doesn't give stays null (never estimated). */
export interface PostMetrics {
  views: number | null;
  reach: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
}
export interface StatsCtx {
  accessToken: string;
  externalId: string;
  settings: Record<string, any>;
  fetchFn: typeof fetch;
}
export class StatsError extends Error {
  /** scope: the connection lacks the statistics permission (reconnect to grant it); auth: session expired */
  constructor(message: string, public kind: "scope" | "auth" | "transient" | "item" | "other") {
    super(message);
    this.name = "StatsError";
  }
}
export interface StatsAdapter {
  posts(c: StatsCtx, externalIds: string[]): Promise<Record<string, PostMetrics>>;
  account(c: StatsCtx): Promise<{ followers: number | null }>;
}

const V = () => process.env.META_GRAPH_VERSION || "v23.0";
const num = (x: unknown): number | null => {
  const n = typeof x === "string" ? Number(x) : x;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};
const empty = (): PostMetrics => ({ views: null, reach: null, likes: null, comments: null, shares: null, saves: null });
const scopeMsg = (p: string) => `Para ver estadísticas de ${p}, vuelve a conectar la cuenta en Redes y acepta el permiso de estadísticas.`;

async function get(c: StatsCtx, platform: string, url: string, init?: RequestInit): Promise<any> {
  let res: Response;
  try {
    res = await c.fetchFn(url, init);
  } catch {
    throw new StatsError(`${platform} no respondió.`, "transient");
  }
  let j: any = {};
  try {
    j = JSON.parse(await res.text());
  } catch {
    j = {};
  }
  const code = j.error?.code;
  const failed = !res.ok || (j.error && typeof j.error === "object" && code !== "ok" && (code !== undefined || j.error.message));
  if (!failed) return j;
  const msg = String(j.error?.message ?? "");
  if (res.status === 429 || res.status >= 500 || [1, 2, 4, 17, 32, 613].includes(code) || /rate_limit|internal_error/.test(String(code))) throw new StatsError(`${platform} pidió esperar.`, "transient");
  // classify by code first: Meta says "missing permissions" for deleted objects too (code 100)
  if (code === 100 || res.status === 404) throw new StatsError(`${platform}: publicación no disponible`, "item");
  if (code === 10 || (typeof code === "number" && code >= 200 && code <= 299) || code === "scope_not_authorized" || (code === undefined && /insufficient.*scope|insufficientPermissions/i.test(msg)) || (res.status === 403 && /insufficientPermissions|scope/i.test(msg)))
    throw new StatsError(scopeMsg(platform), "scope");
  if (res.status === 401 || code === 190 || code === 102 || code === "access_token_invalid" || code === "token_expired") throw new StatsError(`La sesión de ${platform} venció.`, "auth");
  throw new StatsError(`${platform}: ${msg.replaceAll(c.accessToken, "***").slice(0, 160) || "error"}`, res.status === 400 || res.status === 404 || code === 100 ? "item" : "other");
}

/** Per-item calls: one media that is gone or unsupported is skipped; permission/auth problems stop the run. */
async function eachItem(ids: string[], one: (id: string) => Promise<PostMetrics>) {
  const out: Record<string, PostMetrics> = {};
  for (const id of ids) {
    try {
      out[id] = await one(id);
    } catch (e) {
      if (e instanceof StatsError && e.kind === "item") continue;
      throw e;
    }
  }
  return out;
}
const insightValues = (j: any) => Object.fromEntries((j.data ?? []).map((m: any) => [m.name, num(m.values?.[0]?.value ?? m.total_value?.value)]));

const instagram: StatsAdapter = {
  posts: (c, ids) =>
    eachItem(ids, async (id) => {
      const base = `https://graph.instagram.com/${V()}`;
      const q = new URLSearchParams({ metric: "views,reach,likes,comments,saved,shares", access_token: c.accessToken });
      const v = insightValues(await get(c, "Instagram", `${base}/${id}/insights?${q}`));
      return { views: v.views ?? null, reach: v.reach ?? null, likes: v.likes ?? null, comments: v.comments ?? null, saves: v.saved ?? null, shares: v.shares ?? null };
    }),
  account: async (c) => {
    const j = await get(c, "Instagram", `https://graph.instagram.com/${V()}/me?${new URLSearchParams({ fields: "followers_count", access_token: c.accessToken })}`);
    return { followers: num(j.followers_count) };
  },
};

const facebook: StatsAdapter = {
  posts: (c, ids) =>
    eachItem(ids, async (id) => {
      const base = `https://graph.facebook.com/${V()}`;
      const m = empty();
      try {
        const v = insightValues(await get(c, "Facebook", `${base}/${id}/insights?${new URLSearchParams({ metric: "post_media_view,post_total_media_view_unique", access_token: c.accessToken })}`));
        m.views = v.post_media_view ?? null;
        m.reach = v.post_total_media_view_unique ?? null;
      } catch (e) {
        if (!(e instanceof StatsError && e.kind === "item")) throw e; // e.g. reels/stories have no post insights
      }
      const f = await get(c, "Facebook", `${base}/${id}?${new URLSearchParams({ fields: "reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0),shares", access_token: c.accessToken })}`);
      m.likes = num(f.reactions?.summary?.total_count);
      m.comments = num(f.comments?.summary?.total_count);
      m.shares = num(f.shares?.count) ?? (f.reactions ? 0 : null);
      return m;
    }),
  account: async (c) => {
    const j = await get(c, "Facebook", `https://graph.facebook.com/${V()}/${c.externalId}?${new URLSearchParams({ fields: "followers_count", access_token: c.accessToken })}`);
    return { followers: num(j.followers_count) };
  },
};

const tiktok: StatsAdapter = {
  posts: async (c, ids) => {
    const valid = ids.filter((id) => /^\d+$/.test(id)); // publish ids (v_pub_…) are not video ids
    const out: Record<string, PostMetrics> = {};
    for (let i = 0; i < valid.length; i += 20) {
      const j = await get(c, "TikTok", "https://open.tiktokapis.com/v2/video/query/?fields=id,view_count,like_count,comment_count,share_count", {
        method: "POST",
        headers: { authorization: `Bearer ${c.accessToken}`, "content-type": "application/json" },
        body: JSON.stringify({ filters: { video_ids: valid.slice(i, i + 20) } }),
      });
      for (const v of j.data?.videos ?? []) out[String(v.id)] = { views: num(v.view_count), reach: null, likes: num(v.like_count), comments: num(v.comment_count), shares: num(v.share_count), saves: null };
    }
    return out;
  },
  account: async (c) => {
    const j = await get(c, "TikTok", "https://open.tiktokapis.com/v2/user/info/?fields=follower_count", { headers: { authorization: `Bearer ${c.accessToken}` } });
    return { followers: num(j.data?.user?.follower_count) };
  },
};

const youtube: StatsAdapter = {
  posts: async (c, ids) => {
    const out: Record<string, PostMetrics> = {};
    for (let i = 0; i < ids.length; i += 50) {
      const j = await get(c, "YouTube", `https://www.googleapis.com/youtube/v3/videos?${new URLSearchParams({ part: "statistics", id: ids.slice(i, i + 50).join(",") })}`, { headers: { authorization: `Bearer ${c.accessToken}` } });
      for (const v of j.items ?? []) {
        const s = v.statistics ?? {};
        out[String(v.id)] = { views: num(s.viewCount), reach: null, likes: num(s.likeCount), comments: num(s.commentCount), shares: null, saves: null };
      }
    }
    return out;
  },
  account: async (c) => {
    const j = await get(c, "YouTube", "https://www.googleapis.com/youtube/v3/channels?part=statistics&mine=true", { headers: { authorization: `Bearer ${c.accessToken}` } });
    const s = j.items?.[0]?.statistics;
    return { followers: !s || s.hiddenSubscriberCount ? null : num(s.subscriberCount) };
  },
};

export const STATS: Record<Platform, StatsAdapter> = { Instagram: instagram, Facebook: facebook, TikTok: tiktok, YouTube: youtube };
