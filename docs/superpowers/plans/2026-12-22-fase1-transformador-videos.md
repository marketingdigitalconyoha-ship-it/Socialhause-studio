# SOCIALHAUS STUDIO Fase 1 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Multi-tenant web app where each user signs up, sets a brand kit, uploads 1–6 videos and gets 6 edited 9:16 videos (one per fixed approach) to review, edit, regenerate, approve and download.

**Architecture:** pnpm monorepo. `packages/core` holds pure, unit-tested logic: edit-plan schema, transcript cleanup, ASS subtitles, ffmpeg command building. `apps/worker` is a Node service that claims jobs from Postgres, calls OpenAI (transcription) and Anthropic (edit plans) and renders with ffmpeg. `apps/web` is a Next.js app on Supabase Auth, Postgres with RLS and private Storage.

**Tech Stack:** Node 20, TypeScript 5, pnpm, Next.js 15 (App Router), Supabase JS v2, zod, vitest, ffmpeg ≥ 6, OpenAI `whisper-1`, Anthropic Messages API (`claude-sonnet-4-5` default, overridable via env `ANTHROPIC_MODEL`).

**Spec:** `docs/2026-12-22-fase1-transformador-videos-design.md`

## Global Constraints

- All user-facing copy in Spanish. Errors are human-readable ("No encontramos voz en este video"), never stack traces.
- Every table has `user_id uuid` with RLS `user_id = auth.uid()`. Storage paths are `{user_id}/...` in private buckets. Downloads use signed URLs (1 h).
- Admin reads only `profiles`, `usage` and `jobs` metadata, never transcripts, plans or files.
- Projects allow 1–6 source videos. Each video is MP4 or MOV, ≤ 10 min, ≤ 1 GB. One processing project per user at a time.
- Output: MP4 H.264 + AAC, 1080×1920, 30 fps, −14 LUFS integrated. Duration 20–60 s. Per-approach targets: 1: 30–45, 2: 40–60, 3: 20–35, 4: 30–45, 5: 25–40, 6: 20–40.
- Approach ids and Spanish labels (exact): 1 `Gancho + educativo`, 2 `Storytelling`, 3 `Consejos rápidos`, 4 `Comercial`, 5 `Frases destacadas`, 6 `Viral`.
- Output statuses (exact): `generando`, `listo`, `aprobado`, `descartado`, `error`.
- Music: user-uploaded tracks only, or none. No bundled music.
- No secrets in code. All keys come from env, listed in `.env.example`.
- UI palette: `#ffffff`, `#0b0b0c`, `#f2f2f3`, accent `#e6007e`. Responsive down to 360 px.

## Review Focus

1. Source with no speech (music or silence only): the job ends with output status `error` and the message "No encontramos voz en este video". It never renders an empty video. Test in Task 7.
2. Mixed sources (portrait, landscape, square, iPhone MOV with rotation metadata, different fps): every render is exactly 1080×1920 at 30 fps, with no black bars and no sideways video. Test in Task 4.
3. The model returns segment times outside a source's duration, or a total outside the approach's range: the plan is clamped or rejected and retried once, then status `error` with a readable message. Test in Task 5.
4. An upload is interrupted on a phone: the project stays `borrador` and no job is created until every file is confirmed in storage. Test in Task 9.
5. User B requests user A's project, output or signed URL: denied by RLS and by the API route. Tests in Tasks 6 and 10.

---

### Task 1: Monorepo + edit-plan schema

