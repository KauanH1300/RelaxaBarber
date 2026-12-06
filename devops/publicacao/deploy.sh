#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

environment=${1:-}
candidate=${2:-}
case "$environment" in staging|production) ;; *) exit 2 ;; esac
[[ "$candidate" =~ ^ghcr\.io/[a-z0-9._/-]+@sha256:[0-9a-f]{64}$ ]] || exit 2
cd /srv/relaxabarber
deploy_dir=$PWD
exec 9>"$deploy_dir/$environment/deploy.lock"
flock -n 9

cd "$deploy_dir/$environment"
compose() {
  APP_IMAGE="$image" docker compose -p "relaxabarber-$environment" \
    --env-file settings.env -f compose.publicacao.yml "$@"
}
probe() {
  local endpoint
  for endpoint in / /health /ready; do
    curl --fail --silent --show-error --max-time 8 --retry 4 \
      "https://$public_host$endpoint" >/dev/null || return 1
  done
}
revision() {
  local table
  table=$(compose exec -T --user postgres banco psql -X -At -v ON_ERROR_STOP=1 \
    -d relaxabarber_academico -c "SELECT to_regclass('public.alembic_version')") || return 1
  if [[ -z "$table" ]]; then
    echo vazio
    return
  fi
  compose exec -T --user postgres banco psql -X -At -v ON_ERROR_STOP=1 \
    -d relaxabarber_academico -c 'TABLE public.alembic_version'
}

public_host=$(sed -n 's/^PUBLIC_HOST=//p' settings.env)
[[ "$public_host" =~ ^[a-zA-Z0-9][a-zA-Z0-9.-]+$ ]] || exit 2
grep -Fxq "DEPLOY_ENV=$environment" settings.env
previous=$(cat image.current 2>/dev/null || :)
image=$candidate
compose config --quiet
docker pull "$image"
compose up -d --wait --wait-timeout 90 banco
before=$(revision)
[[ -n "$before" ]]
mkdir -p backups
backup="backups/$(date -u +%Y%m%dT%H%M%SZ).dump"
compose exec -T --user postgres banco pg_dump -Fc -d relaxabarber_academico >"$backup.tmp"
mv "$backup.tmp" "$backup"

recover() {
  local after
  after=$(revision) || after=unknown
  if [[ -n "$previous" && "$before" == "$after" ]]; then
    image=$previous
    if compose up -d --no-deps --wait --wait-timeout 90 api && probe; then
      echo "Imagem anterior recuperada." >&2
    fi
  else
    echo "Revisão mudou ou não foi confirmada. Preserve o banco e revise $backup antes de restaurar." >&2
  fi
  exit 1
}
compose run --rm --no-deps migrar || recover
compose up -d --no-deps --wait --wait-timeout 90 api && probe || recover
printf '%s\n' "$image" > image.current.tmp
mv image.current.tmp image.current
find backups -maxdepth 1 -type f -name '*.dump' -mtime +3 -delete
