import { supabaseServer } from "@/lib/supabase/server";
import Calendar from "@/components/Calendar";
import { DEFAULT_SETTINGS } from "@/lib/cal-deps";

export const dynamic = "force-dynamic";

export default async function CalendarioPage() {
  const sb = await supabaseServer();
  const { data } = await sb.from("calendar_settings").select("timezone,slots,max_per_day").maybeSingle();
  return <Calendar initialSettings={(data as any) ?? DEFAULT_SETTINGS} />;
}
