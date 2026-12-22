import { describe, it, expect, beforeAll } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, copyFileSync, mkdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import type { EditPlan, Word } from "@sh/core";
import { processProject, renderOne, remapWords, applyKeepRanges, type Deps } from "../src/pipeline";
import { UserError } from "../src/errors";

const dir = mkdtempSync(join(tmpdir(), "sh-pipe-"));
const bucketRoot = join(dir, "buckets");
const ff = (args: string[]) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...args]);
const UID = "u1";

function makeVideo(name: string, withVoice: boolean, noAudio = false) {
  const p = join(bucketRoot, "sources", UID, "p1", name);
  mkdirSync(dirname(p), { recursive: true });
  const audio = withVoice ? "sine=f=300:d=8" : "anullsrc=r=48000:cl=stereo";
  if (noAudio) ff(["-f", "lavfi", "-i", "testsrc2=s=640x360:r=30:d=8", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", p]);
  else ff(["-f", "lavfi", "-i", "testsrc2=s=640x360:r=30:d=8", "-f", "lavfi", "-i", audio, "-t", "8", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", p]);
  return `${UID}/p1/${name}`;
}

const voiceWords: Word[] = Array.from({ length: 14 }, (_, i) => ({ w: `palabra${i}`, s: 0.5 + i * 0.5, e: 0.9 + i * 0.5 }));

function fakes(opts: { silent?: boolean; failApproach?: number; noAudio?: boolean; hallucinate?: boolean; foreignPath?: boolean; planner?: Deps["planEdits"]; range?: [number, number] } = {}) {
  const state: any = {
    project: { id: "p1", user_id: UID, status: "procesando", music_track_id: null },
    sources: [] as any[],
    outputs: new Map<string, any>(),
    job: {} as any,
    usage: [] as any[],
  };
  const path = opts.noAudio ? makeVideo("mute.mp4", false, true) : opts.silent || opts.hallucinate ? makeVideo("silent.mp4", false) : makeVideo("a.mp4", true);
  state.sources.push({ id: "s0", idx: 0, path: opts.foreignPath ? path.replace(`${UID}/`, "otra-usuaria/") : path, duration: 8, transcript: null });
  if (opts.foreignPath) {
    mkdirSync(join(bucketRoot, "sources", "otra-usuaria", "p1"), { recursive: true });
    copyFileSync(join(bucketRoot, "sources", path), join(bucketRoot, "sources", state.sources[0].path));
  }
  state.downloads = [] as string[];
  state.transcribeCalls = 0;
  let n = 0;
  const deps: Deps = {
    workDir: dir,
    db: {
      getProject: async () => state.project,
      getSources: async () => state.sources,
      getBrand: async () => ({ primary_color: "#e6007e", text_color: "#ffffff", font: "DejaVu Sans", logo_path: null, handle: "@sh", tone: "", audience: "" }),
      getMusic: async () => null,
      saveTranscript: async (id, words) => { state.sources.find((s: any) => s.id === id).transcript = words; },
      createOutput: async (row) => { const id = `o${row.approach}`; state.outputs.set(id, { id, version: 1, ...row }); return id; },
      getOutput: async (id) => state.outputs.get(id),
      updateOutput: async (id, patch) => { Object.assign(state.outputs.get(id), patch); },
      updateJob: async (_id, patch) => { Object.assign(state.job, patch); },
      updateProject: async (_id, patch) => { Object.assign(state.project, patch); },
      addUsage: async (uid, min, bytes) => { state.usage.push({ uid, min, bytes }); },
    },
    storage: {
      download: async (bucket, path, dest) => { state.downloads.push(path); copyFileSync(join(bucketRoot, bucket, path), dest); },
      upload: async (bucket, path, file) => { const d = join(bucketRoot, bucket, path); mkdirSync(dirname(d), { recursive: true }); copyFileSync(file, d); return statSync(file).size; },
    },
    transcribe: async () => { state.transcribeCalls++; return opts.silent ? [] : voiceWords; },
    durationRange: () => opts.range ?? [1, 60],
    planEdits: opts.planner ?? (async ({ approach }) => {
      n++;
      if (approach === opts.failApproach) throw new UserError("No pudimos armar este video. Intenta regenerarlo.");
      return { approach, segments: [{ source: 0, start: 1, end: 3 }, { source: 0, start: 4, end: 6, zoom: true }], hook: "Gancho", cta: "Sígueme", emphasis: [] } as EditPlan;
    }),
  };
  return { deps, state, planCalls: () => n };
}

describe("helpers", () => {
  it("remaps words onto the output timeline with crossfades", () => {
    const plan = { segments: [{ source: 0, start: 1, end: 3 }, { source: 0, start: 4, end: 6 }] } as EditPlan;
    const w = remapWords(plan, [voiceWords]);
    expect(w[0]).toMatchObject({ w: "palabra1", s: 0 }); // 1.0 in source → 0.0
    const second = w.find((x) => x.w === "palabra8")!; // 4.5 in source → 2 - 0.15 + 0.5
    expect(second.s).toBeCloseTo(2.35, 5);
  });
  it("splits segments around removed ranges", () => {
    const plan = { segments: [{ source: 0, start: 0, end: 10, zoom: true }] } as EditPlan;
    const out = applyKeepRanges(plan, [[{ s: 0, e: 3 }, { s: 5, e: 10 }]]);
    expect(out.segments).toEqual([{ source: 0, start: 0, end: 3, zoom: true }, { source: 0, start: 5, end: 10, zoom: true }]);
  });
});

describe("processProject", () => {
  it("happy path makes 6 outputs listo", async () => {
    const { deps, state } = fakes();
    await processProject({ id: "j1", project_id: "p1", user_id: UID }, deps);
    const outs = [...state.outputs.values()];
    expect(outs).toHaveLength(6);
    expect(outs.every((o) => o.status === "listo" && o.file_path.startsWith(`${UID}/p1/`))).toBe(true);
    expect(state.project.status).toBe("listo");
    expect(state.job).toMatchObject({ status: "done", progress: 100 });
    expect(state.usage).toHaveLength(1);
  }, 180000);

  it("silent source makes the project error with a readable message", async () => {
    const { deps, state } = fakes({ silent: true });
    await processProject({ id: "j2", project_id: "p1", user_id: UID }, deps);
    expect(state.project).toMatchObject({ status: "error", error: "No encontramos voz en este video" });
    expect(state.outputs.size).toBe(0);
    expect(state.job.status).toBe("error");
  }, 60000);

  it("one planner failure leaves 5 listo and 1 error", async () => {
    const { deps, state } = fakes({ failApproach: 4 });
    await processProject({ id: "j3", project_id: "p1", user_id: UID }, deps);
    const outs = [...state.outputs.values()];
    expect(outs.filter((o) => o.status === "listo")).toHaveLength(5);
    expect(state.outputs.get("o4")).toMatchObject({ status: "error", error: "No pudimos armar este video. Intenta regenerarlo." });
    expect(state.project.status).toBe("listo");
  }, 180000);

  it("regenerate creates v2, keeping user edits", async () => {
    const { deps, state } = fakes();
    await processProject({ id: "j4", project_id: "p1", user_id: UID }, deps);
    const o = state.outputs.get("o1");
    o.plan = { ...o.plan, hook: "Nuevo gancho" };
    o.status = "generando";
    await renderOne({ id: "j5", project_id: "p1", user_id: UID, output_id: "o1" }, deps);
    expect(state.outputs.get("o1")).toMatchObject({ status: "listo", version: 2 });
    expect(state.outputs.get("o1").file_path).toContain("1-v2.mp4");
    expect(state.outputs.get("o1").plan.hook).toBe("Nuevo gancho");
  }, 120000);
});

describe("review fixes", () => {
  it("refuses a source path outside the user's folder and downloads nothing from it", async () => {
    const { deps, state } = fakes({ foreignPath: true });
    await processProject({ id: "jf", project_id: "p1", user_id: UID }, deps);
    expect(state.downloads.some((p: string) => p.startsWith("otra-usuaria/"))).toBe(false);
    expect(state.project.status).toBe("error");
  }, 60000);

  it("a source without an audio track counts as no speech", async () => {
    const { deps, state } = fakes({ noAudio: true });
    await processProject({ id: "jn", project_id: "p1", user_id: UID }, deps);
    expect(state.project).toMatchObject({ status: "error", error: "No encontramos voz en este video" });
    expect(state.transcribeCalls).toBe(0);
  }, 60000);

  it("words invented on silent audio do not count as speech", async () => {
    const { deps, state } = fakes({ hallucinate: true });
    await processProject({ id: "jh", project_id: "p1", user_id: UID }, deps);
    expect(state.project).toMatchObject({ status: "error", error: "No encontramos voz en este video" });
  }, 60000);

  it("re-plans once with feedback when cleanup leaves the video too short", async () => {
    const calls: { approach: number; feedback?: string }[] = [];
    const planner: Deps["planEdits"] = async (input) => {
      calls.push({ approach: input.approach, feedback: input.feedback });
      const segs = input.feedback ? [{ source: 0, start: 1, end: 3 }, { source: 0, start: 4, end: 6.5 }] : [{ source: 0, start: 1, end: 3 }];
      return { approach: input.approach, segments: segs, hook: "G", cta: "C", emphasis: [] } as EditPlan;
    };
    const { deps, state } = fakes({ planner, range: [4, 6] });
    await processProject({ id: "jd", project_id: "p1", user_id: UID }, deps);
    expect(calls.filter((c) => c.approach === 1)).toHaveLength(2);
    expect(calls.find((c) => c.approach === 1 && c.feedback)?.feedback).toMatch(/segundos/);
    expect(state.outputs.get("o1").status).toBe("listo");
  }, 180000);

  it("validates a user-edited plan before rendering", async () => {
    const { deps, state } = fakes();
    await processProject({ id: "jv", project_id: "p1", user_id: UID }, deps);
    const o = state.outputs.get("o2");
    o.plan = { ...o.plan, segments: [{ source: 0, start: 1, end: 1e9 }] };
    o.status = "generando";
    await renderOne({ id: "jv2", project_id: "p1", user_id: UID, output_id: "o2" }, deps);
    expect(state.outputs.get("o2").status).toBe("listo");
    expect(state.outputs.get("o2").plan.segments[0].end).toBeLessThanOrEqual(8.1);

    const o3 = state.outputs.get("o3");
    o3.plan = { ...o3.plan, segments: Array.from({ length: 100 }, (_, i) => ({ source: 0, start: 0, end: 1 + (i % 5) })) };
    o3.status = "generando";
    await renderOne({ id: "jv3", project_id: "p1", user_id: UID, output_id: "o3" }, deps);
    expect(state.outputs.get("o3").status).toBe("error");
  }, 180000);
});
