import { describe, it, expect } from "vitest";
import { handleOutput, applyTextEdit } from "../lib/outputs";

type Row = { id: string; user_id: string; status: string; plan: any; words: any; file_path: string | null };
function fakeSb(owner: string, me: string, row: Partial<Row> = {}) {
  const out: Row = { id: "o1", user_id: owner, status: "listo", plan: { hook: "a", cta: "b", segments: [] }, words: [{ w: "hola", s: 0, e: 1 }], file_path: `${owner}/p/1-v1.mp4`, ...row };
  const calls: any[] = [];
  return {
    calls,
    out,
    // emulates RLS: rows of other users are invisible
    getOutput: async (id: string) => (id === out.id && out.user_id === me ? { ...out } : null),
    update: async (id: string, patch: any) => { calls.push(["update", id, patch]); Object.assign(out, patch); },
    requestRender: async (id: string) => { calls.push(["request_render", id]); },
    setStatus: async (id: string, status: string) => { calls.push(["set_output_status", id, status]); out.status = status; },
    signedUrl: async (path: string) => { calls.push(["sign", path]); return `https://signed/${path}`; },
  };
}

describe("handleOutput", () => {
  it("PATCH by a non-owner returns 404", async () => {
    const sb = fakeSb("A", "B");
    const r = await handleOutput(sb, "o1", "PATCH", { action: "approve" });
    expect(r.status).toBe(404);
    expect(sb.calls).toHaveLength(0);
  });
  it("approve and discard set the status", async () => {
    const sb = fakeSb("A", "A");
    expect((await handleOutput(sb, "o1", "PATCH", { action: "approve" })).status).toBe(200);
    expect(sb.out.status).toBe("aprobado");
    expect(sb.calls.at(-1)).toEqual(["set_output_status", "o1", "aprobado"]);
    expect(sb.calls.some((c) => c[0] === "update")).toBe(false);
    await handleOutput(sb, "o1", "PATCH", { action: "discard" });
    expect(sb.out.status).toBe("descartado");
  });
  it("edit stores hook, cta and words then enqueues render_output", async () => {
    const sb = fakeSb("A", "A");
    const r = await handleOutput(sb, "o1", "POST", { action: "regenerate", hook: "Nuevo", cta: "Escríbeme", text: "hola chicas" });
    expect(r.status).toBe(200);
    expect(sb.out.plan.hook).toBe("Nuevo");
    expect(sb.out.words.map((w: any) => w.w)).toEqual(["hola", "chicas"]);
    expect(sb.calls.at(-1)).toEqual(["request_render", "o1"]);
  });
  it("fresh regenerate clears plan and words", async () => {
    const sb = fakeSb("A", "A");
    await handleOutput(sb, "o1", "POST", { action: "regenerate", fresh: true });
    expect(sb.out.plan).toBeNull();
    expect(sb.out.words).toBeNull();
    expect(sb.calls.at(-1)).toEqual(["request_render", "o1"]);
  });
  it("signed URL only for listo or aprobado", async () => {
    expect((await handleOutput(fakeSb("A", "A", { status: "generando" }), "o1", "GET", {})).status).toBe(409);
    const ok = await handleOutput(fakeSb("A", "A", { status: "aprobado" }), "o1", "GET", {});
    expect(ok.status).toBe(200);
    expect((ok.body as any).url).toContain("A/p/1-v1.mp4");
  });
  it("cannot sign a path outside the owner folder", async () => {
    const sb = fakeSb("A", "A", { file_path: "B/p/1-v1.mp4" });
    expect((await handleOutput(sb, "o1", "GET", {})).status).toBe(404);
  });
});

describe("applyTextEdit", () => {
  const words = [{ w: "hola", s: 0, e: 0.5 }, { w: "a", s: 0.5, e: 1 }, { w: "todas", s: 1, e: 2 }];
  it("keeps timings when word count matches", () => {
    expect(applyTextEdit(words, "Hola a todos")).toEqual([{ w: "Hola", s: 0, e: 0.5 }, { w: "a", s: 0.5, e: 1 }, { w: "todos", s: 1, e: 2 }]);
  });
  it("spreads new words over the same span when count changes", () => {
    const r = applyTextEdit(words, "hola");
    expect(r).toEqual([{ w: "hola", s: 0, e: 2 }]);
  });
});
