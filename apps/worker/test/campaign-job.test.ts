import { describe, it, expect, vi } from "vitest";
import { AiError } from "@sh/core";
import { generateCampaignJob, type CampaignDeps } from "../src/campaign-job";

const pieces = [1, 2, 3, 4, 5, 6].map((d, i) => ({ day: d, type: ["educativo", "conexion", "venta"][i % 3], format: "reel", platform: "Instagram", title: `P${d}`, hook: "h", script: "s", caption: "c", hashtags: [], cta: "x" }));

function fakes(over: Partial<CampaignDeps> = {}, campaignOwner = "u1") {
  const state: any = { campaign: { id: "c1", user_id: campaignOwner, product_id: "p1", goal: "promocion", days: 7, status: "generando" }, job: {} };
  const deps: CampaignDeps = {
    getCampaign: async () => state.campaign,
    getProduct: async (id, uid) => (id === "p1" && uid === "u1" ? { id: "p1", name: "Mentoría", price: 197, currency: "USD", description: "", benefits: [], audience: "", buy_url: "", promotion: "" } : null),
    getBrand: async () => ({ tone: "", audience: "", handle: "@sh" }),
    updateCampaign: async (_id, patch) => { Object.assign(state.campaign, patch); },
    updateJob: async (_id, patch) => { Object.assign(state.job, patch); },
    ai: vi.fn(async (o: any) => o.validate({ summary: "Plan", pieces, emails: [] }).value),
    ...over,
  };
  return { deps, state };
}
const job = { id: "j1", user_id: "u1", payload: { campaign_id: "c1" } };

describe("generateCampaignJob", () => {
  it("writes the plan and marks the campaign listo", async () => {
    const { deps, state } = fakes();
    await generateCampaignJob(job, deps);
    expect(state.campaign.status).toBe("listo");
    expect(state.campaign.plan.pieces).toHaveLength(6);
    expect(state.job).toMatchObject({ status: "done", progress: 100 });
  });
  it("refuses a campaign that belongs to another user, without calling the AI", async () => {
    const { deps, state } = fakes({}, "otra");
    await generateCampaignJob(job, deps);
    expect(deps.ai).not.toHaveBeenCalled();
    expect(state.job.status).toBe("error");
  });
  it("stores a readable error when the AI fails", async () => {
    const { deps, state } = fakes({ ai: vi.fn(async () => { throw new AiError("La IA tardó demasiado en responder. Intenta de nuevo."); }) });
    await generateCampaignJob(job, deps);
    expect(state.campaign).toMatchObject({ status: "error", error: "La IA tardó demasiado en responder. Intenta de nuevo." });
    expect(state.job.status).toBe("error");
  });
});
