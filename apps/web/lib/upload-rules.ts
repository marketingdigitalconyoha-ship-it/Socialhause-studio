export const MAX_FILES = 6;
export const MAX_BYTES = 1024 ** 3;
export const MAX_SECONDS = 600;

export interface FileMeta {
  name: string;
  type: string;
  size: number;
  duration: number;
}

export function validateFiles(files: FileMeta[]): string | null {
  if (!files.length) return "Elige al menos un video.";
  if (files.length > MAX_FILES) return `Puedes subir hasta ${MAX_FILES} videos por proyecto.`;
  for (const f of files) {
    const okType = ["video/mp4", "video/quicktime"].includes(f.type) || /\.(mp4|mov)$/i.test(f.name);
    if (!okType) return `"${f.name}" no es MP4 o MOV.`;
    if (f.size > MAX_BYTES) return `"${f.name}" pesa más de 1 GB.`;
    if (!(f.duration > 0)) return `No pudimos leer la duración de "${f.name}".`;
    if (f.duration > MAX_SECONDS) return `"${f.name}" dura más de 10 minutos.`;
  }
  return null;
}

/** Starts processing only when every source is confirmed in storage. */
export async function startWhenReady(sources: { uploaded: boolean }[], start: () => Promise<unknown>): Promise<string | null> {
  if (!sources.length) return "Elige al menos un video.";
  if (sources.some((s) => !s.uploaded)) return "Todavía hay videos subiéndose. Espera a que terminen.";
  await start();
  return null;
}
