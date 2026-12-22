import { mkdtempSync, rmSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join, extname } from "node:path";
import {
  APPROACHES,
  XFADE,
  buildAss,
  hasSpeech,
  keepRanges,
  outputDuration,
  parseSilences,
  probe,
  renderOutput,
  run,
  type EditPlan,
  type Range,
  type Word,
  type ApproachId,
} from "@sh/core";
import { UserError, userMessage } from "./errors";
import type { PlanInput } from "./ai/planner";

export interface Brand {
  primary_color: string;
  text_color: string;
  font: string;
  logo_path: string | null;
  handle: string;
  tone: string;
  audience: string;
}
export interface SourceRow {
  id: string;
  idx: number;
  path: string;
  duration: number;
  transcript: Word[] | null;
}
export interface OutputRow {
  id: string;
  project_id: string;
  user_id: string;
  approach: ApproachId;
  version: number;
  status: string;
  plan: EditPlan | null;
  words: Word[] | null;
  file_path?: string | null;
}
export interface JobRow {
  id: string;
  project_id: string;
  user_id: string;
  output_id?: string | null;
}

export interface Db {
  getProject(id: string): Promise<{ id: string; user_id: string; music_track_id: string | null }>;
  getSources(projectId: string): Promise<SourceRow[]>;
  getBrand(userId: string): Promise<Brand>;
  getMusic(trackId: string): Promise<{ path: string } | null>;
  saveTranscript(sourceId: string, words: Word[]): Promise<void>;
  createOutput(row: { project_id: string; user_id: string; approach: ApproachId; status: string }): Promise<string>;
  getOutput(id: string): Promise<OutputRow>;
  updateOutput(id: string, patch: Partial<OutputRow> & Record<string, unknown>): Promise<void>;
  updateJob(id: string, patch: Record<string, unknown>): Promise<void>;
  updateProject(id: string, patch: Record<string, unknown>): Promise<void>;
  addUsage(userId: string, minutes: number, bytes: number): Promise<void>;
}
export interface Storage {
  download(bucket: string, path: string, dest: string): Promise<void>;
  upload(bucket: string, path: string, file: string, contentType?: string): Promise<number>;
}
export interface Deps {
  db: Db;
  storage: Storage;
  transcribe(videoPath: string): Promise<Word[]>;
  planEdits(input: PlanInput): Promise<EditPlan>;
  workDir: string;
  fontsDir?: string;
}

export const NO_SPEECH = "No encontramos voz en este video";
const MIN_PIECE = 0.4;

/** Words of each segment, placed on the output timeline (accounts for crossfades). */
export function remapWords(plan: Pick<EditPlan, "segments">, wordsBySource: Word[][]): Word[] {
  const out: Word[] = [];
  let t = 0;
  plan.segments.forEach((seg, k) => {
    const start = k === 0 ? 0 : t - XFADE;
    for (const w of wordsBySource[seg.source] ?? []) {
      if (w.s >= seg.start && w.e <= seg.end + 0.05) out.push({ w: w.w, s: +(start + w.s - seg.start).toFixed(3), e: +(start + Math.min(w.e, seg.end) - seg.start).toFixed(3) });
    }
    t = start + (seg.end - seg.start);
  });
  return out;
}

/** Cuts silences, fillers and retakes out of the planned segments. */
export function applyKeepRanges(plan: EditPlan, keep: Range[][]): EditPlan {
  const segments = plan.segments.flatMap((seg) => {
    const ranges = keep[seg.source];
    if (!ranges) return [seg];
    return ranges
      .map((r) => ({ ...seg, start: +Math.max(seg.start, r.s).toFixed(3), end: +Math.min(seg.end, r.e).toFixed(3) }))
      .filter((p) => p.end - p.start >= MIN_PIECE);
  });
  return { ...plan, segments: segments.length ? segments : plan.segments };
}

async function detectSilences(path: string): Promise<Range[]> {
  const { stderr } = await run("ffmpeg", ["-hide_banner", "-nostats", "-i", path, "-af", "silencedetect=noise=-35dB:d=0.35", "-f", "null", "-"]);
  return parseSilences(stderr);
}

