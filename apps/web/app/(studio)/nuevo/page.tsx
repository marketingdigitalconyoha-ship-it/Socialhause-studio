"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { APPROACHES } from "@sh/core/web";
import { supabaseBrowser } from "@/lib/supabase/client";
import { uploadResumable, readDuration } from "@/lib/upload";
import { validateFiles, startWhenReady, MAX_FILES } from "@/lib/upload-rules";

interface Item {
  file: File;
  duration: number;
  pct: number;
  uploaded: boolean;
  sourceId?: string;
}

const mins = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
const size = (b: number) => (b > 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(1)} GB` : `${Math.round(b / 1024 ** 2)} MB`);

export default function Nuevo() {
  const sb = supabaseBrowser();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [music, setMusic] = useState<{ id: string; name: string }[]>([]);
  const [musicId, setMusicId] = useState("");
  const [projectId, setProjectId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [hasBrand, setHasBrand] = useState(true);

  useEffect(() => {
    sb.from("music_tracks").select("id,name").order("created_at").then(({ data }) => setMusic(data ?? []));
    sb.from("brand_kits").select("user_id").maybeSingle().then(({ data }) => setHasBrand(!!data));
  }, []);

  async function add(list: FileList | null) {
    if (!list || projectId) return;
    const incoming = await Promise.all([...list].map(async (file) => ({ file, duration: await readDuration(file), pct: 0, uploaded: false })));
    const next = [...items, ...incoming];
    setError(validateFiles(next.map((i) => ({ name: i.file.name, type: i.file.type, size: i.file.size, duration: i.duration }))));
    setItems(next.slice(0, MAX_FILES + 1));
  }
  const remove = (k: number) => {
    const next = items.filter((_, i) => i !== k);
    setItems(next);
    setError(next.length ? validateFiles(next.map((i) => ({ name: i.file.name, type: i.file.type, size: i.file.size, duration: i.duration }))) : null);
  };
  const patch = (k: number, p: Partial<Item>) => setItems((cur) => cur.map((it, i) => (i === k ? { ...it, ...p } : it)));

  async function create() {
    const problem = validateFiles(items.map((i) => ({ name: i.file.name, type: i.file.type, size: i.file.size, duration: i.duration })));
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      const {
        data: { session },
      } = await sb.auth.getSession();
      if (!session) throw new Error("Tu sesión expiró. Vuelve a entrar.");
      const uid = session.user.id;
      let pid = projectId;
      if (!pid) {
        const { data, error } = await sb
          .from("projects")
          .insert({ name: name.trim() || `Proyecto ${new Date().toLocaleDateString("es")}`, music_track_id: musicId || null })
          .select("id")
          .single();
        if (error) throw new Error("No pudimos crear el proyecto.");
        pid = data.id as string;
        setProjectId(pid);
      }
      const state = [...items];
      for (let k = 0; k < state.length; k++) {
        const it = state[k];
        if (it.uploaded) continue;
        const ext = (it.file.name.split(".").pop() || "mp4").toLowerCase();
        const path = `${uid}/${pid}/src-${k}.${ext}`;
        if (!it.sourceId) {
          const { data, error } = await sb
            .from("source_videos")
            .upsert({ project_id: pid, idx: k, path, filename: it.file.name, duration: Math.round(it.duration * 100) / 100, size_bytes: it.file.size, uploaded: false }, { onConflict: "project_id,idx" })
            .select("id")
            .single();
          if (error) throw new Error(`No pudimos registrar "${it.file.name}".`);
          it.sourceId = data.id;
          patch(k, { sourceId: data.id });
        }
        await uploadResumable({ bucket: "sources", path, file: it.file, accessToken: session.access_token, onProgress: (pct) => patch(k, { pct }) });
        const { error } = await sb.from("source_videos").update({ uploaded: true }).eq("id", it.sourceId);
        if (error) throw new Error(`No pudimos confirmar "${it.file.name}".`);
        it.uploaded = true;
        patch(k, { uploaded: true, pct: 100 });
      }
      const problemStart = await startWhenReady(state, async () => {
        const { error } = await sb.rpc("start_project", { p: pid });
        if (error) throw new Error(error.message);
      });
      if (problemStart) throw new Error(problemStart);
      router.push(`/proyectos/${pid}`);
    } catch (e: any) {
      setError(e?.message || "Algo falló. Intenta de nuevo.");
      setBusy(false);
    }
  }

  const uploading = busy && items.some((i) => !i.uploaded);
  return (
    <>
      <div className="head">
        <div>
          <h1>Transformar videos</h1>
          <p>Sube de 1 a 6 videos originales. La IA los escucha, quita silencios y errores, elige los mejores momentos y crea 6 videos nuevos.</p>
        </div>
      </div>

      {!hasBrand && (
        <div className="alert" style={{ marginBottom: 20 }}>
          Todavía no configuras tu kit de marca: los videos saldrán con colores por defecto. <Link href="/marca">Configúralo aquí</Link>.
        </div>
      )}

      <div className="form" style={{ maxWidth: 820 }}>
        <div className="grid2">
          <label className="f">
            Nombre del proyecto
            <input className="i" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej. Lanzamiento mentoría enero" disabled={!!projectId} />
          </label>
          <label className="f">
            Música de fondo
            <select className="i" value={musicId} onChange={(e) => setMusicId(e.target.value)} disabled={!!projectId}>
              <option value="">Sin música</option>
              {music.map((m) => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </select>
            <span>Solo pistas que subiste y de las que tienes derechos. <Link href="/musica">Agregar música</Link></span>
          </label>
        </div>

        <div
          className={`drop${over ? " on" : ""}`}
          role="button"
          tabIndex={0}
          onClick={() => input.current?.click()}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            add(e.dataTransfer.files);
          }}
          aria-disabled={!!projectId}
        >
          <b style={{ fontSize: 18 }}>Arrastra tus videos aquí o toca para elegirlos</b>
          <span className="small muted">MP4 o MOV · hasta 6 videos · máximo 10 minutos y 1 GB cada uno</span>
          <input ref={input} type="file" accept="video/mp4,video/quicktime,.mp4,.mov" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
        </div>

        {!!items.length && (
          <div className="files">
            {items.map((it, k) => (
              <div className="file" key={k}>
                <span className="n">{k + 1}</span>
                <div style={{ display: "grid", gap: 6 }}>
                  <b style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{it.file.name}</b>
                  <span className="small muted">{mins(it.duration)} · {size(it.file.size)}{it.uploaded ? " · subido" : ""}</span>
                  {(busy || it.pct > 0) && (
                    <div className="bar" aria-label={`Subida ${it.pct}%`}>
                      <i style={{ width: `${it.pct}%` }} />
                    </div>
                  )}
                </div>
                {!projectId ? (
                  <button className="btn line sm" onClick={() => remove(k)} aria-label={`Quitar ${it.file.name}`}>Quitar</button>
                ) : (
                  <span className="small muted">{it.pct}%</span>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="card" style={{ display: "grid", gap: 14 }}>
          <b>Vas a recibir estos 6 videos</b>
          <div className="approaches">
            {APPROACHES.map((a) => (
              <div key={a.id}>
                <b>{a.id}. {a.label}</b>
                {a.minSec}–{a.maxSec} s
              </div>
            ))}
          </div>
          <span className="small muted">Cada uno con subtítulos animados, gancho, CTA, tu marca y formato 9:16 para Reels, TikTok y Shorts.</span>
        </div>

        {error && <div className="alert err">{error}</div>}
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <button className="btn" onClick={create} disabled={busy || !items.length || !!validateFiles(items.map((i) => ({ name: i.file.name, type: i.file.type, size: i.file.size, duration: i.duration })))}>
            {uploading ? "Subiendo tus videos…" : busy ? "Empezando…" : projectId ? "Reintentar" : "Crear mis 6 videos"}
          </button>
          {uploading && <span className="small muted">No cierres esta página hasta que terminen de subirse.</span>}
        </div>
      </div>
    </>
  );
}
