"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { GOALS, CAMPAIGN_DAYS } from "@sh/core/web";
import { supabaseBrowser } from "@/lib/supabase/client";
import { validateProduct, validatePhoto, CURRENCIES, MAX_PHOTOS, type ProductInput } from "@/lib/commerce";

interface Product extends ProductInput {
  id: string;
}
interface CampaignLite {
  id: string;
  name: string;
  goal: string;
  days: number;
  created_at: string;
}

const EMPTY: ProductInput = { name: "", price: null, currency: "USD", description: "", benefits: [], audience: "", buy_url: "", promotion: "", photos: [] };

export default function ProductForm({ product, campaigns }: { product: Product | null; campaigns: CampaignLite[] }) {
  const sb = supabaseBrowser();
  const router = useRouter();
  const [p, setP] = useState<ProductInput>(product ?? EMPTY);
  const [benefits, setBenefits] = useState((product?.benefits ?? []).join("\n"));
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [goal, setGoal] = useState<keyof typeof GOALS>("lanzamiento");
  const [days, setDays] = useState<number>(14);

  useEffect(() => {
    const need = p.photos.filter((x) => !urls[x]);
    if (need.length) sb.storage.from("media").createSignedUrls(need, 3600).then(({ data }) => {
      const n: Record<string, string> = {};
      data?.forEach((d) => d.path && d.signedUrl && (n[d.path] = d.signedUrl));
      setUrls((u) => ({ ...u, ...n }));
    });
  }, [p.photos]);

  const set = (k: keyof ProductInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setP({ ...p, [k]: k === "price" ? (e.target.value === "" ? null : Number(e.target.value)) : e.target.value });

  async function addPhotos(files: FileList | null) {
    if (!files) return;
    const list = [...files];
    if (p.photos.length + list.length > MAX_PHOTOS) return setMsg({ kind: "err", text: `Puedes subir hasta ${MAX_PHOTOS} fotos.` });
    for (const f of list) {
      const problem = validatePhoto(f);
      if (problem) return setMsg({ kind: "err", text: problem });
    }
    setBusy("Subiendo fotos…");
    const {
      data: { user },
    } = await sb.auth.getUser();
    const added: string[] = [];
    for (const f of list) {
      const path = `${user!.id}/products/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${f.type.split("/")[1].replace("jpeg", "jpg")}`;
      const { error } = await sb.storage.from("media").upload(path, f, { contentType: f.type });
      if (error) {
        setBusy(null);
        return setMsg({ kind: "err", text: "No pudimos subir una foto." });
      }
      added.push(path);
      setUrls((u) => ({ ...u, [path]: URL.createObjectURL(f) }));
    }
    setBusy(null);
    setP((x) => ({ ...x, photos: [...x.photos, ...added] }));
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const row = { ...p, name: p.name.trim(), benefits: benefits.split("\n").map((b) => b.trim()).filter(Boolean) };
    const problem = validateProduct(row);
    if (problem) return setMsg({ kind: "err", text: problem });
    setBusy("Guardando…");
    if (product) {
      const { error } = await sb.from("products").update({ ...row, updated_at: new Date().toISOString() }).eq("id", product.id);
      setBusy(null);
      setMsg(error ? { kind: "err", text: "No pudimos guardar." } : { kind: "ok", text: "Producto guardado." });
      router.refresh();
    } else {
      const { data, error } = await sb.from("products").insert(row).select("id").single();
      setBusy(null);
      if (error) return setMsg({ kind: "err", text: "No pudimos guardar el producto." });
      router.replace(`/productos/${data.id}`);
    }
  }

  async function createCampaign() {
    if (!product) return;
    setBusy("La IA está armando tu campaña… puede tardar hasta 1 minuto.");
    setMsg(null);
    const res = await fetch("/api/campaigns", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ productId: product.id, goal, days }) });
    const j = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) return setMsg({ kind: "err", text: j.error || "No pudimos crear la campaña." });
    router.push(`/campanas/${j.id}`);
  }

  async function remove() {
    if (!product) return;
    if (!window.confirm("¿Eliminar este producto y sus campañas? No se puede deshacer.")) return;
    await sb.from("products").delete().eq("id", product.id);
    if (p.photos.length) await sb.storage.from("media").remove(p.photos);
    router.replace("/productos");
  }

  return (
    <>
      <div className="head">
        <div>
          <Link href="/productos" className="small muted">← Productos</Link>
          <h1 style={{ marginTop: 8 }}>{product ? p.name || "Producto" : "Nuevo producto"}</h1>
        </div>
        {product && <button className="btn line sm" onClick={remove}>Eliminar</button>}
      </div>
      {(busy || msg) && <div className={`alert ${msg && !busy ? msg.kind : ""}`} style={{ marginBottom: 18 }}>{busy || msg?.text}</div>}

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1.3fr) minmax(0,1fr)", gap: 28, alignItems: "start" }} className="prod-grid">
        <form className="form" onSubmit={save}>
          <label className="f">Nombre<input className="i" value={p.name} maxLength={120} required onChange={set("name")} placeholder="Ej. Mentoría Mujer Magnética" /></label>
          <div className="grid2">
            <label className="f">Precio<input className="i" type="number" min={0} step="0.01" value={p.price ?? ""} onChange={set("price")} /></label>
            <label className="f">Moneda<select className="i" value={p.currency} onChange={set("currency")}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></label>
          </div>
          <label className="f">Descripción<textarea className="i" value={p.description} maxLength={2000} onChange={set("description")} /></label>
          <label className="f">Beneficios<textarea className="i" value={benefits} onChange={(e) => setBenefits(e.target.value)} placeholder={"Uno por línea\nEj. Claridad sobre tu marca personal"} /></label>
          <label className="f">Público objetivo<input className="i" value={p.audience} maxLength={400} onChange={set("audience")} /></label>
          <label className="f">Enlace de compra<input className="i" type="url" value={p.buy_url} onChange={set("buy_url")} placeholder="https://pay.hotmart.com/..." /></label>
          <label className="f">Promoción<input className="i" value={p.promotion} maxLength={300} onChange={set("promotion")} placeholder="Ej. 20% de descuento hasta el 31 de enero" /><span>La IA solo menciona promociones que escribas aquí.</span></label>
          <div className="f">Fotos ({p.photos.length}/{MAX_PHOTOS})
            <div className="photos">
              {p.photos.map((ph) => (
                <div className="ph" key={ph}>
                  {urls[ph] && <img src={urls[ph]} alt="" />}
                  <button type="button" aria-label="Quitar foto" onClick={() => setP({ ...p, photos: p.photos.filter((x) => x !== ph) })}>×</button>
                </div>
              ))}
              {p.photos.length < MAX_PHOTOS && (
                <label className="ph" style={{ display: "grid", placeItems: "center", cursor: "pointer", fontSize: 28 }}>
                  +<input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => { addPhotos(e.target.files); e.target.value = ""; }} />
                </label>
              )}
            </div>
            <span>JPG, PNG o WebP, máximo 5 MB cada una.</span>
          </div>
          <div><button className="btn" disabled={!!busy}>{product ? "Guardar cambios" : "Guardar producto"}</button></div>
        </form>

        {product ? (
          <div style={{ display: "grid", gap: 20 }}>
            <section className="card form">
              <h3>Crear campaña con IA</h3>
              <p className="small muted">Reels, carruseles, historias y correos, con una mezcla de contenido educativo, de conexión y de venta.</p>
              <div className="f">Objetivo
                <div className="tabs">{(Object.keys(GOALS) as (keyof typeof GOALS)[]).map((g) => <button key={g} type="button" aria-pressed={goal === g} onClick={() => setGoal(g)}>{GOALS[g]}</button>)}</div>
              </div>
              <div className="f">Duración
                <div className="tabs">{CAMPAIGN_DAYS.map((d) => <button key={d} type="button" aria-pressed={days === d} onClick={() => setDays(d)}>{d} días</button>)}</div>
              </div>
              <button className="btn" onClick={createCampaign} disabled={!!busy}>Crear campaña</button>
            </section>
            <section className="card form">
              <h3>Carrusel de beneficios</h3>
              <p className="small muted">Un carrusel listo para vender este producto, con sus fotos disponibles en el editor.</p>
              <Link className="btn ghost" href={`/carruseles/nuevo?product=${product.id}&style=comercial`}>Crear carrusel</Link>
            </section>
            <section className="card">
              <h3 style={{ marginBottom: 10 }}>Campañas</h3>
              {!campaigns.length ? <p className="small muted">Todavía no hay campañas para este producto.</p> : campaigns.map((c) => (
                <Link key={c.id} href={`/campanas/${c.id}`} className="row" style={{ display: "flex", justifyContent: "space-between", padding: "10px 0", borderTop: "1px solid var(--line)", textDecoration: "none" }}>
                  <span><b>{c.name}</b><br /><span className="small muted">{c.days} días · {new Date(c.created_at).toLocaleDateString("es")}</span></span>
                  <span className="pill fuchsia">Ver</span>
                </Link>
              ))}
            </section>
          </div>
        ) : (
          <div className="card small muted">Guarda el producto para crear campañas y carruseles.</div>
        )}
      </div>
      <style>{`@media(max-width:900px){.prod-grid{grid-template-columns:minmax(0,1fr)!important}}`}</style>
    </>
  );
}
