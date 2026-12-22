import { DEFAULT_MAX_PER_DAY, DEFAULT_SLOTS } from "@sh/core/web";
import { supabaseServer } from "./supabase/server";
import type { CalDeps } from "./calendar";

export const DEFAULT_SETTINGS = { timezone: "America/Santo_Domingo", slots: DEFAULT_SLOTS as Record<string, string[]>, max_per_day: DEFAULT_MAX_PER_DAY };

/** Calendar dependencies scoped to the signed-in user (RLS). */
export async function userCalDeps(): Promise<{ deps: CalDeps; sb: Awaited<ReturnType<typeof supabaseServer>> } | null> {
  const sb = await supabaseServer();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return null;
  const deps: CalDeps = {
    now: () => new Date(),
    loadSettings: async () => ((await sb.from("calendar_settings").select("timezone,slots,max_per_day").maybeSingle()).data as any) ?? DEFAULT_SETTINGS,
    loadUnscheduled: async () =>
      ((await sb.from("posts").select("id,platforms,format,status,type,campaign_id,campaign_day").is("scheduled_at", null).neq("status", "publicada").order("created_at").limit(300)).data as any) ?? [],
    loadScheduled: async (from, to) => ((await sb.from("posts").select("platforms,scheduled_at").gte("scheduled_at", from).lt("scheduled_at", to)).data as any) ?? [],
    saveSchedule: async (updates) => {
      for (const u of updates) {
        const { error } = await sb.from("posts").update({ scheduled_at: u.scheduled_at, status: u.status, updated_at: new Date().toISOString() }).eq("id", u.id);
        if (error) throw new Error(error.message);
      }
    },
    loadCampaign: async (id) => ((await sb.from("campaigns").select("id,status,plan").eq("id", id).maybeSingle()).data as any) ?? null,
    campaignAlreadyAdded: async (id) => ((await sb.from("posts").select("id", { count: "exact", head: true }).eq("campaign_id", id)).count ?? 0) > 0,
    insertPosts: async (rows) => {
      const { error, data } = await sb.from("posts").insert(rows).select("id");
      if (error) throw new Error(error.message);
      return data?.length ?? 0;
    },
  };
  return { deps, sb };
}
