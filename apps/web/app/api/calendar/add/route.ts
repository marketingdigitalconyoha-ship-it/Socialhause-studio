import { NextResponse, type NextRequest } from "next/server";
import { fromCarousel, fromOutput } from "@/lib/calendar";
import { userCalDeps } from "@/lib/cal-deps";

/** Adds an approved video or a carousel to the calendar as an unscheduled post. */
export async function POST(req: NextRequest) {
  const ctx = await userCalDeps();
  if (!ctx) return NextResponse.json({ error: "Inicia sesión" }, { status: 401 });
  const { sb } = ctx;
  const body = await req.json().catch(() => ({}));
  const id = String(body.id ?? "");
  let row: Record<string, unknown> | null = null;
  if (body.kind === "output") {
    const { data: o } = await sb.from("outputs").select("id,approach,plan,status").eq("id", id).maybeSingle();
    if (!o) return NextResponse.json({ error: "Video no encontrado." }, { status: 404 });
    if (o.status !== "aprobado") return NextResponse.json({ error: "Aprueba el video antes de agregarlo." }, { status: 409 });
    const dup = await sb.from("posts").select("id", { count: "exact", head: true }).eq("output_id", id);
    if ((dup.count ?? 0) > 0) return NextResponse.json({ error: "Este video ya está en tu calendario." }, { status: 409 });
    row = fromOutput(o as any);
  } else if (body.kind === "carousel") {
    const { data: c } = await sb.from("carousels").select("id,title,status,caption,hashtags").eq("id", id).maybeSingle();
    if (!c) return NextResponse.json({ error: "Carrusel no encontrado." }, { status: 404 });
    const dup = await sb.from("posts").select("id", { count: "exact", head: true }).eq("carousel_id", id);
    if ((dup.count ?? 0) > 0) return NextResponse.json({ error: "Este carrusel ya está en tu calendario." }, { status: 409 });
    row = fromCarousel(c as any);
  } else return NextResponse.json({ error: "Tipo no válido." }, { status: 400 });
  const { data, error } = await sb.from("posts").insert(row).select("id").single();
  if (error) return NextResponse.json({ error: "No pudimos agregarlo al calendario." }, { status: 500 });
  return NextResponse.json({ id: data.id });
}
