import { describe, it, expect, vi } from "vitest";
import { publishTick, BACKOFF_MIN, type PubDeps } from "../src/publisher";
import { PublishError } from "../src/social";
import { OAuthError } from "@sh/core/oauth";

const NOW = new Date("2027-01-15T12:00:00Z");
function fakes(over: { post?: any; account?: any; adapter?: any; refresh?: any; pubs?: any[] } = {}) {
  const pubs: any[] = over.pubs ?? [{ id: "pub1", user_id: "u1", post_id: "p1", platform: "Instagram", status: "pendiente", attempts: 0 }];
  const state: any = {
    pubs,
    post: over.post ?? { id: "p1", user_id: "u1", title: "Reel", platforms: ["Instagram"], format: "reel", status: "programada", publish_consent_at: "2027-01-14T00:00:00Z", caption: "", hashtags: [], platform_options: {}, media: [], output_id: "o1", carousel_id: null },
    account: over.account === undefined ? { id: "a1", platform: "Instagram", status: "conectada", external_id: "IG", settings: {}, expires_at: null, accessToken: "T", refreshToken: null } : over.account,
    notes: [] as any[],
    accountUpdates: [] as any[],
    postUpdates: [] as any[],
  };
  const deps: PubDeps = {
    now: () => NOW,
    reap: async () => [],
    enqueue: async () => 0,
    claim: async () => {
      const p = state.pubs.find((x: any) => x.status === "pendiente" && (!x.next_attempt_at || new Date(x.next_attempt_at) <= NOW));
      if (!p) return null;
      p.status = "publicando";
      p.attempts++;
      return { ...p };
    },
    getPost: async () => state.post,
    getAccount: async () => state.account,
    saveTokens: vi.fn(async () => {}),
    updateAccount: async (_id, patch) => { state.accountUpdates.push(patch); },
    updatePublication: async (id, patch) => { Object.assign(state.pubs.find((x: any) => x.id === id), patch); },
    listPublications: async () => state.pubs,
    updatePost: async (_id, patch) => { state.postUpdates.push(patch); Object.assign(state.post, patch); },
    notify: async (n) => { state.notes.push(n); },
    resolveMedia: async () => ({ media: { video: { url: "https://s/v.mp4", path: "/tmp/v.mp4", size: 10 }, images: [] }, cleanup: async () => {} }),
    adapters: { Instagram: over.adapter ?? (async () => ({ externalId: "M1", permalink: "https://ig/M1", note: null })) } as any,
    refresh: over.refresh ?? (async () => null),
  };
  return { deps, state };
}

