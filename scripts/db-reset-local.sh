#!/usr/bin/env bash
# Recria o banco de teste local e aplica todas as migrations (uso em desenvolvimento/testes)
set -euo pipefail
DB=${TEST_DB:-motomania_test}
cd "$(dirname "$0")/.."
su postgres -c "psql -q -c 'drop database if exists $DB' -c 'create database $DB'" >/dev/null
su postgres -c "psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/tests/shim_supabase_local.sql" >/dev/null
for f in supabase/migrations/*.sql; do
  su postgres -c "psql -q -v ON_ERROR_STOP=1 -d $DB -f $f" >/dev/null || { echo "FALHOU: $f"; exit 1; }
done
echo "ok: $DB"
