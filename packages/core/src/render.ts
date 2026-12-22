import { spawn } from "node:child_process";
import type { EditPlan } from "./plan";

export const OUT_W = 1080;
export const OUT_H = 1920;
export const OUT_FPS = 30;
export const XFADE = 0.15;
const ZOOM = 0.08;

export interface ProbeInfo {
  duration: number;
  width: number;
  height: number;
  rotation: number;
  fps: number;
  hasAudio: boolean;
}

export function run(cmd: string, args: string[]): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args);
    let stdout = "";
    let stderr = "";
    p.stdout.on("data", (d) => (stdout += d));
    p.stderr.on("data", (d) => {
      stderr += d;
      if (stderr.length > 2_000_000) stderr = stderr.slice(-1_000_000);
    });
    p.on("error", reject);
    p.on("close", (code) =>
      code === 0 ? resolve({ stdout, stderr }) : reject(new Error(`${cmd} salió con código ${code}: ${stderr.slice(-1500)}`)),
    );
  });
}

const ratio = (r?: string) => {
  if (!r) return 0;
  const [a, b] = r.split("/").map(Number);
  return b ? a / b : a;
};

export async function probe(path: string): Promise<ProbeInfo> {
  const { stdout } = await run("ffprobe", ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", path]);
  const j = JSON.parse(stdout);
  const v = j.streams.find((s: any) => s.codec_type === "video");
  if (!v) throw new Error("El archivo no tiene video.");
  let rotation = 0;
  const dm = v.side_data_list?.find((s: any) => s.rotation !== undefined);
  if (dm) rotation = Number(dm.rotation);
  else if (v.tags?.rotate) rotation = -Number(v.tags.rotate);
  const swap = Math.abs(rotation) % 180 === 90;
  return {
    duration: Number(j.format.duration ?? v.duration ?? 0),
    width: swap ? v.height : v.width,
    height: swap ? v.width : v.height,
    rotation,
    fps: ratio(v.avg_frame_rate) || ratio(v.r_frame_rate),
    hasAudio: j.streams.some((s: any) => s.codec_type === "audio"),
  };
}

export async function measureLoudness(path: string): Promise<number> {
  const { stderr } = await run("ffmpeg", ["-hide_banner", "-i", path, "-af", "loudnorm=I=-14:TP=-1.5:print_format=json", "-f", "null", "-"]);
  const m = stderr.match(/"input_i"\s*:\s*"(-?[\d.]+|-inf)"/);
  return m && m[1] !== "-inf" ? parseFloat(m[1]) : -Infinity;
}

/** Escapes a path for use inside an ffmpeg filter argument. */
export const filterPath = (p: string) => p.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");

export interface RenderArgs {
  plan: EditPlan;
  sources: string[];
  assPath: string;
  music?: string;
  logo?: string;
  fontsDir?: string;
  outPath: string;
}

export function outputDuration(plan: EditPlan): number {
  const total = plan.segments.reduce((t, s) => t + (s.end - s.start), 0);
  return total - XFADE * Math.max(0, plan.segments.length - 1);
}

export async function renderOutput(a: RenderArgs): Promise<void> {
  const infos = await Promise.all(a.sources.map(probe));
  const segs = a.plan.segments;
  const args: string[] = ["-y", "-hide_banner", "-loglevel", "error"];
  a.sources.forEach((s) => args.push("-i", s));
  let next = a.sources.length;
  const logoIdx = a.logo ? next++ : -1;
  if (a.logo) args.push("-i", a.logo);
  const musicIdx = a.music ? next++ : -1;
  if (a.music) args.push("-stream_loop", "-1", "-i", a.music);

  const f: string[] = [];
  segs.forEach((s, i) => {
    const d = s.end - s.start;
    const scale = s.zoom
      ? `scale=w='trunc(${OUT_W}*(1+${ZOOM}*t/${d.toFixed(3)})/2)*2':h=-2:eval=frame,`
      : "";
    f.push(
      `[${s.source}:v]trim=start=${s.start.toFixed(3)}:end=${s.end.toFixed(3)},setpts=PTS-STARTPTS,fps=${OUT_FPS},` +
        `scale=${OUT_W}:${OUT_H}:force_original_aspect_ratio=increase,crop=${OUT_W}:${OUT_H},` +
        `${scale}crop=${OUT_W}:${OUT_H},setsar=1,format=yuv420p[v${i}]`,
    );
    if (infos[s.source].hasAudio)
      f.push(
        `[${s.source}:a]atrim=start=${s.start.toFixed(3)}:end=${s.end.toFixed(3)},asetpts=PTS-STARTPTS,` +
          `aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[a${i}]`,
      );
    else f.push(`anullsrc=r=48000:cl=stereo,atrim=0:${d.toFixed(3)},aformat=sample_fmts=fltp[a${i}]`);
  });

  let v = "v0";
  let au = "a0";
  let acc = segs[0].end - segs[0].start;
  for (let i = 1; i < segs.length; i++) {
    const off = acc - XFADE;
    f.push(`[${v}][v${i}]xfade=transition=fade:duration=${XFADE}:offset=${off.toFixed(3)}[vx${i}]`);
    f.push(`[${au}][a${i}]acrossfade=d=${XFADE}:c1=tri:c2=tri[ax${i}]`);
    v = `vx${i}`;
    au = `ax${i}`;
    acc = off + (segs[i].end - segs[i].start);
  }
  const fonts = a.fontsDir ? `:fontsdir='${filterPath(a.fontsDir)}'` : "";
  f.push(`[${v}]ass='${filterPath(a.assPath)}'${fonts}[vs]`);
  v = "vs";
  if (a.logo) {
    f.push(`[${logoIdx}:v]scale=${Math.round(OUT_W * 0.1)}:-1[lg]`);
    f.push(`[${v}][lg]overlay=W-w-48:72[vl]`);
    v = "vl";
  }
  if (a.music) {
    f.push(`[${au}]asplit=2[voice][sc]`);
    f.push(`[${musicIdx}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=-18dB[mus]`);
    f.push(`[mus][sc]sidechaincompress=threshold=0.02:ratio=8:attack=20:release=400[duck]`);
    f.push(`[voice][duck]amix=inputs=2:duration=first:normalize=0[mix]`);
    au = "mix";
  }
  f.push(`[${au}]loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[aout]`);

  const total = outputDuration(a.plan);
  args.push(
    "-filter_complex", f.join(";"),
    "-map", `[${v}]`, "-map", "[aout]",
    "-t", total.toFixed(3),
    "-r", String(OUT_FPS),
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "160k",
    "-movflags", "+faststart",
    a.outPath,
  );
  await run("ffmpeg", args);
}
