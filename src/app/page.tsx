import { redirect } from "next/navigation";
import { requireUser } from "@/lib/supabase/server";
import Queue, { type QueuePost } from "./queue";

export const dynamic = "force-dynamic";

export default async function Home() {
  const { sb, user } = await requireUser();
  if (!user) redirect("/login");

  const since = new Date(Date.now() - 3 * 86400000).toISOString();
  const { data: posts, error } = await sb
    .from("posts")
    .select("*")
    .gte("scheduled_at", since)
    .order("scheduled_at", { ascending: true })
    .limit(500);

  // Enlaces temporales para ver portadas y descargar lo que toca subir a mano.
  const paths = [
    ...new Set(
      (posts ?? []).flatMap((p) => [
        p.cover_path ?? (p.media_type === "image" ? p.media_path : null),
        p.status === "manual" || p.status === "failed" ? p.media_path : null,
      ]).filter(Boolean) as string[]
    ),
  ];
  const urls: Record<string, string> = {};
  if (paths.length) {
    const { data } = await sb.storage.from("media").createSignedUrls(paths, 3600);
    data?.forEach((d) => d.path && d.signedUrl && (urls[d.path] = d.signedUrl));
  }

  const list: QueuePost[] = (posts ?? []).map((p) => ({
    id: p.id,
    title: p.title,
    platform: p.platform,
    scheduledAt: p.scheduled_at,
    pillar: p.pillar,
    caption: p.caption ?? "",
    status: p.status,
    error: p.error,
    cover: urls[p.cover_path ?? (p.media_type === "image" ? p.media_path : "")] ?? null,
    download: urls[p.media_path] ?? null,
  }));

  return (
    <main className="wrap">
      {error && <p className="err">No se pudo cargar la cola: {error.message}</p>}
      <Queue posts={list} />
    </main>
  );
}
