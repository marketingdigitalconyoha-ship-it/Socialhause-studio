import { redirect } from "next/navigation";
import { requireUser } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { signOut } from "../actions";

export const dynamic = "force-dynamic";

export default async function Conexiones({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { user } = await requireUser();
  if (!user) redirect("/login");
  const sp = await searchParams;

  const { data } = await supabaseAdmin()
    .from("connections")
    .select("platform,account_name,expires_at")
    .eq("user_id", user.id);
  const by = Object.fromEntries((data ?? []).map((c) => [c.platform, c]));

  const rows = [
    { key: "instagram", name: "Instagram", href: "/api/connect/instagram", note: "Reels y fotos. Tu cuenta debe ser de creador o de empresa." },
    { key: "facebook", name: "Facebook", href: "/api/connect/facebook", note: "Publica en tu página de Facebook." },
  ];

  return (
    <main className="wrap" style={{ maxWidth: 720 }}>
      <h1 style={{ fontSize: 32, marginBottom: 12 }}>Conexiones</h1>
      {sp.ok && <p className="okc">¡{sp.ok} conectado!</p>}
      {sp.error && <p className="err">No se pudo conectar: {sp.error}</p>}
      <div className="list">
        {rows.map((r) => {
          const c = by[r.key];
          return (
            <div key={r.key} className="item" style={{ gridTemplateColumns: "minmax(0,1fr) auto" }}>
              <div>
                <div className="ti">{r.name}</div>
                <div className="hint">{c ? `Conectado como ${c.account_name ?? "tu cuenta"}` : r.note}</div>
              </div>
              <a className={c ? "ghost" : "btn"} href={r.href}>{c ? "Reconectar" : "Conectar"}</a>
            </div>
          );
        })}
        {[
          ["TikTok", "Pendiente de la auditoría de TikTok. Mientras tanto te avisa a la hora con el video listo."],
          ["YouTube Shorts", "Pendiente de la verificación de Google. Mientras tanto te avisa a la hora con el video listo."],
        ].map(([n, t]) => (
          <div key={n} className="item" style={{ gridTemplateColumns: "minmax(0,1fr) auto" }}>
            <div><div className="ti">{n}</div><div className="hint">{t}</div></div>
            <span className="tag">Próximamente</span>
          </div>
        ))}
      </div>
      <form action={signOut} style={{ marginTop: 24 }}>
        <button className="ghost">Cerrar sesión ({user.email})</button>
      </form>
    </main>
  );
}
