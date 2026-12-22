#!/usr/bin/env bash
# Runs supabase/tests/rls.test.sql against a throwaway local Postgres with Supabase stand-ins.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin | tail -1)}"
DATA="$(mktemp -d)"; PORT="${PG_PORT:-54329}"
RUNAS=""; [ "$(id -u)" = "0" ] && { chown -R postgres "$DATA"; RUNAS="sudo -u postgres"; } || true
$RUNAS "$BIN/initdb" -D "$DATA" -A trust -U postgres >/dev/null
$RUNAS "$BIN/pg_ctl" -D "$DATA" -o "-p $PORT -k /tmp" -l "$DATA/log" start -w >/dev/null
trap '$RUNAS "$BIN/pg_ctl" -D "$DATA" stop -m fast >/dev/null; rm -rf "$DATA"' EXIT
PSQL="psql -h /tmp -p $PORT -U postgres -v ON_ERROR_STOP=1 -q"
$PSQL -c "create database t"
$PSQL -d t -f "$ROOT/supabase/tests/stub.sql"
for f in "$ROOT"/supabase/migrations/*.sql; do $PSQL -d t -f "$f"; done
for f in "$ROOT"/supabase/tests/rls*.test.sql; do $PSQL -d t -f "$f"; done
