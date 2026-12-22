import { z } from "zod";
import { approachById } from "./approaches";

export const SegmentSchema = z.object({
  source: z.number().int().min(0),
  start: z.number().min(0),
  end: z.number().min(0),
  zoom: z.boolean().optional(),
});

export const EditPlanSchema = z.object({
  approach: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6)]),
  segments: z.array(SegmentSchema).min(1),
  hook: z.string().min(1).max(120),
  cta: z.string().min(1).max(120),
  emphasis: z.array(z.string()).default([]),
});

export type Segment = z.infer<typeof SegmentSchema>;
export type EditPlan = z.infer<typeof EditPlanSchema>;

export type PlanResult = { ok: true; plan: EditPlan } | { ok: false; reason: string };

const MIN_SEGMENT = 0.4;
const TOLERANCE = 0.1;
export const MAX_SEGMENTS = 40;
export const MAX_TOTAL_SEC = 90;

export const planDuration = (plan: Pick<EditPlan, "segments">): number =>
  plan.segments.reduce((t, s) => t + (s.end - s.start), 0);

export function validatePlan(input: unknown, sources: { index: number; duration: number }[]): PlanResult {
  const parsed = EditPlanSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, reason: "Formato inválido: " + parsed.error.issues.map((i) => i.path.join(".") + " " + i.message).join("; ") };
  }
  const plan = parsed.data;
  if (plan.segments.length > MAX_SEGMENTS) return { ok: false, reason: `El plan tiene demasiados fragmentos (máximo ${MAX_SEGMENTS}).` };
  const durations = new Map(sources.map((s) => [s.index, s.duration]));
  const segments: Segment[] = [];
  for (const seg of plan.segments) {
    const dur = durations.get(seg.source);
    if (dur === undefined) return { ok: false, reason: `El segmento usa source ${seg.source}, que no existe.` };
    const start = Math.min(Math.max(0, seg.start), dur);
    const end = Math.min(Math.max(0, seg.end), dur);
    if (end - start < MIN_SEGMENT) continue;
    segments.push({ ...seg, start, end });
  }
  if (!segments.length) return { ok: false, reason: "El plan no tiene segmentos válidos." };
  const a = approachById(plan.approach)!;
  const total = planDuration({ segments });
  if (total < a.minSec * (1 - TOLERANCE) || total > a.maxSec * (1 + TOLERANCE)) {
    return {
      ok: false,
      reason: `La duración total es ${total.toFixed(1)} s y debe estar entre ${a.minSec} y ${a.maxSec} s.`,
    };
  }
  return { ok: true, plan: { ...plan, segments } };
}

/** Clamps a plan to its sources and bounds it, without the per-approach duration range (used for user-edited plans). */
export function sanitizePlan(input: unknown, sources: { index: number; duration: number }[]): PlanResult {
  const parsed = EditPlanSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "Formato inválido" };
  const plan = parsed.data;
  if (plan.segments.length > MAX_SEGMENTS) return { ok: false, reason: "Demasiados fragmentos" };
  const durations = new Map(sources.map((s) => [s.index, s.duration]));
  const segments: Segment[] = [];
  for (const seg of plan.segments) {
    const dur = durations.get(seg.source);
    if (dur === undefined) return { ok: false, reason: `source ${seg.source} no existe` };
    const start = Math.min(Math.max(0, seg.start), dur);
    const end = Math.min(Math.max(0, seg.end), dur);
    if (end - start >= MIN_SEGMENT) segments.push({ ...seg, start, end });
  }
  if (!segments.length) return { ok: false, reason: "Sin fragmentos válidos" };
  if (planDuration({ segments }) > MAX_TOTAL_SEC) return { ok: false, reason: "Demasiado largo" };
  return { ok: true, plan: { ...plan, segments } };
}
