#!/usr/bin/env bash
# Full local check: unit tests, database isolation tests, type check and web build.
set -euo pipefail
cd "$(dirname "$0")/.."
pnpm install --frozen-lockfile >/dev/null
echo "▸ Pruebas (core, worker, web)"; pnpm -r test
echo "▸ Aislamiento de datos (RLS)"; bash scripts/test-rls.sh | grep "ALL RLS TESTS PASSED"
echo "▸ Tipos del worker"; (cd apps/worker && npx tsc --noEmit -p .)
echo "▸ Build de la web"; (cd apps/web && NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=build npx next build >/dev/null)
echo "✓ Todo en verde"
