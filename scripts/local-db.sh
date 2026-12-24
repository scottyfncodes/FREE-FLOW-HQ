#!/usr/bin/env bash
# Creates (or with --reset, recreates) a local development database and writes .env.local.
set -euo pipefail
cd "$(dirname "$0")/.."
DB="${1:-ffhq_dev}"; [ "$DB" = "--reset" ] && DB=ffhq_dev
PSQL=(psql -v ON_ERROR_STOP=1 -q -h localhost -U postgres)
export PGPASSWORD="${PGPASSWORD:-postgres}"
[[ " $* " == *" --reset "* ]] && "${PSQL[@]}" -c "drop database if exists $DB with (force)"
"${PSQL[@]}" -tc "select 1 from pg_database where datname='$DB'" | grep -q 1 || "${PSQL[@]}" -c "create database $DB"
export DATABASE_URL_OWNER="postgres://postgres:$PGPASSWORD@localhost:5432/$DB"
export DATABASE_URL="postgres://ffhq_app:ffhq_app@localhost:5432/$DB"
node scripts/migrate.mjs
[ -f .env.local ] || printf 'DATABASE_URL_OWNER=%s\nDATABASE_URL=%s\nFILES_DIR=.data/files\n' "$DATABASE_URL_OWNER" "$DATABASE_URL" > .env.local
