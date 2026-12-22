import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const STATUS: Record<string, [string, string]> = {
  borrador: ["Borrador", ""],
  procesando: ["Creando videos", "fuchsia"],
  listo: ["Listo", "ok"],
  error: ["Con error", "err"],
};

export default async function Biblioteca() {
  const sb = await supabaseServer();
  const { data: projects } = await sb
    .from("projects")
    .select("id,name,status,created_at,outputs(status,thumb_path,approach)")
    .order("created_at", { ascending: false });
  const list = projects ?? [];
  const paths = list.flatMap((p: any) => (p.outputs ?? []).filter((o: any) => o.thumb_path).sort((a: any, b: any) => a.approach - b.approach).slice(0, 3).map((o: any) => o.thumb_path));
  const signed = new Map<string, string>();
  if (paths.length) {
    const { data } = await sb.storage.from("outputs").createSignedUrls(paths, 3600);
    data?.forEach((d) => d.signedUrl && d.path && signed.set(d.path, d.signedUrl));
  }
  const fmt = new Intl.DateTimeFormat("es", { day: "numeric", month: "short", year: "numeric" });

  return (
    <>
      <div className="head">
        <div>
          <h1>Biblioteca</h1>
          <p>Todos tus proyectos y los videos que la IA creó a partir de ellos.</p>
        </div>
        <Link className="btn" href="/nuevo">+ Transformar videos</Link>
      </div>
      {!list.length ? (
        <div className="empty">
          <h3 style={{ color: "var(--ink)" }}>Tu estudio está listo</h3>
          <p>Sube de 1 a 6 videos y recibe 6 versiones editadas para Reels, TikTok y Shorts.</p>
          <p className="small">Antes, configura tu kit de marca para que los videos lleven tus colores y tu logo.</p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center" }}>
            <Link className="btn" href="/nuevo">Empezar</Link>
            <Link className="btn ghost" href="/marca">Kit de marca</Link>
          </div>
        </div>
      ) : (
        <div className="projects">
          {list.map((p: any) => {
            const outs = (p.outputs ?? []) as any[];
            const thumbs = outs.filter((o) => o.thumb_path).sort((a, b) => a.approach - b.approach).slice(0, 3);
            const approved = outs.filter((o) => o.status === "aprobado").length;
            const [label, tone] = STATUS[p.status] ?? [p.status, ""];
            return (
              <Link key={p.id} href={`/proyectos/${p.id}`} className="pcard">
                <div className="thumbs">
                  {[0, 1, 2].map((i) => (thumbs[i] && signed.get(thumbs[i].thumb_path) ? <img key={i} src={signed.get(thumbs[i].thumb_path)} alt="" /> : <div key={i} />))}
                </div>
                <div className="body">
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
                    <b>{p.name}</b>
                    <span className={`pill ${tone}`}>{label}</span>
                  </div>
                  <span className="small muted">
                    {fmt.format(new Date(p.created_at))} · {outs.length ? `${approved} de ${outs.length} aprobados` : "Sin videos todavía"}
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
