import { NextResponse } from "next/server";
import { anonClient } from "@/lib/analytics-deps";
import { withAttribution } from "@/lib/analytics";

export const dynamic = "force-dynamic";

/** Public short link: counts the click (no IP, cookie or visitor data stored) and sends the visitor to the creator's https link. */
export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!/^[A-Za-z0-9_-]{4,20}$/.test(code)) return new NextResponse("Enlace no encontrado", { status: 404 });
  const { data } = await anonClient().rpc("track_click", { p_code: code });
  const target = typeof data === "string" ? data : null;
  if (!target || !/^https:\/\//i.test(target)) return new NextResponse("Enlace no encontrado", { status: 404 });
  return NextResponse.redirect(withAttribution(target, code), { status: 302, headers: { "cache-control": "no-store", "referrer-policy": "strict-origin-when-cross-origin" } });
}
