#!/usr/bin/env bash
# Run from a trusted host with PostgreSQL 18 client tools and authorized access.
# Supply PGHOST, PGPORT, PGDATABASE, PGUSER and credentials via a protected PGPASSFILE.
set -euo pipefail
umask 077
: "${PGHOST:?Set PGHOST}" "${PGDATABASE:?Set PGDATABASE}" "${PGUSER:?Set PGUSER}"
: "${1:?Supply a private backup directory outside the repository}"
export PGSSLMODE="${PGSSLMODE:-verify-full}"
for cmd in pg_dump pg_restore sha256sum mktemp; do command -v "$cmd" >/dev/null; done
mkdir -p -- "$1"
[[ -d "$1" && ! -L "$1" ]] || exit 1
# Use a private subdirectory; never write credentials or dump contents to stdout.
work=$(mktemp -d "$1/kap-postgres-XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
pg_dump --no-password --format=custom --file="$work/database.dump"
[[ -s "$work/database.dump" ]]
pg_restore --list "$work/database.dump" > "$work/archive-toc.txt"
[[ -s "$work/archive-toc.txt" ]]
(cd "$work" && sha256sum database.dump > SHA256SUMS && sha256sum -c SHA256SUMS)
trap - EXIT
printf 'Archive and checksum verified: %s\n' "$work"
printf 'A separate isolated restore test is still required.\n'
