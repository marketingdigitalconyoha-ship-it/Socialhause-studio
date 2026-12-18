import { NextResponse } from "next/server";
import { requireUser } from "@/lib/supabase/server";
import { fbAuthUrl } from "@/lib/meta";
import { newState, redirectUri, back } from "@/lib/oauth";

export async function GET() {
  const { user } = await requireUser();
  if (!user) return back({ error: "Inicia sesión primero" });
  const state = await newState("facebook");
  return NextResponse.redirect(fbAuthUrl(redirectUri("facebook"), state));
}
