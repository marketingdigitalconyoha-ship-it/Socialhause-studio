import { NextResponse, type NextRequest } from "next/server";
import { organize } from "@/lib/calendar";
import { userCalDeps } from "@/lib/cal-deps";

export async function POST(req: NextRequest) {
  const ctx = await userCalDeps();
  if (!ctx) return NextResponse.json({ error: "Inicia sesión" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  try {
    const r = await organize(ctx.deps, { from: String(body.from ?? ""), to: String(body.to ?? "") });
    return NextResponse.json(r.body, { status: r.status });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "No pudimos organizar el calendario." }, { status: 500 });
  }
}