interface Prepared {
  dir: string;
  files: string[];
  words: Word[][];
  keep: Range[][];
  durations: number[];
  speech: boolean[];
  brand: Brand;
  logo?: string;
  music?: string;
}

async function prepare(job: JobRow, deps: Deps, progress: (p: number, step: string) => Promise<void>, transcribeMissing: boolean): Promise<Prepared> {
  const { db, storage } = deps;
  const project = await db.getProject(job.project_id);
  const sources = (await db.getSources(job.project_id)).sort((a, b) => a.idx - b.idx);
  const brand = await db.getBrand(project.user_id);
  const dir = mkdtempSync(join(deps.workDir, `job-${job.id}-`));
  const p: Prepared = { dir, files: [], words: [], keep: [], durations: [], speech: [], brand };

  await progress(3, "Descargando tus videos");
  for (const s of sources) {
    const f = join(dir, `src-${s.idx}${extname(s.path) || ".mp4"}`);
    await storage.download("sources", s.path, f);
    p.files[s.idx] = f;
    p.durations[s.idx] = (await probe(f)).duration;
  }
  if (brand.logo_path) {
    p.logo = join(dir, `logo${extname(brand.logo_path) || ".png"}`);
    await storage.download("brand", brand.logo_path, p.logo);
  }
  if (project.music_track_id) {
    const m = await db.getMusic(project.music_track_id);
    if (m) {
      p.music = join(dir, `music${extname(m.path) || ".mp3"}`);
      await storage.download("music", m.path, p.music);
    }
  }
  for (let i = 0; i < sources.length; i++) {
    const s = sources[i];
    let words = s.transcript;
    if (!words) {
      if (!transcribeMissing) throw new UserError("Falta la transcripción de un video. Vuelve a procesar el proyecto.");
      await progress(10 + Math.round((25 * i) / sources.length), `Transcribiendo video ${i + 1} de ${sources.length}`);
      words = await deps.transcribe(p.files[s.idx]);
      await db.saveTranscript(s.id, words);
    }
    p.words[s.idx] = words;
    p.speech[s.idx] = hasSpeech(words);
    p.keep[s.idx] = p.speech[s.idx] ? keepRanges(words, await detectSilences(p.files[s.idx])) : [];
  }
  return p;
}

async function renderPlan(job: JobRow, out: OutputRow, plan: EditPlan, words: Word[] | null, p: Prepared, deps: Deps): Promise<number> {
  const version = out.version;
  const finalWords = words ?? remapWords(plan, p.words);
  const duration = outputDuration(plan);
  const assPath = join(p.dir, `${out.approach}-v${version}.ass`);
  await writeFile(
    assPath,
    buildAss({
      words: finalWords,
      hook: plan.hook,
      cta: plan.cta,
      emphasis: plan.emphasis,
      brand: { primary: p.brand.primary_color, text: p.brand.text_color, font: p.brand.font },
      durationSec: duration,
    }),
  );
  const mp4 = join(p.dir, `${out.approach}-v${version}.mp4`);
  await renderOutput({ plan, sources: p.files, assPath, logo: p.logo, music: p.music, fontsDir: deps.fontsDir, outPath: mp4 });
  const thumb = join(p.dir, `${out.approach}-v${version}.jpg`);
  await run("ffmpeg", ["-y", "-loglevel", "error", "-ss", String(Math.min(1, duration / 2)), "-i", mp4, "-frames:v", "1", "-vf", "scale=540:-2", thumb]);
  const base = `${job.user_id}/${job.project_id}/${out.approach}-v${version}`;
  const bytes = await deps.storage.upload("outputs", `${base}.mp4`, mp4, "video/mp4");
  await deps.storage.upload("outputs", `${base}.jpg`, thumb, "image/jpeg");
  await deps.db.updateOutput(out.id, {
    status: "listo",
    plan,
    words: finalWords,
    file_path: `${base}.mp4`,
    thumb_path: `${base}.jpg`,
    duration,
    error: null,
    version,
  });
  return bytes;
}

