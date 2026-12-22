import { AiError, campaignPrompt, validateCampaign, type Check, type Goal, type ProductFacts } from "@sh/core";

export interface CampaignJob {
  id: string;
  user_id: string;
  payload: { campaign_id?: string };
}
export interface CampaignDeps {
  getCampaign(id: string): Promise<{ id: string; user_id: string; product_id: string; goal: Goal; days: number } | null>;
  getProduct(id: string, userId: string): Promise<(ProductFacts & { id: string }) | null>;
  getBrand(userId: string): Promise<{ tone: string; audience: string; handle: string }>;
  updateCampaign(id: string, patch: Record<string, unknown>): Promise<void>;
  updateJob(id: string, patch: Record<string, unknown>): Promise<void>;
  ai<T>(o: { system: string; user: string; validate: Check<T>; maxTokens?: number }): Promise<T>;
}

/** Writes a sales campaign in the background (long answers don't fit a web request). */
export async function generateCampaignJob(job: CampaignJob, d: CampaignDeps): Promise<void> {
  const done = (patch: Record<string, unknown>) => d.updateJob(job.id, { ...patch, finished_at: new Date().toISOString() });
  const c = job.payload?.campaign_id ? await d.getCampaign(job.payload.campaign_id) : null;
  if (!c || c.user_id !== job.user_id) {
    await done({ status: "error", step: "Error", error: "Campaña no encontrada." });
    return;
  }
  try {
    const product = await d.getProduct(c.product_id, job.user_id);
    if (!product) throw new AiError("El producto de esta campaña ya no existe.");
    await d.updateJob(job.id, { progress: 20, step: "Escribiendo la campaña" });
    const brand = await d.getBrand(job.user_id);
    const prompt = campaignPrompt({ product, goal: c.goal, days: c.days, brand });
    const plan = await d.ai({ ...prompt, validate: (x) => validateCampaign(x, c.days), maxTokens: c.days === 30 ? 14000 : 9000 });
    await d.updateCampaign(c.id, { plan, status: "listo", error: null });
    await done({ status: "done", progress: 100, step: "Listo" });
  } catch (e) {
    console.error(`[job ${job.id}] campaign`, e);
    const msg = e instanceof AiError ? e.message : "No pudimos crear la campaña. Intenta de nuevo.";
    await d.updateCampaign(c.id, { status: "error", error: msg });
    await done({ status: "error", step: "Error", error: msg });
  }
}
