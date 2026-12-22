"use client";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { validateMusic } from "@/lib/validation";

interface Track { id: string; name: string; path: string; created_at: string }

export default function Musica() {
  const sb = supabaseBrowser();
  const [tracks, setTracks] = useState<Track[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [rights, setRights] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => sb.from("music_tracks").select("*").order("created_at", { ascending: false }).then(({ data }) => setTracks((data as Track[]) ?? []));
  useEffect(() => { load(); }, []);

  async function upload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return setMsg({ kind: "err", text: "Elige un archivo MP3." });
    const problem = validateMusic(file, rights);
    if (problem) return setMsg({ kind: "err", text: problem });
    setBusy(true);
    const { data: { user } } = await sb.auth.getUser();
    const path = `${user!.id}/${Date.now()}.mp3`;
    const up = await sb.storage.from("music").upload(path, file, { contentType: "audio/mpeg" });
    if (up.error) { setBusy(false); return setMsg({ kind: "err", text: "No pudimos subir la pista." }); }
    const { error } = await sb.from("music_tracks").insert({ name: file.name.replace(/\.mp3$/i, ""), path, rights_confirmed: true });
    setBusy(false);
    if (error) return setMsg({ kind: "err", text: "No pudimos guardar la pista." });
    setFile(null); setRights(false); setMsg({ kind: "ok", text: "Pista agregada." }); load();
  }
  async function remove(t: Track) {
    await sb.storage.from("music").remove([t.path]);
    await sb.from("music_tracks").delete().eq("id", t.id);
    load();
  }

  return (
    <>
      <div className="head">
        <div>
          <h1>Música</h1>
          <p>Sube las pistas que puedes usar en tus videos. El volumen baja solo cuando hablas.</p>
        </div>
      </div>
      <form className="card form" onSubmit={upload} style={{ maxWidth: 640, marginBottom: 24 }}>
        <label className="f">Archivo MP3<input className="i" type="file" accept="audio/mpeg,.mp3" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /><span>Máximo 20 MB.</span></label>
        <label className="check"><input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} />Tengo los derechos para usar esta pista en redes sociales (la compré, tiene licencia libre o es mía).</label>
        {msg && <div className={`alert ${msg.kind}`}>{msg.text}</div>}
        <div><button className="btn" disabled={busy}>{busy ? "Subiendo…" : "Agregar pista"}</button></div>
      </form>
      {!tracks.length ? (
        <div className="empty">Todavía no tienes pistas. Tus videos saldrán sin música de fondo.</div>
      ) : (
        <div className="card scroll">
          <table>
            <thead><tr><th>Pista</th><th>Agregada</th><th /></tr></thead>
            <tbody>
              {tracks.map((t) => (
                <tr key={t.id}>
                  <td><b>{t.name}</b></td>
                  <td className="muted">{new Date(t.created_at).toLocaleDateString("es")}</td>
                  <td style={{ textAlign: "right" }}><button className="btn line sm" onClick={() => remove(t)}>Eliminar</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
