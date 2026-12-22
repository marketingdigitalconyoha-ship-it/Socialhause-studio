export interface Word {
  w: string;
  s: number;
  e: number;
}
export interface Range {
  s: number;
  e: number;
}

const FILLERS = new Set(["eh", "ehh", "em", "emm", "mm", "mmm", "este", "pues", "bueno", "ah", "um"]);
const FILLER_GAP = 0.3;
const RETAKE_WINDOW = 8;
const RETAKE_MIN = 3;
const RETAKE_MAX = 6;

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9ñ]/g, "");

/** Parses ffmpeg `silencedetect` stderr. A silence that never ends runs to Infinity. */
export function parseSilences(stderr: string): Range[] {
  const out: Range[] = [];
  let open: number | null = null;
  for (const m of stderr.matchAll(/silence_(start|end): (-?[\d.]+)/g)) {
    const t = Math.max(0, parseFloat(m[2]));
    if (m[1] === "start") open = t;
    else if (open !== null) {
      out.push({ s: open, e: t });
      open = null;
    }
  }
  if (open !== null) out.push({ s: open, e: Infinity });
  return out;
}

export const hasSpeech = (words: Word[]): boolean => words.filter((w) => norm(w.w)).length >= 5;

function markRemoved(words: Word[]): boolean[] {
  const n = words.map((w) => norm(w.w));
  const removed = words.map(() => false);
  // standalone fillers ("eh", "o sea") surrounded by pauses
  for (let i = 0; i < words.length; i++) {
    let len = 0;
    if (FILLERS.has(n[i])) len = 1;
    else if (n[i] === "o" && n[i + 1] === "sea") len = 2;
    if (!len) continue;
    const before = i === 0 ? Infinity : words[i].s - words[i - 1].e;
    const after = i + len >= words.length ? Infinity : words[i + len].s - words[i + len - 1].e;
    if (before >= FILLER_GAP && after >= FILLER_GAP) for (let k = 0; k < len; k++) removed[i + k] = true;
  }
  // retakes: a phrase restarted shortly after keeps only the last take
  for (let i = 0; i < words.length; i++) {
    let cut = -1;
    for (let j = i + 1; j < words.length && words[j].s - words[i].s <= RETAKE_WINDOW; j++) {
      let len = 0;
      while (len < RETAKE_MAX && j + len < words.length && i + len < j && n[i + len] && n[i + len] === n[j + len]) len++;
      if (len >= RETAKE_MIN) cut = j;
    }
    if (cut > 0) for (let k = i; k < cut; k++) removed[k] = true;
  }
  return removed;
}

function subtract(ranges: Range[], holes: Range[]): Range[] {
  let cur = ranges;
  for (const h of holes) {
    const next: Range[] = [];
    for (const r of cur) {
      if (h.e <= r.s || h.s >= r.e) next.push(r);
      else {
        if (h.s > r.s) next.push({ s: r.s, e: h.s });
        if (h.e < r.e) next.push({ s: h.e, e: r.e });
      }
    }
    cur = next;
  }
  return cur;
}

/**
 * Ranges of the source to keep: speech without long silences, standalone fillers or abandoned retakes.
 */
export function keepRanges(
  words: Word[],
  silences: Range[],
  opts: { minGap?: number; pad?: number } = {},
): Range[] {
  const minGap = opts.minGap ?? 0.35;
  const pad = opts.pad ?? 0.08;
  const removed = markRemoved(words);
  const ranges: Range[] = [];
  let prevIdx = -2;
  words.forEach((w, i) => {
    if (removed[i] || !norm(w.w)) return;
    const s = Math.max(0, w.s - pad);
    const e = w.e + pad;
    const last = ranges[ranges.length - 1];
    if (last && prevIdx === i - 1 && s - last.e < minGap) last.e = Math.max(last.e, e);
    else ranges.push({ s, e });
    prevIdx = i;
  });
  const holes = silences
    .filter((x) => x.e - x.s >= minGap)
    .map((x) => ({ s: x.s + pad, e: x.e - pad }))
    .filter((x) => x.e > x.s);
  return subtract(ranges, holes).filter((r) => r.e - r.s >= 0.15);
}
