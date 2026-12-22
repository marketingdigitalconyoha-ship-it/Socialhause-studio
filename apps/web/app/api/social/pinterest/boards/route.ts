import { NextResponse } from "next/server";
import { myToken } from "@/lib/social";

export async function GET() {
  try {
    const t = await myToken("Pinterest");
    if (!t) return NextResponse.json({ error: "Conecta Pinterest en Redes." }, { status: 404 });
    const res = await fetch("https://api.pinterest.com/v5/boards?page_size=100", { headers: { Authorization: `Bearer ${t.accessToken}` } });
    const j: any = await res.json().catch(() => ({}));
    if (!res.ok) return NextResponse.json({ error: "Pinterest no respondió." }, { status: 502 });
    return NextResponse.json({ boards: (j.items ?? []).map((b: any) => ({ id: String(b.id), name: b.name })) });
  } catch {
    return NextResponse.json({ error: "Vuelve a conectar Pinterest." }, { status: 401 });
  }
}
