import { createClient } from "@supabase/supabase-js";
import { callClaudeJson, type AnalyticsInput } from "@sh/core/web";
import type { InsightsDeps } from "./analytics";
import { supabaseServer } from "./supabase/server";

/** No session, no cookies: only the two public RPCs (click tracking, Hotmart webhook) are callable this way. */
export const anonClient = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });

type Sb = Awaited<ReturnType<typeof supabaseServer>>;

/** Everything summarize() needs for the signed-in user, two periods back (current + previous). All reads go through RLS. */
export async function loadAnalyticsInput(sb: Sb, days: number, now: Date): Promise<AnalyticsInput> {
  const since = new Date(now.getTime() - 2 * days * 86400000).toISOString();
  const sinceDay = since.slice(0, 10);
  const [tz, outputs, pubs, accountStats, clicks, sales] = await Promise.all([
    sb.from("calendar_settings").select("timezone").maybeSingle(),
    sb.from("outputs").select("status,updated_at").gte("updated_at", since),
    sb.from("publications").select("id,platform,published_at,posts(title,format,type,caption,scheduled_at)").eq("status", "publicada").gte("published_at", since).limit(2000),
    sb.from("account_stats").select("platform,day,followers").gte("day", sinceDay).order("day"),
    sb.from("link_clicks").select("day,clicks").gte("day", sinceDay),
    sb.from("sales").select("status,amount,currency,occurred_at").gte("occurred_at", since).limit(5000),
  ]);
  const publications = (pubs.data ?? []).map((p: any) => ({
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
    const { data } = await sb.from("post_metric_snapshots").select("publication_id,day,views,reach,likes,comments,shares,saves").in("publication_id", ids.slice(i, i + 200)).order("day");
    snapshots.push(...(data ?? []));
  }
  return {
    now,
    days,
    tz: (tz.data as any)?.timezone || "America/Santo_Domingo",
    outputs: (outputs.data as any) ?? [],
    publications,
    snapshots,
    accountStats: (accountStats.data as any) ?? [],
    clicks: (clicks.data as any) ?? [],
    sales: ((sales.data as any) ?? []).map((s: any) => ({ ...s, amount: s.amount == null ? null : Number(s.amount) })),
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
    ai: (o) => {
      if (!apiKey) throw new Error("Falta ANTHROPIC_API_KEY en el servidor.");
      return callClaudeJson({ ...o, apiKey, model: process.env.ANTHROPIC_MODEL || "claude-sonnet-4-5", timeoutMs: 50000 });
    },
    save: async (row) => {
      const { data, error } = await sb.from("insights_reports").insert(row).select("id").single();
      if (error) throw new Error("No pudimos guardar el informe.");
      return data.id as string;
    },
  };
}
