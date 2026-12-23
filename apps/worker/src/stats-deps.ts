import type { SupabaseClient } from "@supabase/supabase-js";
import { decrypt, encrypt } from "@sh/core";
import { envFromProcess, refreshTokens, OAuthError } from "@sh/core/oauth";
import { STATS } from "./stats";
import type { StatsDeps } from "./stats-loop";

const must = <T>(r: { data: T | null; error: any }): T => {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
};

export function supabaseStatsDeps(sb: SupabaseClient): StatsDeps {
  return {
    now: () => new Date(),
    listAccounts: async () => must(await sb.from("social_accounts").select("id,user_id,platform,external_id,settings,status,expires_at").eq("status", "conectada")) as any,
    getToken: async (a) => {
      const t = must(await sb.from("social_tokens").select("access_token,refresh_token").eq("account_id", a.id).maybeSingle()) as any;
      if (!t) return null;
      let tok: { accessToken: string; refreshToken: string | null };
      try {
        tok = { accessToken: decrypt(t.access_token), refreshToken: t.refresh_token ? decrypt(t.refresh_token) : null };
      } catch {
        return null;
      }
      if (a.expires_at && new Date(a.expires_at).getTime() < Date.now() + 60 * 60_000) {
        try {
          const n = await refreshTokens(a.platform, tok, envFromProcess());
          if (n) {
            must(await sb.from("social_tokens").update({ access_token: encrypt(n.accessToken), ...(n.refreshToken ? { refresh_token: encrypt(n.refreshToken) } : {}), updated_at: new Date().toISOString() }).eq("account_id", a.id));
            must(await sb.from("social_accounts").update({ expires_at: n.expiresAt, updated_at: new Date().toISOString() }).eq("id", a.id));
            return { accessToken: n.accessToken, refreshToken: n.refreshToken ?? tok.refreshToken };
          }
        } catch (e) {
          if (e instanceof OAuthError && e.reconnect) {
            await sb.from("social_accounts").update({ status: "reconectar", last_error: "La sesión venció.", updated_at: new Date().toISOString() }).eq("id", a.id);
            return null;
          }
          return null; // try again next tick
        }
      }
      return tok;
    },
    listPublications: async (uid, platform, since) =>
      must(await sb.from("publications").select("id,external_id,platform").eq("user_id", uid).eq("platform", platform).eq("status", "publicada").gte("published_at", since.toISOString()).not("external_id", "is", null)) as any,
    saveSnapshots: async (rows) => void must(await sb.from("post_metric_snapshots").upsert(rows.map((r) => ({ ...r, fetched_at: new Date().toISOString() })), { onConflict: "publication_id,day" })),
    saveAccountStat: async (row) => void must(await sb.from("account_stats").upsert({ ...row, fetched_at: new Date().toISOString() }, { onConflict: "account_id,day" })),
    updateAccount: async (id, patch) => void must(await sb.from("social_accounts").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id)),
    adapters: STATS,
  };
}
