import { describe, it, expect, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { transcribe } from "../src/ai/transcribe";
import { planEdits, phrases } from "../src/ai/planner";
import { UserError } from "../src/errors";

const dir = mkdtempSync(join(tmpdir(), "sh-ai-"));
const video = join(dir, "v.mp4");
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "sine=f=300:d=5", "-f", "lavfi", "-i", "color=s=320x240:d=5", "-shortest", "-c:a", "aac", "-c:v", "libx264", "-preset", "ultrafast", video]);

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

describe("transcribe", () => {
  it("merges chunk offsets", async () => {
    const fetchFn = vi.fn(async () => json({ words: [{ word: "hola", start: 0.5, end: 0.9 }] }));
    const words = await transcribe(video, { fetchFn, apiKey: "k", maxBytes: 1, chunkSec: 2, workDir: dir });
    expect(fetchFn).toHaveBeenCalledTimes(3);
    expect(words.map((w) => w.s)).toEqual([0.5, 2.5, 4.5]);
    const body = (fetchFn.mock.calls[0] as any)[1].body as FormData;
    expect(body.get("timestamp_granularities[]")).toBe("word");
    expect(body.get("model")).toBe("whisper-1");
  });
});

const transcripts = [
  {
    index: 0,
    duration: 120,
    words: Array.from({ length: 200 }, (_, i) => ({ w: i % 10 === 9 ? "fin." : "palabra", s: i * 0.5, e: i * 0.5 + 0.4 })),
  },
];
const brand = { tone: "cercano", audience: "mujeres emprendedoras", handle: "@socialhaus" };
const reply = (plan: object) => json({ content: [{ type: "text", text: "```json\n" + JSON.stringify(plan) + "\n```" }] });
const good = { approach: 3, segments: [{ source: 0, start: 10, end: 35 }], hook: "3 consejos", cta: "Guárdalo", emphasis: [] };
const bad = { ...good, segments: [{ source: 0, start: 10, end: 12 }] };

describe("planEdits", () => {
  it("groups words into timed phrases", () => {
    const p = phrases(transcripts[0].words);
    expect(p[0]).toMatchObject({ s: 0, e: 4.9 });
    expect(p[0].text.endsWith("fin.")).toBe(true);
  });
  it("retries once on an out-of-range plan then succeeds", async () => {
    const fetchFn = vi.fn().mockResolvedValueOnce(reply(bad)).mockResolvedValueOnce(reply(good));
    const plan = await planEdits({ approach: 3, transcripts, brand }, { fetchFn, apiKey: "k" });
    expect(plan.segments[0].end).toBe(35);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    const second = JSON.parse((fetchFn.mock.calls[1] as any)[1].body);
    expect(JSON.stringify(second.messages)).toMatch(/duración total/);
  });
  it("throws UserError after two bad plans", async () => {
    const fetchFn = vi.fn(async () => reply(bad));
    await expect(planEdits({ approach: 3, transcripts, brand }, { fetchFn, apiKey: "k" })).rejects.toBeInstanceOf(UserError);
  });
});
