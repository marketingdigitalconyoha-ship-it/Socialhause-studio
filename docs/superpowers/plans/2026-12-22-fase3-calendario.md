# SOCIALHAUS STUDIO Fase 3 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** Editorial calendar with week and month views, a six-state workflow, drag and drop, adding posts from phase 1 and 2 content, and a rule-based smart scheduler.

**Architecture:** Pure scheduling, time-zone and status logic in `packages/core/src/calendar.ts` (browser-safe). DB migration `0003_fase3.sql`. Thin Next.js route for "organize". Calendar UI as client components.

**Spec:** `docs/2026-12-22-fase3-calendario-design.md`

## Global Constraints

- Statuses (exact): `borrador`, `en_edicion`, `pendiente_aprobacion`, `aprobada`, `programada`, `publicada`.
- Platforms (exact): `Instagram`, `TikTok`, `Facebook`, `YouTube`, `Pinterest`.
- Formats (exact): `reel`, `short`, `carrusel`, `historia`, `post`, `live`.
- `historia` only on Instagram and Facebook.
- `programada` requires `scheduled_at` and must come from `aprobada` or `programada`.
- `publicada` sets `published_at`.
- Never schedule in the past.
- Default max per day per platform: 2.
- Default slots per the spec's table.

## Review Focus

1. A Santo Domingo user picks 19:00 → stored as 23:00Z, shown as 19:00. A DST zone (America/New_York, March) maps correctly. (T1)
2. The scheduler gets more posts than capacity → the extras stay unscheduled and are reported, never stacked in the same slot. (T1)
3. A campaign added starting today keeps its day offsets, and no piece lands in the past. (T1)
4. User B moves or links A's post, video, carousel or campaign → denied. (T2)
5. A story dragged onto a YouTube-only post, or a `programada` without a date → rejected with a message. (T1, T2)

### Task 1: core calendar logic

`packages/core/src/calendar.ts`, exported from `web.ts`. Tests in `test/calendar.test.ts`.

- `STATUSES`, `PLATFORMS`, `FORMATS`, `STATUS_LABEL`, `DEFAULT_SLOTS`
- `compatible(format, platforms): string|null`
- `canTransition(from, to, post:{scheduled_at}): string|null`
- `zonedToUtc(date:'YYYY-MM-DD', time:'HH:MM', tz): Date`
- `utcToZoned(d: Date, tz): {date, time, weekday}`
- `schedule(input:{posts: SchedPost[]; taken: {platform; at: Date}[]; from:'YYYY-MM-DD'; to:'YYYY-MM-DD'; tz; slots: Record<Platform,string[]>; maxPerDay:number; now: Date}): {placed: {id; at: Date}[]; unplaced: string[]}`. `SchedPost = {id; platforms; format; type?; campaign_id?; campaign_day?}`.
- `campaignToPosts(pieces, startDate, tz, slots, now)` → drafts with `scheduled_at` on day `start + day - 1`, at the first slot of the platform. A piece that would land in the past moves to the next free slot.

### Task 2: DB 0003

`posts` and `calendar_settings` with RLS, ref-ownership trigger, check constraints, column grants. Tests in `rls3.test.sql`.

### Task 3: web services and route

- `lib/calendar.ts`: `monthGrid`, `weekDays`, `fromOutput`, `fromCarousel`, `organize(deps, req)`
- `app/api/calendar/organize/route.ts`
- `app/api/calendar/campaign/route.ts`

Tests in `test/calendar.test.ts`.

### Task 4: UI

- `(studio)/calendario` page
- components `Calendar.tsx`, `PostDrawer.tsx`
- "Agregar al calendario" buttons on the project page (approved outputs), the carousel editor and the campaign view
- settings panel
- sidebar link

`next build` and a visual check.

### Task 5: verification

Smoke, deploy guide, fresh review, fixes, deliver.
