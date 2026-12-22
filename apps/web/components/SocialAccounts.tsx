"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { PLATFORMS } from "@sh/core/web";
import { supabaseBrowser } from "@/lib/supabase/client";

const INFO: Record<string, { what: string; limit: string }> = {
  Instagram: { what: "Reels, carruseles, historias y posts en tu cuenta profesional (empresa o creadora).", limit: "Funciona con cuentas de prueba hasta que Meta apruebe la app." },
  Facebook: { what: "Reels, publicaciones con fotos, carruseles e historias en tu página.", limit: "Necesita una página de Facebook. Funciona con cuentas de prueba hasta que Meta apruebe la app." },
  TikTok: { what: "Videos publicados directo en tu perfil.", limit: "Hasta que TikTok audite la app, solo publica en cuentas privadas y como \"solo yo\"." },
  YouTube: { what: "Shorts subidos a tu canal.", limit: "Hasta que Google audite el proyecto, los videos quedan privados." },
  Pinterest: { what: "Pines de imagen y pines carrusel en el tablero que elijas.", limit: "Con acceso de prueba Pinterest no crea pines: hace falta el acceso estándar." },
};
const STATUS: Record<string, [string, string]> = { pendiente: ["En cola", ""], publicando: ["Publicando", "fuchsia"], publicada: ["Publicada", "ok"], error: ["Error", "err"], omitida: ["Omitida", ""] };

interface Account { id: string; platform: string; status: string; name: string; handle: string; avatar_url: string | null; settings: any; last_error: string | null }

export default function SocialAccounts(props: { accounts: Account[]; publications: any[]; configured: Record<string, boolean>; ok: string | null; error: string | null }) {
  const sb = supabaseBrowser();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ kind: string; text: string } | null>(props.ok ? { kind: "ok", text: `${props.ok} quedó conectada.` } : props.error ? { kind: "err", text: props.error } : null);

  async function disconnect(p: string) {
    if (!window.confirm(`¿Desconectar ${p}? Las publicaciones programadas para ${p} no saldrán hasta que la vuelvas a conectar.`)) return;
    setBusy(p);
    const r = await fetch(`/api/social/${p.toLowerCase()}/disconnect`, { method: "POST" });
    setBusy(null);
    setMsg(r.ok ? { kind: "ok", text: `${p} quedó desconectada.` } : { kind: "err", text: "No pudimos desconectarla." });
    router.refresh();
  }
  async function setBoard(acc: Account, board_id: string) {
    await sb.from("social_accounts").update({ settings: { ...acc.settings, board_id }, updated_at: new Date().toISOString() }).eq("id", acc.id);
    router.refresh();
  }
  async function reloadBoards(acc: Account) {
    setBusy("Pinterest");
    const r = await fetch("/api/social/pinterest/boards");
    const j = await r.json().catch(() => ({}));
    setBusy(null);
    if (!r.ok) return setMsg({ kind: "err", text: j.error || "No pudimos leer tus tableros." });
    await sb.from("social_accounts").update({ settings: { ...acc.settings, boards: j.boards, board_id: acc.settings?.board_id ?? j.boards?.[0]?.id ?? null }, updated_at: new Date().toISOString() }).eq("id", acc.id);
    router.refresh();
  }
  async function retry(id: string) {
    const { error } = await sb.rpc("retry_publication", { p: id });
    setMsg(error ? { kind: "err", text: "No pudimos reintentar." } : { kind: "ok", text: "Lo intentaremos de nuevo en menos de un minuto." });
    router.refresh();
  }

  return (
    <>
      <div className="head">
        <div>
          <h1>Redes</h1>
          <p>Conecta tus cuentas con el inicio de sesión oficial de cada red. Solo se publica lo que programes y autorices.</p>
        </div>
      </div>
      {msg && <div className={`alert ${msg.kind}`} style={{ marginBottom: 18 }}>{msg.text}</div>}
      <div className="cgrid" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(280px,1fr))", marginBottom: 34 }}>
        {PLATFORMS.map((p) => {
          const a = props.accounts.find((x) => x.platform === p && x.status !== "desconectada");
          return (
            <section key={p} className="card form" style={{ alignContent: "start" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                <h3>{p}</h3>
                {a ? <span className={`pill ${a.status === "conectada" ? "ok" : "err"}`}>{a.status === "conectada" ? "Conectada" : "Reconectar"}</span> : <span className="pill">Sin conectar</span>}
              </div>
              {a && (
                <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                  {a.avatar_url && <img src={a.avatar_url} alt="" style={{ width: 40, height: 40, borderRadius: "50%", objectFit: "cover" }} />}
                  <div><b>{a.name || a.handle}</b><div className="small muted">{a.handle}</div></div>
                </div>
              )}
              {a?.status === "reconectar" && <div className="alert err small">{a.last_error || "La sesión venció."} Vuelve a conectar para seguir publicando.</div>}
              <p className="small">{INFO[p].what}</p>
              <p className="small muted">{INFO[p].limit}</p>
              {p === "Pinterest" && a && (
                <label className="f">Tablero
                  <select className="i" value={a.settings?.board_id ?? ""} onChange={(e) => setBoard(a, e.target.value)}>
                    {(a.settings?.boards ?? []).map((b: any) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                  <button type="button" className="btn line sm" style={{ width: "fit-content" }} onClick={() => reloadBoards(a)} disabled={busy === "Pinterest"}>Actualizar tableros</button>
                </label>
              )}
              {!props.configured[p] ? (
                <span className="small muted">Pendiente de configurar en el servidor (ver la guía de despliegue).</span>
              ) : (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <a className={`btn ${a ? "ghost" : ""} sm`} href={`/api/social/${p.toLowerCase()}/connect`}>{a ? "Reconectar" : "Conectar"}</a>
                  {a && <button className="btn line sm" onClick={() => disconnect(p)} disabled={busy === p}>Desconectar</button>}
                </div>
              )}
            </section>
          );
        })}
      </div>

      <h2 style={{ marginBottom: 12 }}>Historial de publicaciones</h2>
      {!props.publications.length ? (
        <div className="empty">Todavía no hay publicaciones automáticas. Programa una en el Calendario y autorízala.</div>
      ) : (
        <div className="card scroll">
          <table className="stack">
            <thead><tr><th>Publicación</th><th>Red</th><th>Estado</th><th>Detalle</th><th /></tr></thead>
            <tbody>
              {props.publications.map((x) => {
                const [label, tone] = STATUS[x.status] ?? [x.status, ""];
                return (
                  <tr key={x.id}>
                    <td><b>{x.posts?.title ?? "—"}</b><div className="small muted">{new Date(x.published_at ?? x.created_at).toLocaleString("es")}</div></td>
                    <td>{x.platform}</td>
                    <td><span className={`pill ${tone}`}>{label}</span></td>
                    <td className="small">{x.permalink && /^https:\/\//.test(x.permalink) ? <a href={x.permalink} target="_blank" rel="noreferrer">Ver en {x.platform}</a> : null} {x.error && <span className={x.status === "error" ? "" : "muted"}>{x.error}</span>}</td>
                    <td>{x.status === "error" && <button className="btn line sm" onClick={() => retry(x.id)}>Reintentar</button>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