**Files:**
- Create: `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `.env.example`, `.gitignore`
- Create: `packages/core/src/plan.ts`, `packages/core/src/approaches.ts`, `packages/core/src/index.ts`
- Test: `packages/core/test/plan.test.ts`

**Interfaces:**
- Produces:
  - `APPROACHES: {id:1|2|3|4|5|6; label:string; minSec:number; maxSec:number; brief:string}[]`
  - `EditPlanSchema` (zod) → `EditPlan = {approach:1..6; segments:{source:number; start:number; end:number; zoom?:boolean}[]; hook:string; cta:string; emphasis:string[]}`
  - `validatePlan(plan: unknown, sources:{index:number;duration:number}[]): {ok:true;plan:EditPlan}|{ok:false;reason:string}`. It clamps segment edges into `[0,duration]`, drops segments shorter than 0.4 s, and rejects when the total duration falls outside the approach range ±10 %.

- [ ] Step 1: Write tests `rejects unknown source`, `clamps end beyond duration`, `drops <0.4s segments`, `rejects total below range`, `accepts valid plan`.
- [ ] Step 2: Run `pnpm -F core test`. Expected: FAIL.
- [ ] Step 3: Implement.
- [ ] Step 4: Run `pnpm -F core test`. Expected: PASS.
- [ ] Step 5: Commit `core: edit plan schema and validation`.

### Task 2: Transcript cleanup

**Files:** Create `packages/core/src/transcript.ts`. Test `packages/core/test/transcript.test.ts`.

**Interfaces:**
- Consumes: none.
- Produces:
  - `Word = {w:string; s:number; e:number}`
  - `parseSilences(ffmpegStderr:string): {s:number;e:number}[]`
  - `keepRanges(words:Word[], silences:{s,e}[], opts?:{minGap:0.35; pad:0.08}): {s:number;e:number}[]`. It removes silences longer than `minGap`, Spanish fillers (`eh, em, mmm, este, o sea, pues, bueno` when standalone between pauses) and repeated retakes: when the same 3+ word sequence is restarted within 8 s, it keeps the last take.
  - `hasSpeech(words:Word[]): boolean`, which is true when there are at least 5 words.

- [ ] Step 1: Write tests: parse real silencedetect stderr fixture; `removes long silence`; `removes filler between pauses`; `keeps last retake`; `hasSpeech false for []`.
- [ ] Step 2: Run the tests. Expected: FAIL.
- [ ] Step 3: Implement.
- [ ] Step 4: Run the tests. Expected: PASS.
- [ ] Step 5: Commit.

### Task 3: Animated subtitles (ASS)

**Files:** Create `packages/core/src/subtitles.ts`. Test `packages/core/test/subtitles.test.ts`.

**Interfaces:**
- Produces: `buildAss(input:{words:Word[] /* already on output timeline */; hook:string; cta:string; emphasis:string[]; brand:{primary:string; text:string; font:string}; durationSec:number}): string`. Rules:
  - 1080×1920 canvas, captions in groups of up to 3 words, centered at y=1350 (safe zone), active word colored `brand.primary`, emphasis words uppercase.
  - Hook shown from 0 to 2.5 s at y=420.
  - CTA shown in the last 3 s.
  - Text is escaped for `{ } \`.

- [ ] Step 1: Write tests: header has `PlayResX: 1080` and `PlayResY: 1920`; groups ≤ 3 words; active-word `\c&H` color matches primary in BGR; hook event `0:00:00.00→0:00:02.50`; braces escaped.
- [ ] Step 2: Run the tests. Expected: FAIL.
- [ ] Step 3: Implement.
- [ ] Step 4: Run the tests. Expected: PASS.
- [ ] Step 5: Commit.

### Task 4: Renderer

**Files:** Create `packages/core/src/render.ts`. Test `packages/core/test/render.test.ts`, which runs real ffmpeg on generated fixtures.

**Interfaces:**
- Consumes: `EditPlan`, `buildAss`.
- Produces:
  - `probe(path): Promise<{duration:number; width:number; height:number; rotation:number; fps:number; hasAudio:boolean}>`
  - `renderOutput(args:{plan:EditPlan; sources:string[]; assPath:string; music?:string; logo?:string; outPath:string}): Promise<void>`. Steps:
    - each segment is trimmed, rotation is normalized, the video is scaled to cover 1080×1920 and center-cropped at 30 fps, and `zoom` segments get a 1.0→1.08 scale
    - segments are concatenated with 0.15 s crossfades
    - ASS is burned in and the logo goes top-right at 10 % width
    - music is ducked with `sidechaincompress` at −18 dB under voice
    - `loudnorm I=-14:TP=-1.5`
    - output with libx264, `-preset veryfast`, `-crf 20`, AAC 160k.

- [ ] Step 1: Write tests that generate fixtures with ffmpeg `testsrc2` + `sine`: 1920×1080, 720×1280 with `rotate=90`, 1080×1080 at 25 fps. Render a 2-segment plan. Assert that probe gives 1080×1920 at 30 fps, the duration is within 0.3 s of the expected value, and `loudnorm` measures between −15 and −13 LUFS.
- [ ] Step 2: Run the tests. Expected: FAIL.
- [ ] Step 3: Implement.
- [ ] Step 4: Run the tests. Expected: PASS.
- [ ] Step 5: Commit.

### Task 5: AI clients

**Files:** Create `apps/worker/src/ai/transcribe.ts` and `apps/worker/src/ai/planner.ts`. Test `apps/worker/test/ai.test.ts`, with fetch mocked.

**Interfaces:**
- `transcribe(audioPath:string): Promise<Word[]>`. It sends a 16 kHz mono 64 kbps mp3 to OpenAI `whisper-1` with `response_format=verbose_json` and `timestamp_granularities[]=word`. Audio over 24 MB is split into 10-min chunks and the offsets are merged.
- `planEdits(input:{approach:1..6; transcripts:{index:number; duration:number; words:Word[]}[]; brand:{tone:string; audience:string; handle:string}}): Promise<EditPlan>`. It calls Anthropic with a system prompt built from `APPROACHES[i].brief` and asks for JSON only. It parses, then runs `validatePlan`. On failure it retries once with the reason appended. A second failure throws `UserError("No pudimos armar este video. Intenta regenerarlo.")`.

- [ ] Step 1: Write tests: chunk offsets merged; planner retries once on an out-of-range plan and then succeeds; planner throws `UserError` after two bad plans.
- [ ] Step 2: Run the tests. Expected: FAIL.
- [ ] Step 3: Implement.
- [ ] Step 4: Run the tests. Expected: PASS.
- [ ] Step 5: Commit.

### Task 6: Database, RLS, storage

**Files:** Create `supabase/migrations/0001_init.sql`. Test `supabase/tests/rls.test.sql`, run on plain Postgres with a stub `auth.uid()` reading `current_setting('test.uid')`, via `scripts/test-rls.sh`.

**Interfaces:**
- Tables per spec §8:
  - `projects.status` is in `borrador | procesando | listo | error`
  - `outputs.status` uses the Global Constraints values
  - `jobs(kind in ('process_project','render_output'), status in ('queued','running','done','error'), progress int, step text, error text)`.
- RPC `claim_job() returns jobs`, using `for update skip locked`, security definer, service role only.
- RPC `start_project(p uuid)`. It raises if the user already has a project `procesando`, or if any `source_videos.uploaded=false`. Otherwise it sets `procesando` and inserts the job.
- Admin view `admin_usage` exposes counts only. Access requires `profiles.role='admin'`.
- Storage buckets `sources`, `outputs`, `brand`, `music`, all private. Policy: `(storage.foldername(name))[1] = auth.uid()::text`.

- [ ] Step 1: Write SQL tests: user B selects A's project → 0 rows; B updates A's output → 0 rows; non-admin selects `admin_usage` → error; `start_project` with a pending upload raises; a second concurrent project raises.
- [ ] Step 2: Run `scripts/test-rls.sh`. Expected: FAIL.
- [ ] Step 3: Implement the migration.
- [ ] Step 4: Run `scripts/test-rls.sh`. Expected: PASS.
- [ ] Step 5: Commit.

### Task 7: Worker pipeline

**Files:** Create `apps/worker/src/index.ts`, `apps/worker/src/pipeline.ts`, `apps/worker/src/storage.ts`. Test `apps/worker/test/pipeline.test.ts`, with fakes for storage, db and AI and real ffmpeg.

**Interfaces:**
- `processProject(projectId, deps)` runs these steps:
  - download sources
  - probe
  - extract audio
  - transcribe (progress 10–35)
  - silences + `keepRanges`
  - `hasSpeech` check
  - 6× `planEdits` (35–55)
  - 6× render (55–100), each uploading to `outputs/{uid}/{project}/{approach}-v{n}.mp4` and setting status `listo`
  - project `listo`.

  One output failing does not stop the others: it gets status `error` with a message. Words are remapped onto the output timeline for the subtitles.
- `renderOutput(outputId, deps)` re-renders one approach from its stored or edited plan and bumps the version.
- After each project, the worker adds the source minutes and output bytes to `usage` for that user.
- The loop polls `claim_job` every 3 s and catches every error into `jobs.error` as a readable message.

- [ ] Step 1: Write tests: happy path makes 6 outputs `listo`; a silent source makes the project `error` with "No encontramos voz en este video"; one planner failure leaves 5 `listo` and 1 `error`; regenerate creates v2.
- [ ] Step 2: Run the tests. Expected: FAIL.
- [ ] Step 3: Implement.
- [ ] Step 4: Run the tests. Expected: PASS.
- [ ] Step 5: Commit.

### Task 8: Web — auth, layout, brand kit, music

**Files:** Create `apps/web` (Next.js): `app/(auth)/entrar`, `app/(auth)/registro`, `app/(studio)/layout.tsx` (sidebar), `app/(studio)/marca`, `app/(studio)/musica`, `lib/supabase.ts`, `styles/globals.css`. Test `apps/web/test/brand.test.ts` (form validation).

**Interfaces:**
- Supabase SSR auth with email + password and magic link. Middleware redirects unauthenticated users to `/entrar`.
- Brand kit form:
  - `primary` and `text` are hex colors
  - `font` is chosen from a list of 12 Google Fonts
  - logo is PNG or SVG, ≤ 2 MB
  - `handle`, `tone`, `audience`
- Music: MP3 upload, ≤ 20 MB, with a "tengo los derechos de esta pista" checkbox that is required.

- [ ] Step 1: Write tests: invalid hex is rejected; music without rights is rejected.
- [ ] Step 2: Run the tests. Expected: FAIL.
- [ ] Step 3: Implement.
- [ ] Step 4: Run the tests. Expected: PASS.
- [ ] Step 5: Commit.

### Task 9: Web — new project and upload

**Files:** Create `app/(studio)/nuevo/page.tsx`, `lib/upload.ts`, `app/api/projects/route.ts`. Test `apps/web/test/upload.test.ts`.

**Interfaces:**
- `validateFiles(files:{name;type;size;duration}[]): string|null`. It enforces 1–6 files, MP4/MOV, ≤ 1 GB and ≤ 10 min. The duration is read on the client from a `<video>` element.
- Upload: each file goes through `createSignedUploadUrl` + XHR with per-file progress. On success it marks `source_videos.uploaded=true`.
- "Crear mis 6 videos" is enabled only when every file is uploaded, and calls `start_project`.

- [ ] Step 1: Write tests: a 7-file selection is rejected; an 11-min file is rejected; `start_project` is not called while one file has `uploaded=false`.
- [ ] Step 2: Run the tests. Expected: FAIL.
- [ ] Step 3: Implement.
- [ ] Step 4: Run the tests. Expected: PASS.
- [ ] Step 5: Commit.

### Task 10: Web — progress and review

**Files:** Create `app/(studio)/proyectos/[id]/page.tsx`, `app/api/outputs/[id]/route.ts` (PATCH edit/approve/discard, POST regenerate, GET signed URL). Test `apps/web/test/outputs.test.ts`.

**Interfaces:**
- The page subscribes to Supabase Realtime on `jobs` and `outputs` for the project, with a 5 s polling fallback. It shows the step in Spanish and a progress bar.
- Each output card shows the label, a player (signed URL), and editable hook, CTA and subtitle text (the word list). Buttons: Regenerar, Aprobar, Descartar, Descargar.
- The API checks ownership through the user-scoped Supabase client. Other users get 404.

- [ ] Step 1: Write tests: a PATCH by a non-owner returns 404; regenerate enqueues `render_output`; a signed URL is only issued for status `listo` or `aprobado`.
- [ ] Step 2: Run the tests. Expected: FAIL.
- [ ] Step 3: Implement.
- [ ] Step 4: Run the tests. Expected: PASS.
- [ ] Step 5: Commit.

### Task 11: Library, admin panel, deploy guide

**Files:** Create `app/(studio)/biblioteca`, `app/(studio)/admin` (role-gated), `docs/DESPLIEGUE.md`, `apps/worker/Dockerfile` (node:20 + ffmpeg), `scripts/smoke.sh`.

**Interfaces:**
- The library lists projects with status and thumbnails, generated by ffmpeg at 1 s.
- Admin reads `admin_usage` only.
- The guide gives step-by-step instructions in Spanish for Supabase, Railway, Vercel, OpenAI and Anthropic keys, the admin role and costs.

- [ ] Step 1: Write a test that a non-admin visiting `/admin` is redirected.
- [ ] Step 2: Implement.
- [ ] Step 3: Run `scripts/smoke.sh`, which builds web and worker and runs all tests. Expected: all green.
- [ ] Step 4: Commit.
