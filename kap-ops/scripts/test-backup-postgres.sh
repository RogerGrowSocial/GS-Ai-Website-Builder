#!/usr/bin/env bash
# Disposable CI database ONLY; never run against an existing business database.
set -euo pipefail
umask 077
[[ "${PGHOST:-}" == 127.0.0.1 && "${PGUSER:-}" == kap_backup_ci && "${PGDATABASE:-}" == kap_backup_source_ci && "${KAP_BACKUP_TEST_ONLY:-}" == yes ]] || { echo 'Refusing non-CI database'; exit 1; }
export PGSSLMODE=disable
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
base=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
psql -X -v ON_ERROR_STOP=1 <<'SQL'
CREATE TABLE public.kap_backup_fixture (id integer PRIMARY KEY, label text NOT NULL);
INSERT INTO public.kap_backup_fixture VALUES (1,'sandbox order'),(2,'sandbox return');
SQL
mkdir "$work/archives"
bash "$base/backup-postgres.sh" "$work/archives"
shopt -s nullglob
archives=("$work"/archives/kap-postgres-*)
[[ ${#archives[@]} -eq 1 ]]
archive=${archives[0]}
[[ -s "$archive/database.dump" && -s "$archive/archive-toc.txt" ]]
(cd "$archive" && sha256sum -c SHA256SUMS)
[[ $(stat -c %a "$archive/database.dump") == 600 ]]
createdb kap_backup_restore_ci
pg_restore --exit-on-error --no-owner --no-acl --dbname=kap_backup_restore_ci "$archive/database.dump"
expected='1:sandbox order,2:sandbox return'
query="SELECT string_agg(id::text || ':' || label, ',' ORDER BY id) FROM public.kap_backup_fixture"
[[ $(psql -X -At -v ON_ERROR_STOP=1 -c "$query") == "$expected" ]]
[[ $(psql -X -At -v ON_ERROR_STOP=1 -d kap_backup_restore_ci -c "$query") == "$expected" ]]
mkdir "$work/failed"
if PGDATABASE=kap_nonexistent_ci bash "$base/backup-postgres.sh" "$work/failed"; then
  echo 'Unexpected dump success'; exit 1
fi
[[ -z $(find "$work/failed" -mindepth 1 -print -quit) ]]
echo 'PASS: PostgreSQL 18 synthetic backup, archive integrity, private file, isolated restore, source unchanged, failed-dump cleanup'
