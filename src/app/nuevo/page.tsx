"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { PLATFORMS, type PlatformKey } from "@/lib/platforms";

const pad = (n: number) => String(n).padStart(2, "0");
const todayLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const safeName = (n: string) => n.toLowerCase().replace(/[^a-z0-9.]+/g, "-").replace(/^-+|-+$/g, "").slice(-60) || "archivo";

export default function Nuevo() {
  const router = useRouter();
  const [plats, setPlats] = useState<PlatformKey[]>(["igr", "tt", "yt"]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [progress, setProgress] = useState("");

  const toggle = (k: PlatformKey) => setPlats((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]));

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErr("");
    const f = new FormData(e.currentTarget);
    const media = f.get("media") as File | null;
    const cover = f.get("cover") as File | null;
    if (!plats.length) return setErr("Elige al menos una red.");
    if (!media || !media.size) return setErr("Sube el video o la foto.");
    const kind: "video" | "image" = media.type.startsWith("image/") ? "image" : "video";
    const wrong = plats.filter((k) => !PLATFORMS[k].accepts.includes(kind));
    if (wrong.length) return setErr(`${wrong.map((k) => PLATFORMS[k].name).join(", ")} no acepta ${kind === "video" ? "videos" : "fotos"}.`);

    setBusy(true);
    try {
      const sb = supabaseBrowser();
      const { data: u } = await sb.auth.getUser();
      if (!u.user) return router.push("/login");
      const base = `${u.user.id}/${crypto.randomUUID()}`;

      setProgress("Subiendo archivo…");
      const mediaPath = `${base}-${safeName(media.name)}`;
      const up = await sb.storage.from("media").upload(mediaPath, media, { contentType: media.type });
      if (up.error) throw up.error;

      let coverPath: string | null = null;
      if (cover && cover.size) {
        setProgress("Subiendo portada…");
        coverPath = `${base}-cover-${safeName(cover.name)}`;
        const c = await sb.storage.from("media").upload(coverPath, cover, { contentType: cover.type });
        if (c.error) throw c.error;
      }

      const start = new Date(`${f.get("date")}T${f.get("time")}`);
      const gap = Number(f.get("gap")) * 60000;
      const rows = plats.map((platform, i) => ({
        user_id: u.user!.id,
        title: String(f.get("title")).trim(),
        platform,
        scheduled_at: new Date(start.getTime() + gap * i).toISOString(),
        pillar: String(f.get("pillar") || "").trim() || null,
        caption: String(f.get("caption") || ""),
        media_path: mediaPath,
        media_type: kind,
        cover_path: coverPath,
      }));
      setProgress("Guardando en la cola…");
      const ins = await sb.from("posts").insert(rows);
      if (ins.error) throw ins.error;
      router.push("/");
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Algo salió mal.");
    } finally {
      setBusy(false);
      setProgress("");
    }
  }

  return (
    <main className="wrap" style={{ maxWidth: 620 }}>
      <form className="card grid" onSubmit={submit}>
        <h1 style={{ fontSize: 30 }}>Nuevo post</h1>
        <label>Título<input id="title" name="title" required placeholder="Ej: D5 spin - mi rutina de mañana" /></label>
        <div>
          <p className="hint">Redes (se crea un post por cada una)</p>
          <div className="chips">
            {(Object.keys(PLATFORMS) as PlatformKey[]).map((k) => (
              <label key={k} className="chip">
                <input type="checkbox" checked={plats.includes(k)} onChange={() => toggle(k)} /> {PLATFORMS[k].name}
                {!PLATFORMS[k].auto && <span className="tag">aviso</span>}
              </label>
            ))}
          </div>
          <p className="hint" style={{ marginTop: 6 }}>Las marcadas con “aviso” no se publican solas todavía: a su hora te aparecen listas para subir.</p>
        </div>
        <div className="two">
          <label>Fecha<input id="date" name="date" type="date" required defaultValue={todayLocal()} /></label>
          <label>Hora<input id="time" name="time" type="time" required defaultValue="18:30" /></label>
        </div>
        <div className="two">
          <label>Escalonar cada
            <select id="gap" name="gap" defaultValue="10">
              <option value="0">0 min</option><option value="5">5 min</option><option value="10">10 min</option><option value="30">30 min</option>
            </select>
          </label>
          <label>Pilar<input id="pillar" name="pillar" placeholder="Comunidad" /></label>
        </div>
        <label>Video o foto<input id="media" name="media" type="file" accept="video/mp4,video/quicktime,image/jpeg,image/png" required /></label>
        <label>Portada (opcional)<input id="cover" name="cover" type="file" accept="image/jpeg,image/png" /></label>
        <label>Caption<textarea id="caption" name="caption" placeholder="Caption y hashtags" /></label>
        <button className="btn" disabled={busy}>{busy ? progress || "Guardando…" : "Agregar a la cola"}</button>
        {err && <p className="err">{err}</p>}
      </form>
    </main>
  );
}
