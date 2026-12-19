"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/supabase/server";

export async function markDone(id: string) {
  const { sb, user } = await requireUser();
  if (!user) return;
  await sb.from("posts").update({ status: "done", published_at: new Date().toISOString() }).eq("id", id);
  revalidatePath("/");
}

export async function retry(id: string) {
  const { sb, user } = await requireUser();
  if (!user) return;
  await sb.from("posts").update({ status: "queued", error: null, container_id: null, attempts: 0 }).eq("id", id);
  revalidatePath("/");
}

export async function removePost(id: string) {
  const { sb, user } = await requireUser();
  if (!user) return;
  const { data: post } = await sb.from("posts").select("media_path,cover_path").eq("id", id).single();
  await sb.from("posts").delete().eq("id", id);
  // Borra el archivo solo si ningún otro post lo usa (un video puede ir a varias redes).
  for (const path of [post?.media_path, post?.cover_path].filter(Boolean) as string[]) {
    const a = await sb.from("posts").select("id", { count: "exact", head: true }).eq("media_path", path);
    const b = await sb.from("posts").select("id", { count: "exact", head: true }).eq("cover_path", path);
    if (!a.count && !b.count) await sb.storage.from("media").remove([path]);
  }
  revalidatePath("/");
}

export async function signOut() {
  const { sb } = await requireUser();
  await sb.auth.signOut();
  redirect("/login");
}

// Envía el enlace de entrada desde el servidor con un flujo que funciona en cualquier dispositivo.
export async function sendLoginLink(email: string): Promise<string | null> {
  const { createClient } = await import("@supabase/supabase-js");
  const sb = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)!,
    { auth: { flowType: "implicit", persistSession: false, autoRefreshToken: false } }
  );
  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
  const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: `${site}/auth/hash` } });
  return error ? error.message : null;
}
