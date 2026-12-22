import { describe, it, expect, vi } from "vitest";
import { callClaudeJson, AiError } from "../src/web";

const reply = (text: string) => new Response(JSON.stringify({ content: [{ type: "text", text }] }), { status: 200 });
const validate = (x: any) => (x?.ok === 1 ? { ok: true as const, value: x } : { ok: false as const, reason: "falta ok" });

describe("callClaudeJson", () => {
  it("retries once with the reason, then succeeds", async () => {
    const fetchFn = vi.fn().mockResolvedValueOnce(reply('{"ok":0}')).mockResolvedValueOnce(reply('```json\n{"ok":1}\n```'));
    const v = await callClaudeJson({ system: "s", user: "u", validate, apiKey: "k", fetchFn });
    expect(v).toEqual({ ok: 1 });
    expect(JSON.parse(fetchFn.mock.calls[1][1].body).messages.at(-1).content).toMatch(/falta ok/);
  });
  it("asks for a shorter answer when the reply was cut by max_tokens", async () => {
    const cut = new Response(JSON.stringify({ content: [{ type: "text", text: '{"ok":1' }], stop_reason: "max_tokens" }), { status: 200 });
    const fetchFn = vi.fn().mockResolvedValueOnce(cut).mockResolvedValueOnce(reply('{"ok":1}'));
    await callClaudeJson({ system: "s", user: "u", validate, apiKey: "k", fetchFn });
    expect(JSON.parse(fetchFn.mock.calls[1][1].body).messages.at(-1).content).toMatch(/más breve/);
  });
  it("aborts an attempt that takes longer than timeoutMs", async () => {
    const fetchFn = vi.fn((_u: string, init: any) => new Promise<Response>((_, rej) => init.signal.addEventListener("abort", () => rej(new Error("aborted")))));
    await expect(callClaudeJson({ system: "s", user: "u", validate, apiKey: "k", fetchFn: fetchFn as any, timeoutMs: 20 })).rejects.toBeInstanceOf(AiError);
  });
  it("throws AiError after two bad tries", async () => {
    const fetchFn = vi.fn(async () => reply("no json"));
    await expect(callClaudeJson({ system: "s", user: "u", validate, apiKey: "k", fetchFn })).rejects.toBeInstanceOf(AiError);
  });
});
