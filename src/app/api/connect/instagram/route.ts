import { NextResponse } from "next/server";
import { requireUser } from "@/lib/supabase/server";
import { igAuthUrl } from "@/lib/meta";
import { newState, redirectUri, back } from "@/lib/oauth";

export async function GET() {
  const { user } = await requireUser();
  if (!user) return back({ error: "Inicia sesión primero" });
  const state = await newState("instagram");
  return NextResponse.redirect(igAuthUrl(redirectUri("instagram"), state));
}
