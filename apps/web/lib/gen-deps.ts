import { callClaudeJson } from "@sh/core/web";
import type { GenDeps } from "./generate";
import { supabaseServer } from "./supabase/server";

/** Generation dependencies scoped to the signed-in user (every read goes through RLS). */
export async function userGenDeps(): Promise<GenDeps | null> {
  const sb = await supabaseServer();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return null;
  const apiKey = process.env.ANTHROPIC_API_KEY;
  return {
    consumeCredit: async () => {
      const { error } = await sb.rpc("consume_ai_credit");
      if (error) throw new Error(error.message);
    },
    loadProject: async (id) => {
      const { data: p } = await sb.from("projects").select("id,name").eq("id", id).maybeSingle();
      if (!p) return null;
      const { data: src } = await sb.from("source_videos").select("transcript").eq("project_id", id).order("idx");
      return { id: p.id, name: p.name, transcripts: (src ?? []).map((s: any) => s.transcript ?? []) };
    },
    loadProduct: async (id) => {
      const { data } = await sb.from("products").select("*").eq("id", id).maybeSingle();
      return (data as any) ?? null;
    },
    loadBrand: async () => {
      const { data } = await sb.from("brand_kits").select("tone,audience,handle,primary_color,font").maybeSingle();
      return (data as any) ?? { tone: "", audience: "", handle: "", primary_color: "#e6007e", font: "Montserrat" };
    },
    ai: (o) => {
      if (!apiKey) throw new Error("Falta ANTHROPIC_API_KEY en el servidor.");
      return callClaudeJson({ ...o, apiKey, model: process.env.ANTHROPIC_MODEL || "claude-sonnet-4-5", timeoutMs: 50000 });
    },
    requestCampaign: async (productId, goal, days) => {
      const { data, error } = await sb.rpc("request_campaign", { product: productId, goal, days });
      if (error) throw new Error(error.message);
      return data as string;
    },
    save: async (kind, row) => {
      const table = kind === "carousel" ? "carousels" : "campaigns";
      const { data, error } = await sb.from(table).insert(row).select("id").single();
      if (error) throw new Error("No pudimos guardar el resultado.");
      return data.id as string;
    },
  };
}
