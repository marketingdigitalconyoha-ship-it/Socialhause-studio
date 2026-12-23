import { NextResponse, type NextRequest } from "next/server";
import { ideaToPost } from "@/lib/analytics";
import { supabaseServer } from "@/lib/supabase/server";

/** Saves an analytics recommendation as a draft (borrador) in the calendar. Nothing is scheduled or published. */
export async function POST(req: NextRequest) {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Inicia sesión" }, { status: 401 });
  const row = ideaToPost(await req.json().catch(() => null));
  if (!row) return NextResponse.json({ error: "Idea no válida." }, { status: 400 });
  const { data, error } = await sb.from("posts").insert(row).select("id").single();
  if (error) return NextResponse.json({ error: "No pudimos agregarla al calendario." }, { status: 500 });
  return NextResponse.json({ id: data.id });
}