describe("publishTick", () => {
  it("publishes, records the link and marks the post publicada", async () => {
    const { deps, state } = fakes();
    await publishTick(deps);
    expect(state.pubs[0]).toMatchObject({ status: "publicada", external_id: "M1", permalink: "https://ig/M1" });
    expect(state.post).toMatchObject({ status: "publicada" });
    expect(state.notes.at(-1)).toMatchObject({ kind: "publicada" });
  });
  it("skips a post whose consent was removed", async () => {
    const { deps, state } = fakes({ post: { ...fakes().state.post, publish_consent_at: null } });
    await publishTick(deps);
    expect(state.pubs[0].status).toBe("omitida");
    expect(state.post.status).toBe("programada");
  });
  it("retries transient errors with backoff, then gives up after 3 attempts", async () => {
    const adapter = vi.fn(async () => { throw new PublishError("Instagram pidió esperar", "transient"); });
    const { deps, state } = fakes({ adapter });
    await publishTick(deps);
    expect(state.pubs[0].status).toBe("pendiente");
    expect(new Date(state.pubs[0].next_attempt_at).getTime()).toBe(NOW.getTime() + BACKOFF_MIN[0] * 60_000);
    state.pubs[0].attempts = 2;
    state.pubs[0].next_attempt_at = NOW.toISOString();
    await publishTick(deps);
    expect(state.pubs[0].status).toBe("error");
    expect(state.notes.at(-1)).toMatchObject({ kind: "error" });
  });
  it("an expired session marks the account to reconnect and does not retry", async () => {
    const adapter = vi.fn(async () => { throw new PublishError("La sesión venció", "auth"); });
    const { deps, state } = fakes({ adapter });
    await publishTick(deps);
    expect(state.pubs[0].status).toBe("error");
    expect(state.accountUpdates.at(-1)).toMatchObject({ status: "reconectar" });
    expect(adapter).toHaveBeenCalledOnce();
  });
  it("a failed token refresh marks reconnect without calling the network", async () => {
    const adapter = vi.fn();
    const refresh = vi.fn(async () => { throw new OAuthError("Vuelve a conectar", true); });
    const { deps, state } = fakes({ adapter, refresh, account: { id: "a1", platform: "Instagram", status: "conectada", external_id: "IG", settings: {}, expires_at: "2027-01-15T12:01:00Z", accessToken: "T", refreshToken: null } });
    await publishTick(deps);
    expect(adapter).not.toHaveBeenCalled();
    expect(state.accountUpdates.at(-1)).toMatchObject({ status: "reconectar" });
  });
  it("refreshes a token about to expire and saves it encrypted", async () => {
    const refresh = vi.fn(async () => ({ accessToken: "NEW", refreshToken: null, expiresAt: "2027-03-01T00:00:00Z" }));
    const adapter = vi.fn(async (c: any) => ({ externalId: c.accessToken, permalink: null, note: null }));
    const { deps, state } = fakes({ refresh, adapter, account: { id: "a1", platform: "Instagram", status: "conectada", external_id: "IG", settings: {}, expires_at: "2027-01-15T12:30:00Z", accessToken: "OLD", refreshToken: null } });
    await publishTick(deps);
    expect(deps.saveTokens).toHaveBeenCalled();
    expect(state.pubs[0].external_id).toBe("NEW");
  });
  it("a missing account is an error with a clear message", async () => {
    const { deps, state } = fakes({ account: null });
    await publishTick(deps);
    expect(state.pubs[0]).toMatchObject({ status: "error" });
    expect(state.pubs[0].error).toMatch(/Conecta/);
  });
  it("a format the platform cannot auto-publish is an error, not a crash", async () => {
    const { deps, state } = fakes({ post: { ...fakes().state.post, format: "live" } });
    await publishTick(deps);
    expect(state.pubs[0].status).toBe("error");
  });
  it("with two platforms, the post becomes publicada only when both are done", async () => {
    const pubs = [
      { id: "a", user_id: "u1", post_id: "p1", platform: "Instagram", status: "pendiente", attempts: 0 },
      { id: "b", user_id: "u1", post_id: "p1", platform: "Instagram", status: "error", attempts: 3 },
    ];
    const { deps, state } = fakes({ pubs });
    await publishTick(deps);
    expect(state.post.status).toBe("programada");
  });
  it("reaped rows notify the user", async () => {
    const { deps, state } = fakes({ pubs: [] });
    deps.reap = async () => [{ id: "x", user_id: "u1", post_id: "p1", platform: "TikTok" } as any];
    await publishTick(deps);
    expect(state.notes[0]).toMatchObject({ kind: "error" });
  });
});

describe("publisher review fixes", () => {
  it("an uncertain failure becomes error without retry", async () => {
    const adapter = vi.fn(async () => { throw new PublishError("Revisa en la red", "uncertain"); });
    const { deps, state } = fakes({ adapter });
    await publishTick(deps);
    expect(state.pubs[0].status).toBe("error");
    expect(adapter).toHaveBeenCalledOnce();
  });
  it("if saving the success fails, it never publishes again", async () => {
    const adapter = vi.fn(async () => ({ externalId: "M1", permalink: null, note: null }));
    const { deps, state } = fakes({ adapter });
    const orig = deps.updatePublication;
    deps.updatePublication = async (id, patch) => { if (patch.status === "publicada") throw new Error("db down"); return orig(id, patch); };
    await publishTick(deps);
    await publishTick(deps);
    expect(adapter).toHaveBeenCalledOnce();
    expect(state.pubs[0].status).toBe("publicando");
  });
  it("a post moved to a later date is not published early", async () => {
    const adapter = vi.fn();
    const { deps, state } = fakes({ adapter, post: { ...fakes().state.post, scheduled_at: "2027-01-20T12:00:00Z" } });
    await publishTick(deps);
    expect(adapter).not.toHaveBeenCalled();
    expect(state.pubs[0].status).toBe("omitida");
  });
  it("a database error while reading the post retries instead of dropping it", async () => {
    const { deps, state } = fakes();
    deps.getPost = async () => { throw new Error("db timeout"); };
    await publishTick(deps);
    expect(state.pubs[0].status).toBe("pendiente");
  });
  it("media that changed after consent is not published", async () => {
    const adapter = vi.fn();
    const { deps, state } = fakes({ adapter });
    deps.resolveMedia = async () => { throw new PublishError("El video cambió después de autorizar.", "permanent"); };
    await publishTick(deps);
    expect(adapter).not.toHaveBeenCalled();
    expect(state.pubs[0].status).toBe("error");
  });
});
