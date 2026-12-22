import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { handleOutput, type OutputStore } from "@/lib/outputs";
import { approachById } from "@sh/core/web";

async function store(): Promise<{ store: OutputStore; authed: boolean }> {
  const sb = await supabaseServer();
  const {
    data: { user },
  } = await sb.auth.getUser();
  const s: OutputStore = {
    getOutput: async (id) => {
      if (!user) return null;
      const { data } = await sb.from("outputs").select("id,user_id,status,plan,words,file_path,approach,version").eq("id", id).maybeSingle();
      return data as any;
    },
    update: async (id, patch) => {
      const { error } = await sb.from("outputs").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id);
      if (error) throw new Error("No pudimos guardar el cambio.");
    },
    requestRender: async (id) => {
      const { error } = await sb.rpc("request_render", { o: id });
      if (error) throw new Error(error.message);
    },
    setStatus: async (id, status) => {
      const { error } = await sb.rpc("set_output_status", { o: id, s: status });
      if (error) throw new Error(error.message);
    },
    signedUrl: async (path, download) => {
      const { data, error } = await sb.storage.from("outputs").createSignedUrl(path, 3600, download ? { download } : undefined);
      if (error || !data) throw new Error("No pudimos preparar el video.");
      return data.signedUrl;
    },
  };
  return { store: s, authed: !!user };
}

async function respond(req: NextRequest, id: string, method: string) {
  const { store: s, authed } = await store();
  if (!authed) return NextResponse.json({ error: "Inicia sesión" }, { status: 401 });
  let body: any = {};
  if (method === "GET") {
    if (req.nextUrl.searchParams.get("download")) {
      const o: any = await s.getOutput(id);
      const name = o ? `socialhaus-${o.approach}-${(approachById(o.approach)?.label ?? "video").toLowerCase().replace(/[^a-z0-9]+/g, "-")}-v${o.version}.mp4` : "video.mp4";
      body = { download: name };
    }
  } else body = await req.json().catch(() => ({}));
  try {
    const r = await handleOutput(s, id, method, body);
    return NextResponse.json(r.body, { status: r.status });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Algo falló." }, { status: 500 });
  }
}

type Ctx = { params: Promise<{ id: string }> };
export const GET = async (req: NextRequest, { params }: Ctx) => respond(req, (await params).id, "GET");
export const PATCH = async (req: NextRequest, { params }: Ctx) => respond(req, (await params).id, "PATCH");
export const POST = async (req: NextRequest, { params }: Ctx) => respond(req, (await params).id, "POST");
