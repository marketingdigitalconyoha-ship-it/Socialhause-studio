# SOCIALHAUS STUDIO Fase 4 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** OAuth connections for Instagram, Facebook, TikTok, YouTube and Pinterest, plus safe automatic publishing of consented, scheduled posts.

**Spec:** `docs/2026-12-22-fase4-publicacion-design.md`

## Global Constraints

- Publish only when the post is `programada`, `publish_consent_at` is set, `scheduled_at <= now`, and the platform account is `conectada`.
- Tokens are AES-256-GCM encrypted with `TOKEN_ENC_KEY`, in `social_tokens` (no grants to `authenticated`).
- Publication status (exact): `pendiente`, `publicando`, `publicada`, `error`, `omitida`.
- Retries: transient only, up to 3 attempts, backoff 5/15/45 min.
- A row stuck in `publicando` for more than 30 min → `error`, never retried automatically.
- Lives never auto-publish.
- TikTok: video only. Pinterest: images only (single pin and carousel pin).

## Review Focus

1. Worker crash mid-publish → no duplicate post. (T4)
2. Expired or revoked token → account `reconectar`, notification, no retry loop. (T4)
3. Post edited or moved after consent → publishes at the new time; consent removed → not published. (T2, T4)
4. User B reads A's tokens or account, or triggers publishing of A's post → denied. (T2)
5. A forged OAuth callback (wrong state, other user's state, replay) → rejected. (T3)

### Task 1: core

`packages/core/src/publish.ts` (browser-safe) and `src/secure.ts` (node).

- `AUTO: Record<Platform, Format[]>`
- `readiness(post, ctx:{accounts; media})` → per-platform `{platform; ok; reason}`
- `adaptCaption(post, platform)` → `{text; title?; tags?}` within each platform's limits
- `encrypt` / `decrypt`

### Task 2: DB 0004

Tables `social_accounts`, `social_tokens`, `publications`, `notifications`. Posts columns `publish_consent_at`, `platform_options`, `media`. Carousels columns `export_paths`, `exported_at`. Bucket `post-media`.

RPCs:
- `save_social_account`
- `disconnect_social_account`
- `publish_now`
- `retry_publication`
- `mark_notifications_read`

Plus `rls4` tests.

### Task 3: web OAuth

- `lib/oauth.ts`: providers, `signState` / `verifyState`, `authorizeUrl`, `exchange`
- routes `/api/social/[platform]/connect`, `/api/social/[platform]/callback`, `/api/social/tiktok/creator`, `/api/social/pinterest/boards`

### Task 4: worker publisher

- `apps/worker/src/social/{instagram,facebook,tiktok,youtube,pinterest}.ts`
- `publisher.ts`: `enqueueDue`, `claim`, `publishOne`, `finalize`, `reap`, `refreshIfNeeded`
- a separate loop in `index.ts`

### Task 5: UI

- `/redes`
- `/avisos`
- drawer auto-publish section with media upload and TikTok options
- carousel "Preparar para publicar"
- sidebar counter

### Task 6: verification

Smoke, deploy guide with app-review steps, fresh review, fixes, deliver.
