import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function Avisos() {
  const sb = await supabaseServer();
  const { data } = await sb.from("notifications").select("id,kind,title,body,link,read_at,created_at").order("created_at", { ascending: false }).limit(100);
  await sb.rpc("mark_notifications_read");
  const list = (data as any[]) ?? [];
  return (
    <>
      <div className="head"><div><h1>Avisos</h1><p>Publicaciones realizadas y problemas que necesitan tu atención.</p></div></div>
      {!list.length ? (
        <div className="empty">No tienes avisos.</div>
      ) : (
        <div style={{ display: "grid", gap: 10 }}>
          {list.map((n) => (
            <div key={n.id} className="card" style={{ display: "grid", gap: 6, borderLeft: `4px solid ${n.kind === "error" ? "var(--err)" : n.kind === "publicada" ? "var(--ok)" : "var(--fuchsia)"}` }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                <b>{n.title}</b>
                <span className="small muted">{new Date(n.created_at).toLocaleString("es")}{!n.read_at ? " · Nuevo" : ""}</span>
              </div>
              {n.body && <p className="small">{n.body}</p>}
              {n.link && n.link.startsWith("/") && <Link className="small" href={n.link}>Ver publicación</Link>}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
