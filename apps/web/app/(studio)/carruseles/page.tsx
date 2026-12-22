import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { SlidePreview } from "@/components/Slide";
import { styleById } from "@sh/core/web";

export const dynamic = "force-dynamic";

export default async function Carruseles() {
  const sb = await supabaseServer();
  const { data } = await sb.from("carousels").select("id,title,style,slides,theme,status,updated_at").order("updated_at", { ascending: false });
  const list = (data ?? []) as any[];
  return (
    <>
      <div className="head">
        <div>
          <h1>Carruseles</h1>
          <p>Carruseles de Instagram creados con IA a partir de un tema, tus videos o tus productos. Edítalos y descárgalos en PNG o PDF.</p>
        </div>
        <Link className="btn" href="/carruseles/nuevo">+ Nuevo carrusel</Link>
      </div>
      {!list.length ? (
        <div className="empty">
          <h3 style={{ color: "var(--ink)" }}>Todavía no tienes carruseles</h3>
          <p>Escribe un tema o elige uno de tus proyectos y la IA arma el carrusel completo.</p>
          <Link className="btn" href="/carruseles/nuevo">Crear el primero</Link>
        </div>
      ) : (
        <div className="cgrid">
          {list.map((c) => (
            <Link key={c.id} href={`/carruseles/${c.id}`} className="ccard">
              {c.slides?.[0] ? (
                <SlidePreview slide={{ ...c.slides[0], imageMode: "none" }} theme={c.theme} index={0} total={c.slides.length} width={200} />
              ) : (
                <div className="empty" style={{ aspectRatio: "4/5" }}>Vacío</div>
              )}
              <div className="meta">
                <b>{c.title}</b>
                <span className="small muted">
                  {styleById(c.style).label} · {c.slides?.length ?? 0} diapositivas {c.status === "aprobado" ? "· Aprobado" : ""}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
