"use client";
import * as tus from "tus-js-client";

/** Resumable upload to Supabase Storage (survives flaky phone connections). */
export function uploadResumable(opts: {
  bucket: string;
  path: string;
  file: File;
  accessToken: string;
  onProgress: (pct: number) => void;
}): Promise<void> {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  return new Promise((resolve, reject) => {
    const up = new tus.Upload(opts.file, {
      endpoint: `${base}/storage/v1/upload/resumable`,
      retryDelays: [0, 2000, 5000, 10000, 20000, 30000],
      headers: { authorization: `Bearer ${opts.accessToken}`, "x-upsert": "true" },
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      chunkSize: 6 * 1024 * 1024,
      metadata: {
        bucketName: opts.bucket,
        objectName: opts.path,
        contentType: opts.file.type || "video/mp4",
        cacheControl: "3600",
      },
      onError: (e) => reject(new Error("La subida se interrumpió. Revisa tu conexión e inténtalo otra vez.", { cause: e })),
      onProgress: (sent, total) => opts.onProgress(Math.round((sent / total) * 100)),
      onSuccess: () => resolve(),
    });
    up.findPreviousUploads().then((prev) => {
      if (prev.length) up.resumeFromPreviousUpload(prev[0]);
      up.start();
    });
  });
}

/** Reads a video's duration in the browser. */
export function readDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => {
      URL.revokeObjectURL(v.src);
      resolve(v.duration || 0);
    };
    v.onerror = () => resolve(0);
    v.src = URL.createObjectURL(file);
  });
}
