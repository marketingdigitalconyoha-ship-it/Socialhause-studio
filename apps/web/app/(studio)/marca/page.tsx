"use client";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { FONTS, validateBrand, type BrandInput } from "@/lib/validation";

const DEFAULT: BrandInput = { primary_color: "#e6007e", text_color: "#ffffff", font: "Montserrat", handle: "", tone: "", audience: "" };

export default function Marca() {
  const sb = supabaseBrowser();
  const [b, setB] = useState<BrandInput>(DEFAULT);
  const [logoPath, setLogoPath] = useState<string | null>(null);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [logo, setLogo] = useState<File | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    sb.from("brand_kits").select("*").maybeSingle().then(async ({ data }) => {
      if (!data) return;
      setB({ primary_color: data.primary_color, text_color: data.text_color, font: data.font, handle: data.handle, tone: data.tone, audience: data.audience });
      if (data.logo_path) {
        setLogoPath(data.logo_path);
        const { data: s } = await sb.storage.from("brand").createSignedUrl(data.logo_path, 3600);
        setLogoUrl(s?.signedUrl ?? null);
      }
    });
  }, []);
  const set = (k: keyof BrandInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setB({ ...b, [k]: e.target.value });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const problem = validateBrand(b, logo ?? undefined);
    if (problem) return setMsg({ kind: "err", text: problem });
    setBusy(true);
    setMsg(null);
    const {
      data: { user },
    } = await sb.auth.getUser();
    let path = logoPath;
    if (logo && user) {
      path = `${user.id}/logo-${Date.now()}.${logo.type === "image/svg+xml" ? "svg" : "png"}`;
      const { error } = await sb.storage.from("brand").upload(path, logo, { contentType: logo.type, upsert: true });
      if (error) {
        setBusy(false);
        return setMsg({ kind: "err", text: "No pudimos subir el logo." });
      }
    }
    const { error } = await sb.from("brand_kits").upsert({ ...b, logo_path: path, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    setBusy(false);
    if (error) return setMsg({ kind: "err", text: "No pudimos guardar tu marca." });
    setLogoPath(path);
    if (logo) setLogoUrl(URL.createObjectURL(logo));
    setLogo(null);
    setMsg({ kind: "ok", text: "Guardado. Tus próximos videos usarán esta marca." });
  }

  return (
    <>
      <div className="head">
        <div>
          <h1>Kit de marca</h1>
          <p>Los colores, la tipografía y el logo que llevarán tus videos, y el tono con el que la IA escribe ganchos y CTA.</p>
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,300px)", gap: 28, alignItems: "start" }} className="brand-grid">
        <form className="form" onSubmit={save}>
          <div className="grid2">
            <label className="f">Color principal<input className="i" type="color" value={b.primary_color} onChange={set("primary_color")} /><span>Palabra activa del subtítulo, gancho y CTA.</span></label>
            <label className="f">Color del texto<input className="i" type="color" value={b.text_color} onChange={set("text_color")} /></label>
          </div>
          <div className="grid2">
            <label className="f">
              Tipografía
              <select className="i" value={b.font} onChange={set("font")}>
                {FONTS.map((f) => <option key={f}>{f}</option>)}
              </select>
            </label>
            <label className="f">Tu usuario<input className="i" value={b.handle} maxLength={40} onChange={set("handle")} placeholder="@tumarca" /></label>
          </div>
          <label className="f">Tono de marca<textarea className="i" value={b.tone} maxLength={200} onChange={set("tone")} placeholder="Ej. Cercano, inspirador y directo. Hablo de tú." /></label>
          <label className="f">Público objetivo<textarea className="i" value={b.audience} maxLength={200} onChange={set("audience")} placeholder="Ej. Mujeres emprendedoras de 25 a 40 años que quieren vender online." /></label>
          <label className="f">
            Logo
            <input className="i" type="file" accept="image/png,image/svg+xml" onChange={(e) => setLogo(e.target.files?.[0] ?? null)} />
            <span>PNG con fondo transparente o SVG, máximo 2 MB. Va en la esquina superior derecha.</span>
          </label>
          {msg && <div className={`alert ${msg.kind}`}>{msg.text}</div>}
          <div><button className="btn" disabled={busy}>{busy ? "Guardando…" : "Guardar marca"}</button></div>
        </form>
        <div aria-label="Vista previa" style={{ aspectRatio: "9/16", background: "#1c1c1f", borderRadius: 22, position: "relative", overflow: "hidden", display: "grid", alignContent: "space-between", padding: 18 }}>
          <div style={{ display: "flex", justifyContent: "flex-end" }}>{logoUrl && <img src={logoUrl} alt="" style={{ width: "22%" }} />}</div>
          <div style={{ justifySelf: "center", background: b.primary_color, color: "#fff", fontFamily: b.font, fontWeight: 700, padding: "6px 12px", borderRadius: 6, textAlign: "center" }}>Esto nadie te lo dice</div>
          <div style={{ textAlign: "center", fontFamily: b.font, fontWeight: 800, fontSize: 22, color: b.text_color, textShadow: "0 2px 6px #000" }}>
            esto <span style={{ color: b.primary_color }}>NADIE</span> te
          </div>
          <div className="small" style={{ color: "#aaa", textAlign: "center" }}>{b.handle || "@tumarca"}</div>
        </div>
      </div>
      <style>{`@media(max-width:820px){.brand-grid{grid-template-columns:minmax(0,1fr)!important}.brand-grid>div:last-child{max-width:260px}}`}</style>
    </>
  );
}
