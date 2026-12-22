import { statSync, readFileSync, readdirSync, mkdtempSync } from "node:fs";
import { join, basename } from "node:path";
import { tmpdir } from "node:os";
import { run, type Word } from "@sh/core";
import { UserError } from "../errors";

export interface TranscribeOpts {
  apiKey?: string;
  fetchFn?: typeof fetch;
  maxBytes?: number;
  chunkSec?: number;
  workDir?: string;
  language?: string;
}

const MAX_BYTES = 24 * 1024 * 1024;
const CHUNK_SEC = 600;

/** Transcribes the audio of a video with word timestamps (OpenAI whisper-1). */
export async function transcribe(videoPath: string, o: TranscribeOpts = {}): Promise<Word[]> {
  const apiKey = o.apiKey ?? process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("Falta OPENAI_API_KEY");
  const fetchFn = o.fetchFn ?? fetch;
  const dir = mkdtempSync(join(o.workDir ?? tmpdir(), "audio-"));
  const audio = join(dir, "audio.mp3");
  await run("ffmpeg", ["-y", "-loglevel", "error", "-i", videoPath, "-vn", "-ac", "1", "-ar", "16000", "-b:a", "64k", audio]);

  let chunks: { path: string; offset: number }[] = [{ path: audio, offset: 0 }];
  const chunkSec = o.chunkSec ?? CHUNK_SEC;
  if (statSync(audio).size > (o.maxBytes ?? MAX_BYTES)) {
    await run("ffmpeg", ["-y", "-loglevel", "error", "-i", audio, "-f", "segment", "-segment_time", String(chunkSec), "-c", "copy", join(dir, "part-%03d.mp3")]);
    chunks = readdirSync(dir)
      .filter((f) => f.startsWith("part-"))
      .sort()
      .map((f, i) => ({ path: join(dir, f), offset: i * chunkSec }));
  }

  const words: Word[] = [];
  for (const c of chunks) {
    const form = new FormData();
    form.append("file", new Blob([readFileSync(c.path)], { type: "audio/mpeg" }), basename(c.path));
    form.append("model", "whisper-1");
    form.append("response_format", "verbose_json");
    form.append("timestamp_granularities[]", "word");
    if (o.language) form.append("language", o.language);
    const res = await fetchFn("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
    });
    if (!res.ok) {
      const t = await res.text();
      throw new UserError(res.status === 429 ? "El servicio de transcripción está saturado. Intenta en unos minutos." : `No pudimos transcribir el audio (${res.status}). ${t.slice(0, 120)}`);
    }
    const j: any = await res.json();
    for (const w of j.words ?? []) words.push({ w: String(w.word).trim(), s: +(w.start + c.offset).toFixed(3), e: +(w.end + c.offset).toFixed(3) });
  }
  return words;
}
