import { notFound } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import ProjectView from "@/components/ProjectView";

export const dynamic = "force-dynamic";

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await supabaseServer();
  const { data: project } = await sb.from("projects").select("id,name,status,error,created_at").eq("id", id).maybeSingle();
  if (!project) notFound();
  const [{ data: outputs }, { data: jobs }, { data: sources }] = await Promise.all([
    sb.from("outputs").select("id,approach,version,status,plan,words,error,duration,updated_at").eq("project_id", id).order("approach"),
    sb.from("jobs").select("id,kind,status,progress,step,error,output_id,created_at").eq("project_id", id).order("created_at", { ascending: false }).limit(10),
    sb.from("source_videos").select("filename,duration").eq("project_id", id).order("idx"),
  ]);
  return <ProjectView project={project} initialOutputs={outputs ?? []} initialJobs={jobs ?? []} sources={sources ?? []} />;
}
