import { NextResponse } from "next/server";
import { anonClient, clickCounter } from "@/lib/analytics-deps";
import { isPreviewBot, withAttribution } from "@/lib/analytics";

export const dynamic = "force-dynamic";

const notFound = () => new NextResponse("Enlace no encontrado", { status: 404 });

/**
 * Public short link. Counts one click per real visit (previews, bots and HEAD requests aren't counted;
 * no IP, cookie or visitor data is stored) and sends the visitor to the creator's https link.
 */
async function resolve(req: Request, code: string, count: boolean) {
  if (!/^[A-Za-z0-9_-]{4,20}$/.test(code)) return notFound();
  const counter = clickCounter();
  let target: string | null = null;
  if (counter && count && !isPreviewBot(req.headers.get("user-agent"))) {
    const { data } = await counter.rpc("track_click", { p_code: code });
    target = typeof data === "string" ? data : null;
  } else {
    const { data } = await anonClient().rpc("link_target", { p_code: code });
    target = typeof data === "string" ? data : null;
    if (!counter && count) console.warn("SUPABASE_SERVICE_ROLE_KEY no está configurada: los clics no se cuentan.");
  }
  if (!target || !/^https:\/\//i.test(target)) return notFound();
  return NextResponse.redirect(withAttribution(target, code), { status: 302, headers: { "cache-control": "no-store", "referrer-policy": "strict-origin-when-cross-origin" } });
}

export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  return resolve(req, (await params).code, true);
}
export async function HEAD(req: Request, { params }: { params: Promise<{ code: string }> }) {
  return resolve(req, (await params).code, false);
}
