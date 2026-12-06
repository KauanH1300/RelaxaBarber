#!/usr/bin/env bash
# Prepara arquivos, redes e certificados. Execute localmente na VM Ubuntu, com Docker já instalado.
set -Eeuo pipefail
umask 077
[[ $EUID == 0 && $# == 3 ]] || { echo "Uso: sudo bash $0 USUARIO_DEPLOY HOST_STAGING HOST_PRODUCAO" >&2; exit 2; }
deploy_user=$1
staging_host=$2
production_host=$3
[[ "$deploy_user" != root && "$staging_host" != "$production_host" ]]
for host in "$staging_host" "$production_host"; do
  [[ "$host" =~ ^[a-zA-Z0-9]([a-zA-Z0-9.-]*[a-zA-Z0-9])?\.[a-zA-Z]{2,}$ ]] || exit 2
done
id "$deploy_user" >/dev/null
for tool in docker openssl curl flock; do
  command -v "$tool" >/dev/null || { echo "Dependência ausente: $tool" >&2; exit 2; }
done
docker compose version
docker info >/dev/null
repo=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)
base=/srv/relaxabarber
src=$repo/devops/publicacao
install -d -m 0750 -o "$deploy_user" "$base"
install -m 0755 "$src/deploy.sh" "$base/deploy.sh"

preparar() {
  local ambiente=$1 host=$2 rede=$3 proxy=$4
  local dir="$base/$ambiente" network="relaxabarber-borda-$1"
  install -d -m 0700 -o "$deploy_user" "$dir"
  if [[ -e "$dir/settings.env" ]]; then
    grep -Fxq "DEPLOY_ENV=$ambiente" "$dir/settings.env"
    grep -Fxq "PUBLIC_HOST=$host" "$dir/settings.env"
    grep -Fxq "PROXY_IP=$proxy" "$dir/settings.env"
  fi
  if docker network inspect "$network" >/dev/null 2>&1; then
    [[ $(docker network inspect -f '{{(index .IPAM.Config 0).Subnet}}' "$network") == "$rede" ]]
  else
    docker network create --subnet "$rede" "$network" >/dev/null
  fi
  install -m 0644 "$src/compose.publicacao.yml" "$src/pg_hba.conf" "$src/operacao.py" \
    "$repo/devops/postgres/10-papeis.sql" "$repo/backend/integration_tests/runtime_roles.py" "$dir/"
  if [[ ! -e "$dir/settings.env" ]]; then
    {
      printf 'DEPLOY_ENV=%s\nPUBLIC_HOST=%s\nPROXY_IP=%s\n' "$ambiente" "$host" "$proxy"
      for key in APP_SECRET_KEY DB_ADMIN_PASSWORD DB_APP_PASSWORD; do
        printf '%s=%s\n' "$key" "$(openssl rand -hex 32)"
      done
    } >"$dir/settings.env"
  fi
  touch "$dir/runtime.env"
  chown "$deploy_user" "$dir/settings.env" "$dir/runtime.env"
  chmod 0600 "$dir/settings.env" "$dir/runtime.env"
  install -d -m 0755 "$dir/tls"
  if [[ -s "$dir/tls/server.crt" && -s "$dir/tls/server.key" && -s "$dir/tls/ca.crt" ]]; then
    return
  fi
  if [[ -e "$dir/tls/server.crt" || -e "$dir/tls/server.key" || -e "$dir/tls/ca.crt" || -e "$dir/ca.key" ]]; then
    echo "TLS parcial em $dir. Confira os arquivos antes de repetir." >&2
    exit 1
  fi
  local tmp
  tmp=$(mktemp -d)
  (
    trap 'rm -rf -- "$tmp"' EXIT
    cd "$tmp"
    openssl req -x509 -newkey rsa:2048 -nodes -days 365 -subj "/CN=RelaxaBarber PostgreSQL $ambiente" -keyout ca.key -out ca.crt
    openssl req -new -newkey rsa:2048 -nodes -subj /CN=banco -keyout server.key -out server.csr
    printf 'subjectAltName=DNS:banco\nextendedKeyUsage=serverAuth\n' > server.ext
    openssl x509 -req -in server.csr -CA ca.crt -CAkey ca.key -CAcreateserial -days 90 -extfile server.ext -out server.crt
    install -m 0644 ca.crt server.crt "$dir/tls/"
    install -m 0600 server.key "$dir/tls/"
    install -m 0600 ca.key "$dir/"
  )
}

preparar staging "$staging_host" 172.30.70.0/24 172.30.70.2
preparar production "$production_host" 172.30.71.0/24 172.30.71.2
install -d -m 0750 -o "$deploy_user" "$base/borda"
install -m 0644 "$src/compose.borda.yml" "$src/Caddyfile" "$base/borda/"
if [[ ! -e "$base/borda/.env" ]]; then
  printf 'STAGING_HOST=%s\nPRODUCTION_HOST=%s\nSTAGING_PROXY_IP=172.30.70.2\nPRODUCTION_PROXY_IP=172.30.71.2\n' \
    "$staging_host" "$production_host" >"$base/borda/.env"
fi
grep -Fxq "STAGING_HOST=$staging_host" "$base/borda/.env"
grep -Fxq "PRODUCTION_HOST=$production_host" "$base/borda/.env"
chown "$deploy_user" "$base/borda/.env"
echo 'Arquivos instalados. Configure DNS, SSH e SMTP antes de iniciar o Caddy ou habilitar deploy.'
