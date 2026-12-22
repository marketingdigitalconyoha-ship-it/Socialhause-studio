import { NextResponse, type NextRequest } from "next/server";
import { addCampaign } from "@/lib/calendar";
import { userCalDeps } from "@/lib/cal-deps";

export async function POST(req: NextRequest) {
  const ctx = await userCalDeps();
  if (!ctx) return NextResponse.json({ error: "Inicia sesión" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  try {
    const r = await addCampaign(ctx.deps, { campaignId: String(body.campaignId ?? ""), start: String(body.start ?? "") });
    return NextResponse.json(r.body, { status: r.status });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "No pudimos agregar la campaña." }, { status: 500 });
  }
}
