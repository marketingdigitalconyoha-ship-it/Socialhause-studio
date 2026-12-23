import type { Platform } from "@sh/core";
import { StatsError, type StatsAdapter, type PostMetrics } from "./stats";

export interface StatsAccount {
  id: string;
  user_id: string;
  platform: Platform;
  external_id: string;
  settings: Record<string, any>;
  status: string;
  expires_at: string | null;
}
export interface StatsDeps {
  now(): Date;
  /** connected accounts only */
  listAccounts(): Promise<StatsAccount[]>;
  /** fresh (refreshed if needed) token, or null when the session can't be read */
  getToken(a: StatsAccount): Promise<{ accessToken: string; refreshToken: string | null } | null>;
  /** published publications of this user on this platform, last 90 days */
  listPublications(userId: string, platform: Platform, since: Date): Promise<{ id: string; external_id: string; platform: string }[]>;
  saveSnapshots(rows: ({ publication_id: string; user_id: string; platform: string; day: string } & PostMetrics)[]): Promise<void>;
  saveAccountStat(row: { account_id: string; user_id: string; platform: string; day: string; followers: number | null }): Promise<void>;
  /** merges stats_error/stats_at into settings in the database (never overwrites other keys) */
  markStats(id: string, error: string | null, at: string): Promise<void>;
  adapters: Record<Platform, StatsAdapter>;
  fetchFn?: typeof fetch;
}

/** One pass over every connected account: per-post metrics + follower count, stored as today's snapshot. */
export async function statsTick(d: StatsDeps) {
  const now = d.now();
  const day = now.toISOString().slice(0, 10);
  const since = new Date(now.getTime() - 90 * 86400000);
  let accounts: StatsAccount[] = [];
  try {
    accounts = await d.listAccounts();
  } catch (e) {
    console.error("stats: listAccounts", (e as Error).message);
    return;
  }
  for (const a of accounts) {
    try {
      const tok = await d.getToken(a);
      if (!tok) continue;
      const c = { accessToken: tok.accessToken, externalId: a.external_id, settings: a.settings, fetchFn: d.fetchFn ?? fetch };
      const ad = d.adapters[a.platform];
      let statsError: string | null = null;
      try {
        const pubs = (await d.listPublications(a.user_id, a.platform, since)).filter((p) => p.external_id);
        if (pubs.length) {
          const m = await ad.posts(c, pubs.map((p) => p.external_id));
          const rows = pubs.filter((p) => m[p.external_id]).map((p) => ({ publication_id: p.id, user_id: a.user_id, platform: a.platform, day, ...m[p.external_id] }));
          if (rows.length) await d.saveSnapshots(rows);
        }
        const acc = await ad.account(c);
        await d.saveAccountStat({ account_id: a.id, user_id: a.user_id, platform: a.platform, day, followers: acc.followers });
      } catch (e) {
        if (e instanceof StatsError && (e.kind === "scope" || e.kind === "auth")) statsError = e.message;
        else throw e;
      }
      // never flips the account to "reconectar": publishing may still work without the stats permission
      await d.markStats(a.id, statsError, now.toISOString());
    } catch (e) {
      console.error(`stats: ${a.platform} ${a.id}`, (e as Error).message);
    }
  }
}
