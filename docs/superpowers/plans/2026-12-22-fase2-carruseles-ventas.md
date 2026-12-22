# SOCIALHAUS STUDIO Fase 2 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Carousel generator + editor with PNG/PDF export, and products → AI sales campaigns.

**Architecture:** Pure AI schemas and prompts live in `packages/core` (browser-safe, `fetch` only). Next.js route handlers call Claude after taking a daily credit. Slides render as HTML in the browser and are exported client-side.

**Tech Stack:** as phase 1, plus html-to-image 1.11.11, jspdf 2.5.2, jszip 3.10.1.

**Spec:** `docs/2026-12-22-fase2-carruseles-y-ventas-design.md`

## Global Constraints

- Spanish copy.
- `user_id` + RLS on every new table. Media paths start with `{user_id}/`.
- Carousel: 5–10 slides, first `portada`, last `cta`, export at 1080×1350.
- Styles (exact): `Minimalista`, `Editorial`, `Beauty aesthetic`, `Luxury`, `Educativo`, `Motivacional`, `Comercial`.
- Campaign: types `educativo` / `conexion` / `venta`, all present, none above 60 %. Goals `lanzamiento` / `venta_continua` / `promocion`. Days 7 / 14 / 30. Pieces with `day` in 1..days.
- Testimonial pieces: `needs_real_testimonial: true`. Never invented quotes, numbers or reviews.
- 40 AI credits per user per day.

## Review Focus

1. The model returns 12 slides, or the CTA in the middle → normalized or retried, never saved invalid. (T1)
2. The model invents a testimonial quote → piece flagged as a real-testimonial guide. (T1)
3. User B opens A's carousel, product or campaign, or references A's product when generating → denied. (T2, T3)
4. Credits exhausted → readable message, no AI call. (T3)
5. Long slide text → font scales down so nothing overflows the 1080×1350 frame. (T3)

---

### Task 1: core AI schemas

**Files:** `packages/core/src/ai/claude.ts`, `src/carousel.ts`, `src/campaign.ts`, exported from `web.ts`. Tests in `test/carousel.test.ts`, `test/campaign.test.ts`, `test/claude.test.ts`.

**Interfaces:**
- `callClaudeJson<T>(o:{system:string; user:string; validate:(x:unknown)=>{ok:true;value:T}|{ok:false;reason:string}; apiKey:string; model?:string; fetchFn?:typeof fetch; maxTokens?:number}): Promise<T>`. Throws `AiError` with a Spanish message after 2 failed tries.
- `CAROUSEL_STYLES: {id:CarouselStyle; label; bg; ink; accent; soft; titleFont; bodyFont; layout:'center'|'left'|'split'}[]`
- `validateCarousel(x): {ok,value:CarouselDraft}|{ok:false,reason}`. Draft = `{title; slides:{kind:'portada'|'contenido'|'consejo'|'cta'; title; body; bullets:string[]}[]; caption; hashtags:string[]}`. Normalizes: trims to 10, moves the CTA to the end, marks the first slide `portada`. Rejects fewer than 5 slides.
- `carouselPrompt({source:{kind:'tema'|'proyecto'|'producto'; text:string}; style; slides:number; brand}) → {system,user}`
- `validateCampaign(x, days)` → `CampaignDraft = {summary; pieces:Piece[]; emails:{subject; body; day}[]}`, where `Piece = {day; type; format; platform; title; hook; script; caption; hashtags; cta; needs_real_testimonial:boolean}`. It forces `needs_real_testimonial` when the title or script mentions testimonio/reseña/opinión de clienta. It enforces the mix rule and the day range.
- `campaignPrompt({product; goal; days; brand})`.

- [ ] Write tests: claude retries once with the reason and throws `AiError` after two bad tries; carousel 12 slides → 10 with the CTA last; carousel 3 slides → rejected; 7 style labels exact; campaign without `venta` → rejected; one type at 70 % → rejected; day 20 with days=14 → rejected; testimonial piece flagged; the prompt contains the product price, link and promotion verbatim.
- [ ] RED → implement → GREEN → commit.

### Task 2: database 0002

**Files:** `supabase/migrations/0002_fase2.sql`, extend `supabase/tests/rls.test.sql`.

- `products`, `carousels`, `campaigns` per the spec, with RLS on own rows.
- Path trigger: every `products.photos[]` entry starts with `user_id/`.
- `carousels.product_id`, `carousels.project_id` and `campaigns.product_id` must belong to the same user (trigger).
- `media` bucket with own-folder policies.
- `usage.ai_day date`, `usage.ai_used int`. `consume_ai_credit(lim int default 40) returns int` (remaining) raises `Llegaste al límite de generaciones de hoy` when over.

- [ ] Write SQL tests: B can't see A's rows; B's carousel can't reference A's product; foreign photo path rejected; the 41st credit raises.
- [ ] RED → implement → GREEN → commit.

### Task 3: web services

**Files:** `apps/web/lib/commerce.ts` (`validateProduct`), `lib/generate.ts` (`generateCarousel(deps, input)`, `generateCampaign(deps, input)`), `lib/slide-fit.ts` (`fitFontSize(text, base, boxChars)`). Tests `test/generate.test.ts`, `test/commerce.test.ts`, `test/slide-fit.test.ts`.

- `deps = {consumeCredit():Promise<void>; loadProject(id); loadProduct(id); loadBrand(); ai(o)=>callClaudeJson; save(row):Promise<string>}`. All loaders are user-scoped and return null when not found.
- Order: validate input → load the source (404 if null) → consume a credit → call the AI → save.

- [ ] Write tests: a missing or foreign product gives 404 with no credit used; out of credits gives 429 with no AI call; project transcripts are truncated to 6,000 words; `fitFontSize` gets smaller for long text and never goes below 60 % of base; `validateProduct` rejects price < 0, a non-https link and 9 photos.
- [ ] RED → implement → GREEN → commit.

### Task 4: web UI and routes

**Files:**
- routes `app/api/carousels/route.ts` (POST generate) and `app/api/campaigns/route.ts` (POST generate)
- pages `(studio)/carruseles`, `carruseles/nuevo`, `carruseles/[id]`, `productos`, `productos/[id]`, `campanas/[id]`
- components `Slide.tsx`, `CarouselEditor.tsx`, `exporter.ts`
- sidebar links

Behaviour per the spec. The editor autosaves every 1.5 s after changes. Export builds PNG blobs → ZIP, and a PDF at 1080×1350 px per page.

- [ ] `next build` passes. Visual check of the editor with sample slides on desktop and phone.
- [ ] Commit.

### Task 5: verification and docs

- [ ] `scripts/smoke.sh` green.
- [ ] Update `docs/DESPLIEGUE.md` (run `0002`, `media` bucket).
- [ ] Final fresh review, fix Critical and Important findings with RED→GREEN, commit.
