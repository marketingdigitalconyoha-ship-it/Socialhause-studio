import { notFound } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import CampaignView from "@/components/CampaignView";

export const dynamic = "force-dynamic";

export default async function Campana({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await supabaseServer();
  const { data: c } = await sb.from("campaigns").select("id,name,goal,days,plan,status,error,product_id,created_at,products(name)").eq("id", id).maybeSingle();
  if (!c) notFound();
  return <CampaignView campaign={c as any} />;
}
