import { PLATFORMS } from "@sh/core/web";
import { PROVIDERS, envFromProcess } from "@sh/core/oauth";
import { supabaseServer } from "@/lib/supabase/server";
import SocialAccounts from "@/components/SocialAccounts";

export const dynamic = "force-dynamic";

export default async function Redes({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const sb = await supabaseServer();
  const env = envFromProcess();
  const [{ data: accounts }, { data: pubs }] = await Promise.all([
    sb.from("social_accounts").select("id,platform,status,name,handle,avatar_url,settings,last_error,connected_at"),
    sb.from("publications").select("id,platform,status,permalink,error,attempts,published_at,created_at,posts(title)").order("created_at", { ascending: false }).limit(60),
  ]);
  const configured = Object.fromEntries(PLATFORMS.map((p) => [p, PROVIDERS[p].configured(env) && !!env.siteUrl && !!process.env.TOKEN_ENC_KEY]));
  return <SocialAccounts accounts={(accounts as any[]) ?? []} publications={(pubs as any[]) ?? []} configured={configured} ok={sp.ok ?? null} error={sp.error ?? null} />;
}
