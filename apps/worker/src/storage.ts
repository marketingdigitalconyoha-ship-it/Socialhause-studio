import { createReadStream, createWriteStream, statSync } from "node:fs";
import { Readable } from "node:stream";
import { pipeline as pump } from "node:stream/promises";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Db, Storage, OutputRow } from "./pipeline";
import type { CampaignDeps } from "./campaign-job";
import { callClaudeJson } from "@sh/core";

export function serviceClient(): SupabaseClient {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Faltan SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY");
  return createClient(url, key, { auth: { persistSession: false } });
}

const must = <T>(r: { data: T | null; error: any }): T => {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
};

export function supabaseDb(sb: SupabaseClient): Db {
  return {
    getProject: async (id) => must(await sb.from("projects").select("id,user_id,music_track_id").eq("id", id).single()),
    getSources: async (pid) => must(await sb.from("source_videos").select("id,idx,path,duration,transcript").eq("project_id", pid)) as any,
    getBrand: async (uid) => {
      const r = await sb.from("brand_kits").select("*").eq("user_id", uid).maybeSingle();
      return (r.data as any) ?? { primary_color: "#e6007e", text_color: "#ffffff", font: "Montserrat", logo_path: null, handle: "", tone: "", audience: "" };
    },
    getMusic: async (id, uid) => (await sb.from("music_tracks").select("path").eq("id", id).eq("user_id", uid).maybeSingle()).data,
    saveTranscript: async (id, words) => void must(await sb.from("source_videos").update({ transcript: words }).eq("id", id)),
    createOutput: async (row) => must<{ id: string }>(await sb.from("outputs").upsert(row, { onConflict: "project_id,approach" }).select("id").single()).id,
    getOutput: async (id) => must(await sb.from("outputs").select("*").eq("id", id).single()) as OutputRow,
    updateOutput: async (id, patch) => void must(await sb.from("outputs").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id)),
    updateJob: async (id, patch) => void must(await sb.from("jobs").update(patch).eq("id", id)),
    updateProject: async (id, patch) => void must(await sb.from("projects").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id)),
    addUsage: async (uid, minutes, bytes) => void must(await sb.rpc("add_usage", { uid, minutes, bytes })),
  };
}

export function supabaseStorage(sb: SupabaseClient): Storage {
  return {
    async download(bucket, path, dest) {
      const { data, error } = await sb.storage.from(bucket).createSignedUrl(path, 3600);
      if (error || !data) throw new Error(`No se pudo leer ${bucket}/${path}: ${error?.message}`);
      const res = await fetch(data.signedUrl);
      if (!res.ok || !res.body) throw new Error(`Descarga falló (${res.status})`);
      await pump(Readable.fromWeb(res.body as any), createWriteStream(dest));
    },
    async upload(bucket, path, file, contentType) {
      const size = statSync(file).size;
      const { error } = await sb.storage.from(bucket).upload(path, createReadStream(file) as any, { contentType, upsert: true, duplex: "half" } as any);
      if (error) throw new Error(`No se pudo guardar ${bucket}/${path}: ${error.message}`);
      return size;
    },
  };
}

export function supabaseCampaignDeps(sb: SupabaseClient): CampaignDeps {
  return {
    getCampaign: async (id) => (await sb.from("campaigns").select("id,user_id,product_id,goal,days").eq("id", id).maybeSingle()).data as any,
    getProduct: async (id, uid) => (await sb.from("products").select("*").eq("id", id).eq("user_id", uid).maybeSingle()).data as any,
    getBrand: async (uid) => ((await sb.from("brand_kits").select("tone,audience,handle").eq("user_id", uid).maybeSingle()).data as any) ?? { tone: "", audience: "", handle: "" },
    updateCampaign: async (id, patch) => void must(await sb.from("campaigns").update(patch).eq("id", id)),
    updateJob: async (id, patch) => void must(await sb.from("jobs").update(patch).eq("id", id)),
    ai: (o) => {
      const apiKey = process.env.ANTHROPIC_API_KEY;
      if (!apiKey) throw new Error("Falta ANTHROPIC_API_KEY");
      return callClaudeJson({ ...o, apiKey, model: process.env.ANTHROPIC_MODEL || "claude-sonnet-4-5", timeoutMs: 280000 });
    },
  };
}
