import { createHmac } from "node:crypto";
import { PLATFORMS, type Platform } from "@sh/core/web";
import { envFromProcess, refreshTokens } from "@sh/core/oauth";
import { decrypt, encrypt } from "@sh/core/secure";
import { supabaseServer } from "./supabase/server";

export const STATE_COOKIE = "sh_oauth";
export const platformFromSlug = (slug: string): Platform | null => PLATFORMS.find((p) => p.toLowerCase() === String(slug).toLowerCase()) ?? null;
export const stateSecret = () => createHmac("sha256", Buffer.from(process.env.TOKEN_ENC_KEY ?? "", "base64")).update("oauth-state").digest("hex");

/** The signed-in user's decrypted token for a network, refreshed (and saved back) when it is about to expire. */
export async function myToken(platform: Platform): Promise<{ accessToken: string; externalId: string; settings: any } | null> {
  const sb = await supabaseServer();
  const { data } = await sb.rpc("my_social_token", { p_platform: platform });
  const row = (data as any[])?.[0];
  if (!row) return null;
  let accessToken = decrypt(row.access_token);
  const refresh = row.refresh_token ? decrypt(row.refresh_token) : null;
  if (row.expires_at && new Date(row.expires_at).getTime() < Date.now() + 5 * 60_000) {
    const n = await refreshTokens(platform, { accessToken, refreshToken: refresh }, envFromProcess());
    if (n) {
      accessToken = n.accessToken;
      await sb.rpc("save_social_account", {
        p_platform: platform, p_external_id: row.external_id, p_name: row.name, p_handle: row.handle, p_avatar: row.avatar_url,
        p_access: encrypt(n.accessToken), p_refresh: n.refreshToken ? encrypt(n.refreshToken) : null, p_expires: n.expiresAt, p_scopes: row.scopes, p_settings: {},
      });
    }
  }
  return { accessToken, externalId: row.external_id, settings: row.settings };
}
