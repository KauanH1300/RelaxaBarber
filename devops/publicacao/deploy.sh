#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

environment=${1:-}
candidate=${2:-}
case "$environment" in staging|production) ;; *) exit 2 ;; esac
prefix="ghcr.io/kauanh1300/relaxabarber-$environment@sha256:"
[[ "$candidate" == "$prefix"* && "${candidate#"$prefix"}" =~ ^[a-f0-9]{64}$ ]] || exit 2
cd /srv/relaxabarber
deploy_dir=$PWD
exec 9>"$deploy_dir/deploy.lock"
flock -n 9

cd "$deploy_dir/$environment"
files=(-f compose.publicacao.yml)
if [[ -f compose.local.yml ]]; then
  files+=(-f compose.local.yml)
fi
compose() {
  APP_IMAGE="$image" docker compose -p "relaxabarber-$environment" \
    --env-file settings.env "${files[@]}" "$@" </dev/null
}
probe() {
  local endpoint status
  for endpoint in / /health /ready; do
    status=$(curl --fail --silent --show-error --max-time 8 --retry 4 \
      -o /dev/null -w '%{http_code}' "https://$public_host$endpoint") || return 1
    [[ "$status" == 200 ]] || return 1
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
if [[ "$previous" == "$candidate" ]]; then
  probe
  exit
fi
compose config --quiet
docker pull "$image"
compose up -d --wait --wait-timeout 90 banco
before=$(revision)
[[ -n "$before" ]]
expected=$(compose run -T --rm --no-deps migrar alembic heads | awk '$2 == "(head)" {print $1}')
[[ "$expected" =~ ^[a-f0-9]{12}$ ]]
if [[ "$before" != vazio && "$before" != "$expected" ]]; then
  echo "Migração de $before para $expected exige manutenção com backup e recuperação ensaiada." >&2
  exit 1
fi
mkdir -p backups
backup="backups/$(date -u +%Y%m%dT%H%M%S%NZ).dump"
compose exec -T --user postgres banco pg_dump -Fc -d relaxabarber_academico >"$backup.tmp"
mv "$backup.tmp" "$backup"

recover() {
  local after
  after=$(revision) || after=unknown
  if [[ -n "$previous" && "$before" == "$after" ]]; then
    image=$previous
    if compose up -d --pull never --no-deps --wait --wait-timeout 90 api && probe; then
      echo "Imagem anterior recuperada." >&2
    else
      echo "Falha ao recuperar a imagem anterior: $previous" >&2
    fi
  else
    echo "Revisão mudou ou não foi confirmada. Preserve o banco e revise $backup antes de restaurar." >&2
  fi
  printf '%s\n' "$candidate" > image.failed.tmp
  mv image.failed.tmp image.failed
  exit 1
}
compose run -T --rm --no-deps migrar || recover
compose up -d --no-deps --wait --wait-timeout 90 api && probe || recover
printf '%s\n' "$image" > image.current.tmp
mv image.current.tmp image.current
echo "Deploy saudável: $environment $image esquema=$expected"
