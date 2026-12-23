import Link from "next/link";
import { summarize, MIN_POSTS_FOR_AI } from "@sh/core/web";
import { supabaseServer } from "@/lib/supabase/server";
import { loadAnalyticsInput } from "@/lib/analytics-deps";
import { RANGES, rangeDays } from "@/lib/analytics";
import Analytics from "@/components/Analytics";

export const dynamic = "force-dynamic";

export default async function Analitica({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  const days = rangeDays((await searchParams).d);
  const sb = await supabaseServer();
  const [input, accounts, report] = await Promise.all([
    loadAnalyticsInput(sb, days, new Date()),
    sb.from("social_accounts").select("platform,status,settings").neq("status", "desconectada"),
    sb.from("insights_reports").select("id,days,report,created_at").eq("days", days).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const s = summarize(input);
  const acc = (accounts.data ?? []) as any[];
  const statsIssues = acc.filter((a) => a.settings?.stats_error).map((a) => ({ platform: a.platform, error: String(a.settings.stats_error) }));
  return (
    <>
      <div className="head">
        <div>
          <h1>Analítica</h1>
          <p>Resultados reales de tus redes conectadas, tus enlaces y tus ventas. Las cifras se actualizan cada 6 horas.</p>
        </div>
        <nav className="seg" aria-label="Periodo" style={{ minWidth: 260 }}>
          {RANGES.map((r) => (
            <Link key={r} href={`/analitica?d=${r}`} className={r === days ? "on" : ""} aria-current={r === days ? "page" : undefined} style={{ flex: 1, textAlign: "center", padding: "10px 6px", fontSize: 14, background: r === days ? "var(--ink)" : "var(--white)", color: r === days ? "#fff" : "var(--ink)" }}>
              {r} días
            </Link>
          ))}
        </nav>
      </div>
      {!acc.length && (
        <div className="alert" style={{ marginBottom: 18 }}>
          Aún no conectas ninguna red. <Link href="/redes" style={{ fontWeight: 700 }}>Conecta tus cuentas</Link> para empezar a ver vistas, alcance y seguidores.
        </div>
      )}
      {process.env.STATS_SCOPES !== "1" && acc.length > 0 && (
        <div className="alert" style={{ marginBottom: 10 }}>
          Falta configuración: las estadísticas de redes se activan cuando cada app (Meta y TikTok) tiene aprobados los permisos de estadísticas y el servidor tiene <code>STATS_SCOPES=1</code>. Después, vuelve a conectar tus cuentas en Redes. Mientras tanto ves enlaces, ventas y lo creado en el estudio.
        </div>
      )}
      {statsIssues.map((i) => (
        <div key={i.platform} className="alert err" style={{ marginBottom: 10 }}>
          {i.error} <Link href="/redes" style={{ fontWeight: 700 }}>Ir a Redes</Link>
        </div>
      ))}
      <Analytics summary={s} days={days} minPosts={MIN_POSTS_FOR_AI} report={(report.data as any) ?? null} />
    </>
  );
}