export async function processProject(job: JobRow, deps: Deps): Promise<void> {
  const { db } = deps;
  const progress = (pr: number, step: string) => db.updateJob(job.id, { progress: pr, step });
  let p: Prepared | undefined;
  try {
    p = await prepare(job, deps, progress, true);
    const usable = p.files.map((_, i) => i).filter((i) => p!.speech[i]);
    if (!usable.length) throw new UserError(NO_SPEECH);

    const transcripts = usable.map((i) => ({ index: i, duration: p!.durations[i], words: p!.words[i] }));
    const ids: Record<number, string> = {};
    for (const a of APPROACHES) ids[a.id] = await db.createOutput({ project_id: job.project_id, user_id: job.user_id, approach: a.id, status: "generando" });

    let ok = 0;
    let bytes = 0;
    for (const [k, a] of APPROACHES.entries()) {
      try {
        await progress(35 + Math.round((60 * k) / APPROACHES.length), `Creando video ${k + 1} de 6: ${a.label}`);
        const raw = await deps.planEdits({ approach: a.id, transcripts, brand: await brandForPlanner(p.brand) });
        const plan = applyKeepRanges(raw, p.keep);
        const out = await db.getOutput(ids[a.id]);
        bytes += await renderPlan(job, out, plan, null, p, deps);
        ok++;
      } catch (e) {
        console.error(`[job ${job.id}] approach ${a.id}`, e);
        await db.updateOutput(ids[a.id], { status: "error", error: userMessage(e) });
      }
    }
    const minutes = p.durations.reduce((t, d) => t + (d || 0), 0) / 60;
    await db.addUsage(job.user_id, +minutes.toFixed(2), bytes);
    if (!ok) throw new UserError("No pudimos crear ningún video. Revisa que tus videos tengan voz clara e intenta de nuevo.");
    await db.updateProject(job.project_id, { status: "listo", error: null });
    await db.updateJob(job.id, { status: "done", progress: 100, step: "Listo", finished_at: new Date().toISOString() });
  } catch (e) {
    console.error(`[job ${job.id}]`, e);
    const msg = userMessage(e);
    await db.updateProject(job.project_id, { status: "error", error: msg });
    await db.updateJob(job.id, { status: "error", error: msg, step: "Error", finished_at: new Date().toISOString() });
  } finally {
    if (p) rmSync(p.dir, { recursive: true, force: true });
  }
}

const brandForPlanner = async (b: Brand) => ({ tone: b.tone, audience: b.audience, handle: b.handle });

/** Re-renders one output: with the user's edited plan when present, otherwise with a fresh AI plan. */
export async function renderOne(job: JobRow, deps: Deps): Promise<void> {
  const { db } = deps;
  const outputId = job.output_id!;
  const progress = (pr: number, step: string) => db.updateJob(job.id, { progress: pr, step });
  let p: Prepared | undefined;
  try {
    const out = await db.getOutput(outputId);
    p = await prepare(job, deps, progress, false);
    let plan = out.plan;
    let words = out.words;
    if (!plan) {
      await progress(30, "Armando una nueva versión");
      const usable = p.files.map((_, i) => i).filter((i) => p!.speech[i]);
      if (!usable.length) throw new UserError(NO_SPEECH);
      const raw = await deps.planEdits({
        approach: out.approach,
        transcripts: usable.map((i) => ({ index: i, duration: p!.durations[i], words: p!.words[i] })),
        brand: await brandForPlanner(p.brand),
      });
      plan = applyKeepRanges(raw, p.keep);
      words = null;
    }
    await progress(60, "Editando el video");
    await renderPlan(job, { ...out, version: out.version + 1 }, plan, words, p, deps);
    await db.updateJob(job.id, { status: "done", progress: 100, step: "Listo", finished_at: new Date().toISOString() });
  } catch (e) {
    console.error(`[job ${job.id}]`, e);
    const msg = userMessage(e);
    await db.updateOutput(outputId, { status: "error", error: msg });
    await db.updateJob(job.id, { status: "error", error: msg, step: "Error", finished_at: new Date().toISOString() });
  } finally {
    if (p) rmSync(p.dir, { recursive: true, force: true });
  }
}
