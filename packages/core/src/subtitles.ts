import type { Word } from "./transcript";

export interface BrandStyle {
  primary: string;
  text: string;
  font: string;
}

const W = 1080;
const H = 1920;
const CAPTION_Y = 1350;
const HOOK_Y = 420;
const HOOK_END = 2.5;
const CTA_SECONDS = 3;
const GROUP_MAX = 3;
const GROUP_GAP = 0.6;

/** "#RRGGBB" → "&H00BBGGRR" (ASS style colour). */
export function hexToAss(hex: string): string {
  const h = hex.replace("#", "").padEnd(6, "0").slice(0, 6).toUpperCase();
  return `&H00${h.slice(4, 6)}${h.slice(2, 4)}${h.slice(0, 2)}`;
}
const inline = (hex: string) => `\\c&H${hexToAss(hex).slice(4)}&`;

export const escapeAss = (s: string) => s.replace(/\\/g, "\\\\").replace(/\{/g, "\\{").replace(/\}/g, "\\}").replace(/\n/g, " ");

export function assTime(t: number): string {
  const cs = Math.max(0, Math.round(t * 100));
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  const c = cs % 100;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(c).padStart(2, "0")}`;
}

const normWord = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9ñ]/g, "");

function groups(words: Word[]): Word[][] {
  const out: Word[][] = [];
  let cur: Word[] = [];
  for (const w of words) {
    const prev = cur[cur.length - 1];
    if (cur.length >= GROUP_MAX || (prev && w.s - prev.e > GROUP_GAP) || (prev && /[.!?]$/.test(prev.w))) {
      out.push(cur);
      cur = [];
    }
    cur.push(w);
  }
  if (cur.length) out.push(cur);
  return out;
}

export function buildAss(input: {
  words: Word[];
  hook: string;
  cta: string;
  emphasis: string[];
  brand: BrandStyle;
  durationSec: number;
}): string {
  const { brand, durationSec } = input;
  const emph = new Set(input.emphasis.map(normWord));
  const text = hexToAss(brand.text);
  const primary = hexToAss(brand.primary);
  const font = brand.font.replace(/,/g, " ");
  const head = [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${W}`,
    `PlayResY: ${H}`,
    "WrapStyle: 0",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Caption,${font},78,${text},${text},&H00000000,&H64000000,1,0,0,0,100,100,0,0,1,5,2,2,80,80,${H - CAPTION_Y},1`,
    `Style: Hook,${font},70,&H00FFFFFF,&H00FFFFFF,&H00000000,${primary},1,0,0,0,100,100,0,0,3,18,0,8,90,90,${HOOK_Y},1`,
    `Style: Cta,${font},72,&H00FFFFFF,&H00FFFFFF,&H00000000,${primary},1,0,0,0,100,100,0,0,3,22,0,5,90,90,0,1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];
  const ev: string[] = [];
  const dlg = (s: number, e: number, style: string, t: string) =>
    ev.push(`Dialogue: 0,${assTime(s)},${assTime(e)},${style},,0,0,0,,${t}`);

  const ctaStart = Math.max(0, durationSec - CTA_SECONDS);
  for (const g of groups(input.words)) {
    g.forEach((w, i) => {
      const start = w.s;
      const end = i < g.length - 1 ? g[i + 1].s : w.e + 0.15;
      if (start >= ctaStart) return;
      const line = g
        .map((x, k) => {
          const label = escapeAss(emph.has(normWord(x.w)) ? x.w.toUpperCase() : x.w);
          return k === i ? `{${inline(brand.primary)}\\fscx108\\fscy108}${label}{\\r}` : label;
        })
        .join(" ");
      dlg(start, Math.min(end, ctaStart), "Caption", line);
    });
  }
  if (input.hook.trim()) dlg(0, Math.min(HOOK_END, durationSec), "Hook", `{\\fad(120,150)}${escapeAss(input.hook)}`);
  if (input.cta.trim()) dlg(ctaStart, durationSec, "Cta", `{\\fad(200,0)}${escapeAss(input.cta)}`);
  return head.concat(ev).join("\n") + "\n";
}
