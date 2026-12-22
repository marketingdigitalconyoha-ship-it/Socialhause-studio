import { NextResponse, type NextRequest } from "next/server";
import { OAuthError, envFromProcess, exchangeCode, verifyState } from "@sh/core/oauth";
import { encrypt } from "@sh/core/secure";
import { supabaseServer } from "@/lib/supabase/server";
import { STATE_COOKIE, platformFromSlug, stateSecret } from "@/lib/social";

export async function GET(req: NextRequest, { params }: { params: Promise<{ platform: string }> }) {
  const platform = platformFromSlug((await params).platform);
  const done = (q: string) => {
    const r = NextResponse.redirect(new URL(`/redes?${q}`, req.url));
    r.cookies.delete({ name: STATE_COOKIE, path: "/api/social" }); // single use
    return r;
  };
  if (!platform) return done("error=Red%20no%20v%C3%A1lida");
  const sp = req.nextUrl.searchParams;
  if (sp.get("error") || sp.get("error_code")) return done(`error=${encodeURIComponent("Cancelaste la conexión o no aceptaste los permisos.")}`);
  const sb = await supabaseServer();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/entrar", req.url));
  const problem = verifyState(sp.get("state") ?? "", stateSecret(), { uid: user.id, platform, nonce: req.cookies.get(STATE_COOKIE)?.value ?? "" });
  if (problem) return done(`error=${encodeURIComponent(problem)}`);
  const code = sp.get("code");
  if (!code) return done(`error=${encodeURIComponent("Falta el código de autorización.")}`);
  try {
    const c = await exchangeCode(platform, code, envFromProcess());
    const { error } = await sb.rpc("save_social_account", {
      p_platform: platform, p_external_id: c.externalId, p_name: c.name, p_handle: c.handle, p_avatar: c.avatar,
      p_access: encrypt(c.accessToken), p_refresh: c.refreshToken ? encrypt(c.refreshToken) : null, p_expires: c.expiresAt, p_scopes: c.scopes, p_settings: c.settings,
    });
    if (error) throw new Error("save");
    return done(`ok=${platform}`);
  } catch (e) {
    return done(`error=${encodeURIComponent(e instanceof OAuthError ? e.message : `No pudimos conectar ${platform}. Intenta de nuevo.`)}`);
  }
}
