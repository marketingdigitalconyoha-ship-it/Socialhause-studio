import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { platformFromSlug } from "@/lib/social";

export async function POST(_req: NextRequest, { params }: { params: Promise<{ platform: string }> }) {
  const platform = platformFromSlug((await params).platform);
  if (!platform) return NextResponse.json({ error: "Red no válida" }, { status: 400 });
  const sb = await supabaseServer();
  const { error } = await sb.rpc("disconnect_social_account", { p_platform: platform });
  if (error) return NextResponse.json({ error: "No pudimos desconectar la cuenta." }, { status: 400 });
  return NextResponse.json({ ok: true });
}
