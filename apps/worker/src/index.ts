import { tmpdir } from "node:os";
import { serviceClient, supabaseDb, supabaseStorage, supabaseCampaignDeps } from "./storage";
import { generateCampaignJob } from "./campaign-job";
import { publishTick } from "./publisher";
import { supabasePubDeps } from "./publisher-deps";
import { statsTick } from "./stats-loop";
import { supabaseStatsDeps } from "./stats-deps";
import { processProject, renderOne, type Deps, type JobRow } from "./pipeline";
import { transcribe } from "./ai/transcribe";
import { planEdits } from "./ai/planner";

const POLL_MS = 3000;

async function main() {
  const sb = serviceClient();
  const deps: Deps = {
    db: supabaseDb(sb),
    storage: supabaseStorage(sb),
    transcribe: (p) => transcribe(p, { language: process.env.TRANSCRIBE_LANGUAGE || undefined }),
    planEdits: (i) => planEdits(i),
    workDir: process.env.WORK_DIR || tmpdir(),
    fontsDir: process.env.FONTS_DIR,
  };
  const campaignDeps = supabaseCampaignDeps(sb);
  console.log("SOCIALHAUS worker listo");
  let stop = false;
  process.on("SIGTERM", () => (stop = true));

  // publishing runs in its own loop so a long video render never delays a scheduled post
  if (process.env.TOKEN_ENC_KEY) {
    const pubDeps = supabasePubDeps(sb);
    (async () => {
      while (!stop) {
        await publishTick(pubDeps);
        await new Promise((r) => setTimeout(r, Number(process.env.PUBLISH_POLL_MS || 30000)));
      }
    })();
    // metrics: at startup and every 6 hours, in their own loop
    const statsDeps = supabaseStatsDeps(sb);
    (async () => {
      while (!stop) {
        await statsTick(statsDeps).catch((e) => console.error("stats", e.message));
        await new Promise((r) => setTimeout(r, Number(process.env.STATS_POLL_MS || 6 * 3600_000)));
      }
    })();
  } else console.warn("TOKEN_ENC_KEY no está configurada: la publicación automática y las estadísticas están apagadas.");
  while (!stop) {
    const { data, error } = await sb.rpc("claim_job");
    const job = data as (JobRow & { kind: string }) | null;
    if (error) console.error("claim_job", error.message);
    if (!job?.id) {
      await new Promise((r) => setTimeout(r, POLL_MS));
      continue;
    }
    console.log(`job ${job.id} ${job.kind}`);
    if (job.kind === "generate_campaign") await generateCampaignJob(job as any, campaignDeps);
    else if (job.kind === "render_output") await renderOne(job, deps);
    else await processProject(job, deps);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
