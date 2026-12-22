import { NextResponse } from "next/server";
import { myToken } from "@/lib/social";

/** Latest TikTok creator info (privacy options and limits), as TikTok requires before each post is set up. */
export async function GET() {
  try {
    const t = await myToken("TikTok");
    if (!t) return NextResponse.json({ error: "Conecta TikTok en Redes." }, { status: 404 });
    const res = await fetch("https://open.tiktokapis.com/v2/post/publish/creator_info/query/", {
      method: "POST",
      headers: { Authorization: `Bearer ${t.accessToken}`, "content-type": "application/json; charset=UTF-8" },
    });
    const j: any = await res.json().catch(() => ({}));
    if (!res.ok || (j.error?.code && j.error.code !== "ok")) return NextResponse.json({ error: "TikTok no respondió. Vuelve a conectar la cuenta si el problema sigue." }, { status: 502 });
    const d = j.data ?? {};
    return NextResponse.json({
      nickname: d.creator_nickname ?? "",
      privacy_level_options: d.privacy_level_options ?? ["SELF_ONLY"],
      comment_disabled: !!d.comment_disabled,
      duet_disabled: !!d.duet_disabled,
      stitch_disabled: !!d.stitch_disabled,
      max_video_post_duration_sec: d.max_video_post_duration_sec ?? 60,
    });
  } catch {
    return NextResponse.json({ error: "Vuelve a conectar TikTok." }, { status: 401 });
  }
}
