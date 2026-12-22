import { NextResponse, type NextRequest } from "next/server";
import { generateCarousel } from "@/lib/generate";
import { userGenDeps } from "@/lib/gen-deps";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const deps = await userGenDeps();
  if (!deps) return NextResponse.json({ error: "Inicia sesión" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  try {
    const r = await generateCarousel(deps, body);
    return NextResponse.json(r.body, { status: r.status });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Algo falló." }, { status: 500 });
  }
}
