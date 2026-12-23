import { NextResponse } from "next/server";
import { rangeDays, runInsights } from "@/lib/analytics";
import { userInsightsDeps } from "@/lib/analytics-deps";

export const maxDuration = 60;

export async function POST(req: Request) {
  const d = await userInsightsDeps();
  if (!d) return NextResponse.json({ error: "Inicia sesión" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const r = await runInsights(d, rangeDays(String(body?.days ?? "")));
  return NextResponse.json(r.body, { status: r.status });
}
