"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { FORMAT_LABEL, PLATFORMS, STATUSES, STATUS_LABEL, addDays, slotsFor, utcToZoned, zonedToUtc, type Format, type Status } from "@sh/core/web";
import { supabaseBrowser } from "@/lib/supabase/client";
import { dropPatch, monthGrid, weekDays } from "@/lib/calendar";
import PostDrawer, { EMPTY_POST, type Post } from "./PostDrawer";

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DOW = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const SHORT: Record<string, string> = { Instagram: "IG", TikTok: "TT", Facebook: "FB", YouTube: "YT", Pinterest: "PI" };
const COLS = "id,title,platforms,format,status,type,scheduled_at,published_at,caption,hashtags,notes,output_id,carousel_id,campaign_id,campaign_day,publish_consent_at,platform_options,media,consent_snapshot";

interface Settings { timezone: string; slots: Record<string, string[]>; max_per_day: number }

export default function Calendar({ initialSettings }: { initialSettings: Settings }) {
  const sb = supabaseBrowser();
  const [settings, setSettings] = useState<Settings>(initialSettings);
  const tz = settings.timezone;
  const today = utcToZoned(new Date(), tz).date;
  const [view, setView] = useState<"mes" | "semana">("mes");
  const [anchor, setAnchor] = useState(today);
  const [posts, setPosts] = useState<Post[]>([]);
  const [unscheduled, setUnscheduled] = useState<Post[]>([]);
  const [plat, setPlat] = useState<string>("todas");
  const [stat, setStat] = useState<string>("todos");
  const [open, setOpen] = useState<Post | (Omit<Post, "id"> & { id?: undefined }) | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "err" | ""; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);

  const days = useMemo(() => {
    if (view === "semana") return [weekDays(anchor)];
    const [y, m] = anchor.split("-").map(Number);
    return monthGrid(y, m - 1);
  }, [view, anchor]);
  const first = days[0][0];
  const last = days[days.length - 1][6];

  const load = useCallback(async () => {
    const from = zonedToUtc(first, "00:00", tz).toISOString();
    const to = zonedToUtc(addDays(last, 1), "00:00", tz).toISOString();
    const [a, b] = await Promise.all([
      sb.from("posts").select(COLS).gte("scheduled_at", from).lt("scheduled_at", to).order("scheduled_at"),
      sb.from("posts").select(COLS).or(`scheduled_at.is.null,status.eq.pendiente_aprobacion,and(status.eq.programada,scheduled_at.lt.${new Date().toISOString()})`).neq("status", "publicada").order("created_at").limit(200),
    ]);
    setPosts((a.data as Post[]) ?? []);
    setUnscheduled((b.data as Post[]) ?? []);
  }, [first, last, tz]);
  useEffect(() => {
    load();
  }, [load]);

  const visible = (p: Post) => (plat === "todas" || p.platforms.includes(plat)) && (stat === "todos" || p.status === stat);
  const byDay = useMemo(() => {
    const m = new Map<string, Post[]>();
    for (const p of posts.filter(visible)) {
      const d = utcToZoned(new Date(p.scheduled_at!), tz).date;
      m.set(d, [...(m.get(d) ?? []), p]);
    }
    return m;
  }, [posts, plat, stat, tz]);

  async function savePost(patch: Partial<Post>, id?: string): Promise<string | null> {
    const q = id ? sb.from("posts").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id) : sb.from("posts").insert(patch);
    const { error } = await q;
    if (error) return /aprobada/.test(error.message) ? "La publicación tiene que estar aprobada antes de programarla." : "No pudimos guardar. Revisa los datos.";
    await load();
    return null;
  }
  async function deletePost(id: string) {
    await sb.from("posts").delete().eq("id", id);
    await load();
  }

  async function dropOn(day: string) {
    const id = drag;
    setDrag(null);
    if (!id) return;
    const p = [...posts, ...unscheduled].find((x) => x.id === id);
    if (!p) return;
    const keep = p.scheduled_at ? utcToZoned(new Date(p.scheduled_at), tz).time : slotsFor(settings.slots, p.platforms[0])[0];
    let at = zonedToUtc(day, keep, tz);
    if (at.getTime() <= Date.now()) {
      const later = slotsFor(settings.slots, p.platforms[0]).map((t) => zonedToUtc(day, t, tz)).find((d) => d.getTime() > Date.now());
      if (!later) return setMsg({ kind: "err", text: "No puedes programar en una fecha u hora que ya pasó." });
      at = later;
    }
    const e = await savePost(dropPatch(p, at.toISOString()), id);
    setMsg(e ? { kind: "err", text: e } : { kind: "ok", text: `Movida al ${Number(day.slice(8))} de ${MONTHS[Number(day.slice(5, 7)) - 1]} a las ${utcToZoned(at, tz).time}.` });
  }

  async function organizeRange() {
    const from = first < today ? today : first;
    if (from > last) return setMsg({ kind: "err", text: "Este periodo ya pasó. Ve a una semana o mes futuro." });
    setBusy(true);
    setMsg(null);
    const res = await fetch("/api/calendar/organize", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ from, to: last }) });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setMsg({ kind: "err", text: j.error || "No pudimos organizar." });
    await load();
    if (!j.placed && !j.unplaced) return setMsg({ kind: "", text: "No hay publicaciones sin fecha para organizar." });
    setMsg({
      kind: j.unplaced ? "" : "ok",
      text: `Agendé ${j.placed} ${j.placed === 1 ? "publicación" : "publicaciones"}.${j.unplaced ? ` ${j.unplaced} no cupieron en este periodo: siguen en Pendientes (prueba con el mes siguiente o sube el máximo por día).` : ""} Las aprobadas quedaron como Programadas.`,
    });
  }

  const step = (n: number) => {
    if (view === "semana") return setAnchor(addDays(anchor, 7 * n));
    const [y, m] = anchor.split("-").map(Number);
    const d = new Date(Date.UTC(y, m - 1 + n, 1));
    setAnchor(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`);
  };
  const [ay, am] = anchor.split("-").map(Number);
  const title = view === "mes" ? `${MONTHS[am - 1]} ${ay}` : `${Number(first.slice(8))} ${MONTHS[Number(first.slice(5, 7)) - 1].slice(0, 3)} – ${Number(last.slice(8))} ${MONTHS[Number(last.slice(5, 7)) - 1].slice(0, 3)}`;
  const now = Date.now();
  const late = unscheduled.filter((p) => p.status === "programada" && p.scheduled_at && new Date(p.scheduled_at).getTime() < now);
  const noDate = unscheduled.filter((p) => !p.scheduled_at);
  const pending = unscheduled.filter((p) => p.status === "pendiente_aprobacion" && p.scheduled_at);

  const Chip = ({ p }: { p: Post }) => (
    <button
      className={`chip s-${p.status}`}
      draggable
      onDragStart={() => setDrag(p.id)}
      onDragEnd={() => setDrag(null)}
      onClick={() => setOpen(p)}
      title={`${p.title} · ${STATUS_LABEL[p.status as Status]}`}
    >
      <span className="t">{p.scheduled_at ? utcToZoned(new Date(p.scheduled_at), tz).time : ""}</span>
      <span className="n">{p.title}</span>
      <span className="m">{p.platforms.map((x) => SHORT[x]).join(" ")} · {FORMAT_LABEL[p.format as Format]}{p.status === "programada" ? (p.publish_consent_at ? " · automática" : " · recordatorio") : ""}</span>
    </button>
  );

  return (
    <>
      <div className="head">
        <div>
          <h1>Calendario</h1>
          <p>Arrastra para mover. La agenda inteligente reparte lo que no tiene fecha en tus mejores horarios.</p>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button className="btn ghost" onClick={() => setShowSettings(true)}>Horarios</button>
          <button className="btn dark" onClick={() => setOpen({ ...EMPTY_POST })}>+ Publicación</button>
          <button className="btn" onClick={organizeRange} disabled={busy}>{busy ? "Organizando…" : "Organizar con la agenda inteligente"}</button>
        </div>
      </div>
      {msg && <div className={`alert ${msg.kind}`} style={{ marginBottom: 16 }} aria-live="polite">{msg.text}</div>}

      <div className="cal-bar">
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <button className="btn line sm" onClick={() => step(-1)} aria-label="Anterior">←</button>
          <button className="btn line sm" onClick={() => setAnchor(today)}>Hoy</button>
          <button className="btn line sm" onClick={() => step(1)} aria-label="Siguiente">→</button>
          <h2 style={{ textTransform: "capitalize", marginLeft: 6 }}>{title}</h2>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <div className="seg" style={{ width: 200 }}>
            <button className={view === "mes" ? "on" : ""} onClick={() => setView("mes")}>Mes</button>
            <button className={view === "semana" ? "on" : ""} onClick={() => setView("semana")}>Semana</button>
          </div>
          <select className="i" style={{ width: "auto", minHeight: 42 }} value={plat} onChange={(e) => setPlat(e.target.value)} aria-label="Filtrar por red">
            <option value="todas">Todas las redes</option>
            {PLATFORMS.map((p) => <option key={p}>{p}</option>)}
          </select>
          <select className="i" style={{ width: "auto", minHeight: 42 }} value={stat} onChange={(e) => setStat(e.target.value)} aria-label="Filtrar por estado">
            <option value="todos">Todos los estados</option>
            {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
        </div>
      </div>

      <div className="cal-wrap">
        <div className={`cal ${view}`}>
          {DOW.map((d) => <div key={d} className="dow">{d}</div>)}
          {days.flat().map((d) => {
            const list = (byDay.get(d) ?? []).sort((a, b) => a.scheduled_at!.localeCompare(b.scheduled_at!));
            const out = view === "mes" && Number(d.slice(5, 7)) !== am;
            return (
              <div
                key={d}
                className={`day-cell${d === today ? " today" : ""}${out ? " off" : ""}${d < today ? " past" : ""}${drag ? " droppable" : ""}`}
                onDragOver={(e) => { if (drag && d >= today) e.preventDefault(); }}
                onDrop={(e) => { e.preventDefault(); dropOn(d); }}
              >
                <span className="dn">{Number(d.slice(8))}</span>
                {list.slice(0, view === "mes" ? 4 : 50).map((p) => <Chip key={p.id} p={p} />)}
                {view === "mes" && list.length > 4 && <button className="more" onClick={() => { setView("semana"); setAnchor(d); }}>+{list.length - 4} más</button>}
              </div>
            );
          })}
        </div>

        <aside className="pend" aria-label="Pendientes">
          <h3>Pendientes</h3>
          {!!late.length && <><b className="small" style={{ color: "var(--err)" }}>Atrasadas ({late.length})</b>{late.map((p) => <Chip key={p.id} p={p} />)}</>}
          <b className="small">Sin fecha ({noDate.length})</b>
          {noDate.length ? noDate.map((p) => <Chip key={p.id} p={p} />) : <span className="small muted">Todo tiene fecha.</span>}
          {!!pending.length && <><b className="small">Por aprobar ({pending.length})</b>{pending.map((p) => <Chip key={p.id} p={p} />)}</>}
          <div className="legend small">
            {STATUSES.map((s) => <span key={s}><i className={`dot s-${s}`} />{STATUS_LABEL[s]}</span>)}
          </div>
        </aside>
      </div>

      {open && <PostDrawer post={open} tz={tz} onClose={() => setOpen(null)} onSave={savePost} onDelete={deletePost} />}
      {showSettings && <SettingsModal settings={settings} onClose={() => setShowSettings(false)} onSaved={(s) => { setSettings(s); setShowSettings(false); }} />}
    </>
  );
}

const ZONES = ["America/Santo_Domingo", "America/Puerto_Rico", "America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles", "America/Mexico_City", "America/Bogota", "America/Lima", "America/Caracas", "America/Santiago", "America/Argentina/Buenos_Aires", "America/Sao_Paulo", "Europe/Madrid"];

function SettingsModal({ settings, onClose, onSaved }: { settings: Settings; onClose: () => void; onSaved: (s: Settings) => void }) {
  const sb = supabaseBrowser();
  const [tz, setTz] = useState(settings.timezone);
  const [max, setMax] = useState(settings.max_per_day);
  const [slots, setSlots] = useState<Record<string, string>>(Object.fromEntries(PLATFORMS.map((p) => [p, (settings.slots[p] ?? []).join(", ")])));
  const [err, setErr] = useState<string | null>(null);
  const zones = useMemo(() => {
    const all = (Intl as any).supportedValuesOf ? ((Intl as any).supportedValuesOf("timeZone") as string[]) : [];
    return [...new Set([...ZONES, tz, ...all])];
  }, []);
  async function save() {
    const parsed: Record<string, string[]> = {};
    for (const p of PLATFORMS) {
      const list = slots[p].split(/[,\s]+/).filter(Boolean);
      if (list.some((t) => !/^([01]\d|2[0-3]):[0-5]\d$/.test(t))) return setErr(`Revisa los horarios de ${p}: usa formato 24 h, por ejemplo 12:00, 19:30.`);
      parsed[p] = [...new Set(list)].sort().slice(0, 6);
    }
    const row = { timezone: tz, slots: parsed, max_per_day: max };
    const { error } = await sb.from("calendar_settings").upsert(row, { onConflict: "user_id" });
    if (error) return setErr(/zona/i.test(error.message) ? "Zona horaria no válida." : "No pudimos guardar.");
    onSaved(row);
  }
  return (
    <div className="drawer-bg" onClick={onClose}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-label="Horarios" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h2>Horarios de publicación</h2>
          <button className="btn line sm" onClick={onClose} aria-label="Cerrar">✕</button>
        </div>
        <div className="form">
          <label className="f">Tu zona horaria<select className="i" value={tz} onChange={(e) => setTz(e.target.value)}>{zones.map((z) => <option key={z} value={z}>{z.replace(/_/g, " ")}</option>)}</select></label>
          <label className="f">Máximo por día y por red<input className="i" type="number" min={1} max={10} value={max} onChange={(e) => setMax(Math.min(10, Math.max(1, Number(e.target.value) || 1)))} /></label>
          {PLATFORMS.map((p) => (
            <label className="f" key={p}>{p}<input className="i" value={slots[p]} onChange={(e) => setSlots({ ...slots, [p]: e.target.value })} placeholder="12:00, 19:00" /></label>
          ))}
          <span className="small muted">La agenda inteligente usa estos horarios. Puedes cambiarlos cuando veas qué te funciona mejor.</span>
          {err && <div className="alert err">{err}</div>}
          <button className="btn" onClick={save}>Guardar</button>
        </div>
      </aside>
    </div>
  );
}
