import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function Productos() {
  const sb = await supabaseServer();
  const { data } = await sb.from("products").select("id,name,price,currency,photos,campaigns(id)").order("created_at", { ascending: false });
  const list = (data ?? []) as any[];
  const firsts = list.map((p) => p.photos?.[0]).filter(Boolean);
  const urls = new Map<string, string>();
  if (firsts.length) {
    const { data: s } = await sb.storage.from("media").createSignedUrls(firsts, 3600);
    s?.forEach((x) => x.path && x.signedUrl && urls.set(x.path, x.signedUrl));
  }
  return (
    <>
      <div className="head">
        <div>
          <h1>Productos</h1>
          <p>Registra lo que vendes y la IA convierte cada producto en una campaña con reels, carruseles, historias y correos.</p>
        </div>
        <Link className="btn" href="/productos/nuevo">+ Nuevo producto</Link>
      </div>
      {!list.length ? (
        <div className="empty">
          <h3 style={{ color: "var(--ink)" }}>Agrega tu primer producto o servicio</h3>
          <p>Una mentoría, un curso, un producto físico o un paquete de UGC.</p>
          <Link className="btn" href="/productos/nuevo">Agregar producto</Link>
        </div>
      ) : (
        <div className="projects">
          {list.map((p) => (
            <Link key={p.id} href={`/productos/${p.id}`} className="pcard">
              <div style={{ aspectRatio: "16/10", background: "var(--gray)" }}>
                {p.photos?.[0] && urls.get(p.photos[0]) && <img src={urls.get(p.photos[0])} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />}
              </div>
              <div className="body">
                <b>{p.name}</b>
                <span className="small muted">
                  {p.price != null ? `${Number(p.price).toLocaleString("es")} ${p.currency}` : "Sin precio"} · {p.campaigns?.length ?? 0} campañas
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
