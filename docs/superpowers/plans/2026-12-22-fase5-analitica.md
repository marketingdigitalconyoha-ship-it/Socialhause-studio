# SOCIALHAUS STUDIO Fase 5 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** Metrics sync from Instagram, Facebook, TikTok and YouTube; tracked links; Hotmart sales; an analytics dashboard; AI recommendations grounded in the user's own numbers.

**Spec:** `docs/2026-12-22-fase5-analitica-design.md`

## Global Constraints

- Missing metrics are `null` and shown as "sin dato", never 0.
- AI analysis needs at least 5 publications with metrics; below that, no credit is used.
- Every number in a recommendation's `why` must appear in the summary sent to the AI (±1 % rounding); otherwise retry once.
- Never store buyer PII. Store only the Hottok as a SHA-256 hash.
- Link targets must be `https://`.

## Review Focus

1. A network returns no metric for a post → `null`, excluded from averages, not counted as 0. (T1)
2. Follower snapshots with gaps → new followers = last − first in the period, per platform, never negative from missing days. (T1)
3. A forged Hotmart webhook (wrong key or wrong Hottok), or a replayed transaction → rejected or idempotent. (T2)
4. User B reads A's metrics, links or sales, or a link redirects to a URL its owner did not save → denied. (T2)
5. The AI invents a number → retried, then rejected. (T1)

### Task 1: core analytics

`packages/core/src/analytics.ts`:
- `summarize(input)` → KPIs, daily series, breakdowns, top posts
- `insightsPrompt(summary)`
- `validateInsights(x, allowedNumbers)`
- `numbersIn(text)`

### Task 2: DB 0005

- tables `post_metric_snapshots`, `account_stats`, `tracked_links`, `link_clicks`, `sales_integrations`, `sales`, `insights_reports`
- RPCs `track_click`, `record_hotmart_event`, `set_hotmart_hottok`
- tests in `rls5`

### Task 3: worker stats

- `apps/worker/src/stats/{instagram,facebook,tiktok,youtube}.ts`
- `stats.ts` with `statsTick`
- a separate loop
- OAuth scopes updated

### Task 4: web

- routes `/l/[code]`, `/api/webhooks/hotmart/[key]`, `/api/insights`
- pages `/analitica`, `/enlaces`, `/ventas`
- carousel `topic` query param
- sidebar

### Task 5: verification

Smoke, docs, fresh review, fixes, deliver.
