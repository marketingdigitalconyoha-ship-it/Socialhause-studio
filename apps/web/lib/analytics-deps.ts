import { createClient } from "@supabase/supabase-js";
import { callClaudeJson, type AnalyticsInput } from "@sh/core/web";
import { pageAll, type InsightsDeps } from "./analytics";
import { supabaseServer } from "./supabase/server";

/** No session, no cookies: only the public Hotmart webhook RPC is callable this way. */
export const anonClient = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });

/** Server-only client used for one thing: counting link clicks (track_click is not callable with the public key). Null when not configured. */
export const clickCounter = () => {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return null;
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, { auth: { persistSession: false, autoRefreshToken: false } });
};

type Sb = Awaited<ReturnType<typeof supabaseServer>>;

/** Everything summarize() needs for the signed-in user, two periods back (current + previous). All reads go through RLS. */
export async function loadAnalyticsInput(sb: Sb, days: number, now: Date): Promise<AnalyticsInput> {
  const since = new Date(now.getTime() - 2 * days * 86400000).toISOString();
  const sinceDay = since.slice(0, 10);
  const [tz, outputs, pubs, accountStats, clicks, sales] = await Promise.all([
    sb.from("calendar_settings").select("timezone").maybeSingle(),
    pageAll((a, b) => sb.from("outputs").select("status,updated_at").gte("updated_at", since).order("updated_at").range(a, b)),
    pageAll((a, b) => sb.from("publications").select("id,platform,published_at,posts(title,format,type,caption,scheduled_at)").eq("status", "publicada").gte("published_at", since).order("published_at").range(a, b)),
    pageAll((a, b) => sb.from("account_stats").select("platform,day,followers").gte("day", sinceDay).order("day").range(a, b)),
    pageAll((a, b) => sb.from("link_clicks").select("day,clicks").gte("day", sinceDay).order("day").range(a, b)),
    pageAll((a, b) => sb.from("sales").select("status,amount,currency,occurred_at").gte("occurred_at", since).order("occurred_at").range(a, b)),
  ]);
  const publications = (pubs as any[]).map((p: any) => ({
    id: p.id,
    platform: p.platform,
    format: p.posts?.format ?? "post",
    type: p.posts?.type ?? null,
    title: p.posts?.title ?? "",
    hook: (p.posts?.caption ?? "").split("\n")[0].slice(0, 140) || null,
    published_at: p.published_at,
    scheduled_at: p.posts?.scheduled_at ?? null,
  }));
  const ids = publications.map((p) => p.id);
  const snapshots: any[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const chunk = ids.slice(i, i + 200);
    snapshots.push(...(await pageAll((a, b) => sb.from("post_metric_snapshots").select("publication_id,day,views,reach,likes,comments,shares,saves").in("publication_id", chunk).gte("day", sinceDay).order("publication_id").order("day").range(a, b))));
  }
  return {
    now,
    days,
    tz: (tz.data as any)?.timezone || "America/Santo_Domingo",
    outputs: outputs as any,
    publications,
    snapshots,
    accountStats: accountStats as any,
    clicks: clicks as any,
    sales: (sales as any[]).map((s: any) => ({ ...s, amount: s.amount == null ? null : Number(s.amount) })),
  };
}

export async function userInsightsDeps(): Promise<InsightsDeps | null> {
  const sb = await supabaseServer();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return null;
  const apiKey = process.env.ANTHROPIC_API_KEY;
  return {
    now: () => new Date(),
    loadInput: (days, now) => loadAnalyticsInput(sb, days, now),
    loadBrand: async () => {
      const { data } = await sb.from("brand_kits").select("tone,audience,handle").maybeSingle();
      return (data as any) ?? { tone: "", audience: "", handle: "" };
    },
    consumeCredit: async () => {
      const { error } = await sb.rpc("consume_ai_credit");
      if (error) throw new Error(error.message);
    },
    refundCredit: async () => {
      await sb.rpc("refund_ai_credit");
    },
    ai: (o) => {
      if (!apiKey) throw new Error("Falta ANTHROPIC_API_KEY en el servidor.");
      return callClaudeJson({ ...o, apiKey, model: process.env.ANTHROPIC_MODEL || "claude-sonnet-4-5", timeoutMs: 25000 });
    },
    save: async (row) => {
      const { data, error } = await sb.from("insights_reports").insert(row).select("id").single();
      if (error) throw new Error("No pudimos guardar el informe.");
      return data.id as string;
    },
  };
}
