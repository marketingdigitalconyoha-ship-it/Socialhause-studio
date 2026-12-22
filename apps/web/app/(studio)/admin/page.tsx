import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { adminRedirect } from "@/lib/guards";

export const dynamic = "force-dynamic";

export default async function Admin() {
  const sb = await supabaseServer();
  const { data: isAdmin } = await sb.rpc("is_admin");
  const to = adminRedirect(!!isAdmin);
  if (to) redirect(to);
  const { data } = await sb.rpc("admin_usage");
  const rows = (data as any[]) ?? [];
  const minutes = rows.reduce((t, r) => t + Number(r.minutes_processed), 0);
  const gb = rows.reduce((t, r) => t + Number(r.bytes_stored), 0) / 1024 ** 3;
  const fmt = new Intl.DateTimeFormat("es", { day: "numeric", month: "short", year: "numeric" });
  return (
    <>
      <div className="head">
        <div>
          <h1>Administración</h1>
          <p>Uso de la plataforma por usuaria. Por privacidad, aquí no se ven videos ni transcripciones de nadie.</p>
        </div>
      </div>
      <div className="stats">
        <div className="stat"><span className="muted small">Usuarias</span><b>{rows.length}</b></div>
        <div className="stat"><span className="muted small">Minutos procesados</span><b>{minutes.toFixed(0)}</b></div>
        <div className="stat"><span className="muted small">Almacenamiento de videos</span><b>{gb.toFixed(2)} GB</b></div>
      </div>
      <div className="card scroll">
        <table>
          <thead><tr><th>Correo</th><th>Alta</th><th>Proyectos</th><th>Minutos</th><th>Último proceso</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.user_id}>
                <td>{r.email}</td>
                <td className="muted">{fmt.format(new Date(r.joined))}</td>
                <td>{r.projects}</td>
                <td>{Number(r.minutes_processed).toFixed(1)}</td>
                <td>
                  {r.last_job_status ? <span className={`pill ${r.last_job_status === "error" ? "err" : r.last_job_status === "done" ? "ok" : "fuchsia"}`}>{({ done: "Terminado", error: "Error", running: "En proceso", queued: "En cola" } as any)[r.last_job_status]}</span> : <span className="muted">—</span>}
                  {r.last_job_error && <div className="small muted">{r.last_job_error}</div>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
