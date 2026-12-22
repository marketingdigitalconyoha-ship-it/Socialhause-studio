import { describe, it, expect, beforeAll } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { probe, renderOutput, measureLoudness, buildAss, type EditPlan } from "../src/index";

const dir = mkdtempSync(join(tmpdir(), "sh-render-"));
const ff = (args: string[]) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...args]);
const src = (name: string, size: string, fps: number, rotate?: number) => {
  const raw = join(dir, `raw-${name}.mp4`);
  ff(["-f", "lavfi", "-i", `testsrc2=s=${size}:r=${fps}:d=6`, "-f", "lavfi", "-i", "sine=f=330:d=6:sample_rate=48000",
    "-shortest", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", raw]);
  if (rotate === undefined) return raw;
  const out = join(dir, `${name}.mp4`);
  ff(["-display_rotation", String(rotate), "-i", raw, "-c", "copy", out]);
  return out;
};

let land: string, rot: string, square: string, silent: string;
beforeAll(() => {
  land = src("land", "1920x1080", 30);
  rot = src("rot", "1280x720", 30, 90);
  square = src("square", "1080x1080", 25);
  silent = join(dir, "silent.mp4");
  ff(["-f", "lavfi", "-i", "testsrc2=s=640x360:r=24:d=4", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", silent]);
}, 60000);

const plan: EditPlan = {
  approach: 3,
  hook: "Tres consejos",
  cta: "Guárdalo",
  emphasis: [],
  segments: [
    { source: 0, start: 0.5, end: 2.5 },
    { source: 1, start: 1, end: 3, zoom: true },
    { source: 2, start: 2, end: 4 },
    { source: 3, start: 0, end: 2 },
  ],
};

describe("probe", () => {
  it("reports display size after rotation", async () => {
    const p = await probe(rot);
    expect(Math.abs(p.rotation)).toBe(90);
    expect([p.width, p.height]).toEqual([720, 1280]);
    expect(p.hasAudio).toBe(true);
  });
  it("detects missing audio", async () => expect((await probe(silent)).hasAudio).toBe(false));
});

describe("renderOutput", () => {
  it("renders mixed sources to 1080x1920 30fps at -14 LUFS", async () => {
    const assPath = join(dir, "subs.ass");
    const expected = 8 - 3 * 0.15;
    writeFileSync(assPath, buildAss({ words: [{ w: "hola", s: 0.2, e: 0.8 }], hook: plan.hook, cta: plan.cta, emphasis: [], brand: { primary: "#e6007e", text: "#ffffff", font: "DejaVu Sans" }, durationSec: expected }));
    const logo = join(dir, "logo.png");
    ff(["-f", "lavfi", "-i", "color=c=0xe6007e:s=200x200", "-frames:v", "1", logo]);
    const music = join(dir, "music.mp3");
    ff(["-f", "lavfi", "-i", "sine=f=220:d=3", music]);
    const out = join(dir, "out.mp4");
    await renderOutput({ plan, sources: [land, rot, square, silent], assPath, logo, music, outPath: out });
    const p = await probe(out);
    expect([p.width, p.height]).toEqual([1080, 1920]);
    expect(Math.round(p.fps)).toBe(30);
    expect(Math.abs(p.duration - expected)).toBeLessThan(0.3);
    const lufs = await measureLoudness(out);
    expect(lufs).toBeGreaterThan(-15);
    expect(lufs).toBeLessThan(-13);
  }, 120000);
});
