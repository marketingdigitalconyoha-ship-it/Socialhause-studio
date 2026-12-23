"use client";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";

type Link = { id: string; code: string; label: string; target_url: string; clicks: number; created_at: string };

export default function Enlaces() {
  const sb = supabaseBrowser();
  const [list, setList] = useState<Link[]>([]);
  const [label, setLabel] = useState("");
  const [url, setUrl] = useState("");
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState("");
  const [origin, setOrigin] = useState("");
  const load = async () => {
    const { data } = await sb.from("tracked_links").select("id,code,label,target_url,clicks,created_at").order("created_at", { ascending: false });
    setList((data as any) ?? []);
  };
  useEffect(() => {
    setOrigin(window.location.origin);
    load();
  }, []);
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    const target = url.trim();
    if (!/^https:\/\/\S+$/i.test(target)) return setErr("El destino debe empezar con https://");
    const { error } = await sb.from("tracked_links").insert({ label: label.trim().slice(0, 120), target_url: target });
    if (error) return setErr("No pudimos crear el enlace. Revisa la dirección.");
    setLabel(""); setUrl(""); load();
  };
  const remove = async (id: string) => {
    if (!confirm("¿Borrar este enlace? Quien lo tenga ya no podrá abrirlo.")) return;
    await sb.from("tracked_links").delete().eq("id", id);
    load();
  };
  const copy = async (code: string) => {
    await navigator.clipboard.writeText(`${origin}/l/${code}`).catch(() => {});
    setCopied(code);
    setTimeout(() => setCopied(""), 1500);
  };
  return (
    <>
      <div className="head">
        <div>
          <h1>Enlaces</h1>
          <p>Crea enlaces cortos para tu bio, historias y descripciones. Contamos los clics (sin guardar datos de quien hace clic) y, si el destino es Hotmart, la venta queda atribuida al enlace.</p>
        </div>
      </div>
      <form className="card form" onSubmit={add} style={{ display: "grid", gap: 12, gridTemplateColumns: "minmax(0,1fr) minmax(0,2fr) auto", alignItems: "end", marginBottom: 20 }}>
        <label className="f">Nombre<input className="i" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Bio de Instagram" maxLength={120} /></label>
        <label className="f">Destino<input className="i" type="url" required value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://pay.hotmart.com/..." /></label>
        <button className="btn" type="submit">Crear enlace</button>
        {err && <p className="alert err" style={{ gridColumn: "1 / -1", margin: 0 }} role="alert">{err}</p>}
      </form>
      {!list.length ? (
        <div className="empty"><h3 style={{ color: "var(--ink)" }}>Aún no tienes enlaces</h3><p>Crea uno para saber cuántas personas llegan a tu oferta desde cada publicación.</p></div>
      ) : (
        <div className="card" style={{ overflowX: "auto" }}>
          <table className="small" style={{ width: "100%", borderCollapse: "collapse", minWidth: 600 }}>
            <thead><tr className="muted" style={{ textAlign: "left" }}><th>Enlace</th><th>Destino</th><th style={{ textAlign: "right" }}>Clics</th><th /></tr></thead>
            <tbody>
              {list.map((l) => (
                <tr key={l.id} style={{ borderTop: "1px solid var(--line)" }}>
                  <td style={{ padding: "10px 8px 10px 0" }}><b>{l.label || "Sin nombre"}</b><br /><code>{origin.replace(/^https?:\/\//, "")}/l/{l.code}</code></td>
                  <td style={{ maxWidth: 280, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={l.target_url}>{l.target_url}</td>
                  <td style={{ textAlign: "right", fontWeight: 700 }}>{l.clicks.toLocaleString("es")}</td>
                  <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                    <button className="btn line sm" onClick={() => copy(l.code)}>{copied === l.code ? "✓ Copiado" : "Copiar"}</button>{" "}
                    <button className="btn line sm" onClick={() => remove(l.id)} aria-label={`Borrar ${l.label}`}>Borrar</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
