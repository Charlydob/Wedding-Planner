#!/bin/sh
set -eu
umask 077
directory=${1:?Indica un directorio privado de backups}
mkdir -p "$directory"
name="wedding-$(date -u +%Y%m%dT%H%M%SZ)-$$.sqlite"
remote="/data/$name"
local="$directory/$name"
docker compose exec -T app node backup.mjs "$remote"
trap 'docker compose exec -T app rm -f -- "$remote" >/dev/null; rm -f -- "$local.partial"' EXIT
docker compose cp "app:$remote" "$local.partial"
chmod 600 "$local.partial"
mv -- "$local.partial" "$local"
printf '%s\n' "$local"
