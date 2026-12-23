"use client";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";

type Sale = { id: string; transaction: string; status: string; product_name: string | null; amount: number | null; currency: string | null; occurred_at: string; tracked_links: { label: string; code: string } | null };
const STATUS: Record<string, [string, string]> = {
  approved: ["Aprobada", "ok"], completed: ["Completada", "ok"], refunded: ["Reembolsada", "err"], chargeback: ["Contracargo", "err"],
  canceled: ["Cancelada", "err"], dispute: ["En disputa", "err"], waiting_payment: ["Esperando pago", ""], delayed: ["Pago retrasado", ""], expired: ["Expirada", ""],
};
const fmt = (a: number | null, c: string | null) => (a == null ? "—" : new Intl.NumberFormat("es", { style: "currency", currency: c || "USD" }).format(a));

export default function Ventas() {
  const sb = supabaseBrowser();
  const [integ, setInteg] = useState<{ webhook_key: string; last_event_at: string | null } | null>(null);
  const [sales, setSales] = useState<Sale[]>([]);
  const [hottok, setHottok] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [origin, setOrigin] = useState("");
  const load = async () => {
    const [i, s] = await Promise.all([
      sb.from("sales_integrations").select("webhook_key,last_event_at").maybeSingle(),
      sb.from("sales").select("id,transaction,status,product_name,amount,currency,occurred_at,tracked_links(label,code)").order("occurred_at", { ascending: false }).limit(200),
    ]);
    setInteg((i.data as any) ?? null);
    setSales((s.data as any) ?? []);
  };
  useEffect(() => {
    setOrigin(window.location.origin);
    load();
  }, []);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const { error } = await sb.rpc("set_hotmart_hottok", { p_hottok: hottok });
    setMsg(error ? { ok: false, t: "Ese Hottok no parece válido." } : { ok: true, t: "Listo. Copia la URL de abajo en Hotmart." });
    if (!error) { setHottok(""); load(); }
  };
  const disconnect = async () => {
    if (!confirm("¿Desconectar Hotmart? Las ventas guardadas se conservan, pero no llegarán nuevas.")) return;
    await sb.from("sales_integrations").delete().neq("webhook_key", "");
    load();
  };
  const totals: Record<string, number> = {};
  for (const s of sales) if (["approved", "completed"].includes(s.status) && s.amount != null) totals[s.currency || "USD"] = (totals[s.currency || "USD"] ?? 0) + Number(s.amount);
  const hook = integ ? `${origin}/api/webhooks/hotmart/${integ.webhook_key}` : "";
  return (
    <>
      <div className="head">
        <div>
          <h1>Ventas</h1>
          <p>Conecta Hotmart para ver cada venta aquí y saber qué enlace la trajo. Solo guardamos el producto, el monto y el estado: nunca los datos de quien compra.</p>
        </div>
      </div>
      <section className="card" style={{ marginBottom: 20, display: "grid", gap: 12 }}>
        <h2 style={{ fontSize: 26 }}>Hotmart</h2>
        {integ ? (
          <>
            <p className="small" style={{ margin: 0 }}><span className="pill ok">Conectado</span> {integ.last_event_at ? `Último aviso recibido: ${new Date(integ.last_event_at).toLocaleString("es")}` : "Aún no recibimos avisos de Hotmart."}</p>
            <label className="f">URL para Hotmart (Herramientas → Webhook → Configuración, versión 2.0.0)
              <input className="i" readOnly value={hook} onFocus={(e) => e.currentTarget.select()} />
            </label>
            <p className="small muted" style={{ margin: 0 }}>Marca los eventos de compra (aprobada, completa, reembolsada, cancelada, contracargo). Esta URL es secreta: no la compartas.</p>
            <details><summary className="small" style={{ cursor: "pointer" }}>Cambiar Hottok o desconectar</summary>
              <form onSubmit={save} style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                <input className="i" style={{ flex: 1, minWidth: 220 }} type="password" autoComplete="off" value={hottok} onChange={(e) => setHottok(e.target.value)} placeholder="Nuevo Hottok" />
                <button className="btn line" type="submit" disabled={hottok.trim().length < 8}>Guardar</button>
                <button className="btn line" type="button" onClick={disconnect}>Desconectar</button>
              </form>
            </details>
          </>
        ) : (
          <form onSubmit={save} style={{ display: "grid", gap: 10 }}>
            <ol className="small" style={{ margin: 0, paddingLeft: 18 }}>
              <li>En Hotmart, entra a Herramientas → Webhook (API y notificaciones) y copia tu <b>Hottok</b>.</li>
              <li>Pégalo aquí y guarda. Te daremos una URL secreta.</li>
              <li>Crea en Hotmart un webhook con esa URL, versión 2.0.0, con los eventos de compra.</li>
            </ol>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <input className="i" style={{ flex: 1, minWidth: 220 }} type="password" autoComplete="off" value={hottok} onChange={(e) => setHottok(e.target.value)} placeholder="Tu Hottok de Hotmart" />
              <button className="btn" type="submit" disabled={hottok.trim().length < 8}>Conectar Hotmart</button>
            </div>
          </form>
        )}
        {msg && <p className={`alert ${msg.ok ? "ok" : "err"}`} style={{ margin: 0 }} role="status">{msg.t}</p>}
      </section>
      <div className="stats">
        <div className="stat"><span className="small muted">Ventas aprobadas</span><b>{sales.filter((s) => ["approved", "completed"].includes(s.status)).length}</b></div>
        <div className="stat"><span className="small muted">Ingresos</span><b style={{ fontSize: 28 }}>{Object.entries(totals).map(([c, v]) => fmt(v, c)).join(" · ") || "—"}</b></div>
        <div className="stat"><span className="small muted">Desde tus enlaces</span><b>{sales.filter((s) => s.tracked_links && ["approved", "completed"].includes(s.status)).length}</b></div>
      </div>
      {!sales.length ? (
        <div className="empty"><h3 style={{ color: "var(--ink)" }}>Aún no hay ventas registradas</h3><p>Cuando Hotmart nos avise de una compra, aparecerá aquí al instante.</p></div>
      ) : (
        <div className="card" style={{ overflowX: "auto" }}>
          <table className="small" style={{ width: "100%", borderCollapse: "collapse", minWidth: 600 }}>
            <thead><tr className="muted" style={{ textAlign: "left" }}><th>Fecha</th><th>Producto</th><th>Enlace</th><th>Estado</th><th style={{ textAlign: "right" }}>Monto</th></tr></thead>
            <tbody>
              {sales.map((s) => {
                const [t, cls] = STATUS[s.status] ?? [s.status, ""];
                return (
                  <tr key={s.id} style={{ borderTop: "1px solid var(--line)" }}>
                    <td style={{ padding: "10px 8px 10px 0" }}>{new Date(s.occurred_at).toLocaleDateString("es")}</td>
                    <td>{s.product_name ?? "—"}</td>
                    <td>{s.tracked_links ? s.tracked_links.label || `/l/${s.tracked_links.code}` : <span className="muted">Directa</span>}</td>
                    <td><span className={`pill ${cls}`}>{t}</span></td>
                    <td style={{ textAlign: "right", fontWeight: 600 }}>{fmt(s.amount == null ? null : Number(s.amount), s.currency)}</td>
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
