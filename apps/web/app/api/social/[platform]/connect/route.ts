import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { PROVIDERS, authorizeUrl, envFromProcess, signState } from "@sh/core/oauth";
import { supabaseServer } from "@/lib/supabase/server";
import { STATE_COOKIE, platformFromSlug, stateSecret } from "@/lib/social";

export async function GET(req: NextRequest, { params }: { params: Promise<{ platform: string }> }) {
  const platform = platformFromSlug((await params).platform);
  const back = (q: string) => NextResponse.redirect(new URL(`/redes?${q}`, req.url));
  if (!platform) return back("error=Red%20no%20v%C3%A1lida");
  const env = envFromProcess();
  if (!PROVIDERS[platform].configured(env) || !env.siteUrl || !process.env.TOKEN_ENC_KEY) return back(`error=${encodeURIComponent(`${platform} todavía no está configurada en el servidor.`)}`);
  const sb = await supabaseServer();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/entrar", req.url));
  const nonce = randomBytes(16).toString("hex");
  const res = NextResponse.redirect(authorizeUrl(platform, signState({ uid: user.id, platform, nonce }, stateSecret()), env));
  res.cookies.set(STATE_COOKIE, nonce, { httpOnly: true, secure: true, sameSite: "lax", path: "/api/social", maxAge: 600 });
  return res;
}
