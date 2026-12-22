"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { supabaseBrowser } from "@/lib/supabase/client";
import OutputCard, { type Output } from "./OutputCard";

interface Job { id: string; kind: string; status: string; progress: number; step: string; error: string | null; output_id: string | null }
interface Project { id: string; name: string; status: string; error: string | null }

export default function ProjectView(props: { project: Project; initialOutputs: Output[]; initialJobs: Job[]; sources: { filename: string; duration: number }[] }) {
  const sb = supabaseBrowser();
  const [project, setProject] = useState(props.project);
  const [outputs, setOutputs] = useState<Output[]>(props.initialOutputs);
  const [jobs, setJobs] = useState<Job[]>(props.initialJobs);

  const refresh = useCallback(async () => {
    const [p, o, j] = await Promise.all([
      sb.from("projects").select("id,name,status,error").eq("id", project.id).single(),
      sb.from("outputs").select("id,approach,version,status,plan,words,error,duration,updated_at").eq("project_id", project.id).order("approach"),
      sb.from("jobs").select("id,kind,status,progress,step,error,output_id,created_at").eq("project_id", project.id).order("created_at", { ascending: false }).limit(10),
    ]);
    if (p.data) setProject(p.data);
    if (o.data) setOutputs(o.data as Output[]);
    if (j.data) setJobs(j.data as Job[]);
  }, [project.id]);

  const active = project.status === "procesando" || outputs.some((o) => o.status === "generando") || jobs.some((j) => j.status === "queued" || j.status === "running");

  useEffect(() => {
    const ch = sb
      .channel(`project-${project.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "jobs", filter: `project_id=eq.${project.id}` }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "outputs", filter: `project_id=eq.${project.id}` }, refresh)
      .subscribe();
    return () => {
      sb.removeChannel(ch);
    };
  }, [project.id, refresh]);

  useEffect(() => {
    if (!active) return;
    const t = setInterval(refresh, 5000);
    return () => clearInterval(t);
  }, [active, refresh]);

  const main = jobs.find((j) => j.kind === "process_project");
  const processing = project.status === "procesando";
  const approved = outputs.filter((o) => o.status === "aprobado").length;
  const totalMin = props.sources.reduce((t, s) => t + Number(s.duration), 0) / 60;

  return (
    <>
      <div className="head">
        <div>
          <Link href="/biblioteca" className="small muted">← Biblioteca</Link>
          <h1 style={{ marginTop: 8 }}>{project.name}</h1>
          <p>
            {props.sources.length} {props.sources.length === 1 ? "video original" : "videos originales"} · {totalMin.toFixed(1)} min
            {outputs.length ? ` · ${approved} de ${outputs.length} aprobados` : ""}
          </p>
        </div>
      </div>

      {processing && (
        <div className="card progress" aria-live="polite">
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
            <b>{main?.step || "En cola"}</b>
            <span className="muted">{main?.progress ?? 0}%</span>
          </div>
          <div className="bar"><i style={{ width: `${main?.progress ?? 2}%` }} /></div>
          <div className="steps small">
            {["Transcribir", "Limpiar silencios y errores", "Elegir momentos", "Editar 6 videos"].map((s, i) => {
              const done = (main?.progress ?? 0) >= [35, 35, 55, 100][i];
              return <span key={s} className={`pill ${done ? "ok" : ""}`}>{done ? "✓ " : ""}{s}</span>;
            })}
          </div>
          <span className="small muted">Puedes cerrar esta página: el proceso sigue y los videos aparecerán aquí.</span>
        </div>
      )}

      {project.status === "error" && (
        <div className="alert err" style={{ marginBottom: 22 }}>
          {project.error || "No pudimos procesar este proyecto."} <Link href="/nuevo">Crear otro proyecto</Link>
        </div>
      )}

      {!!outputs.length && (
        <div className="outputs">
          {outputs.map((o) => (
            <OutputCard key={o.id} output={o} onChange={refresh} />
          ))}
        </div>
      )}
    </>
  );
}
