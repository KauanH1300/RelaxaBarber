#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

environment=${1:-}
case "$environment" in staging|production) ;; *) exit 2 ;; esac
base=/srv/relaxabarber
approval="/etc/relaxabarber/$environment.approved"
[[ -f "$approval" ]] || exit 0

read -r ref commit digest extra < "$approval"
[[ -z "$extra" && "$commit" =~ ^[a-f0-9]{40}$ && "$digest" =~ ^sha256:[a-f0-9]{64}$ ]]
case "$environment:$ref" in
  staging:refs/heads/staging|staging:refs/heads/feat/devops-entrega-final|production:refs/heads/main) ;;
  *) echo 'Ref fora da política de promoção.' >&2; exit 2 ;;
esac

image="ghcr.io/kauanh1300/relaxabarber-$environment@$digest"
if [[ -f "$base/$environment/image.current" && $(cat "$base/$environment/image.current") == "$image" ]]; then
  exit 0
fi
if [[ -f "$base/$environment/image.failed" && $(cat "$base/$environment/image.failed") == "$image" ]]; then
  echo "Digest em quarentena após falha no deploy: $image"
  exit 0
fi

repo=KauanH1300/RelaxaBarber
workflow="$repo/.github/workflows/devops-deploy.yml"
bundle=$(mktemp --suffix=.jsonl)
trap 'rm -f -- "$bundle"' EXIT
curl --fail --silent --show-error --max-time 30 \
  "https://api.github.com/repos/$repo/attestations/$digest" \
  | python3 -c 'import json, sys; [print(json.dumps(item["bundle"])) for item in json.load(sys.stdin)["attestations"]]' \
  > "$bundle"
[[ -s "$bundle" ]]
echo "Verificando $environment $ref $commit $image"
gh attestation verify "oci://$image" --repo "$repo" --bundle "$bundle" \
  --signer-workflow "$workflow" --source-ref "$ref" --source-digest "$commit" \
  --signer-digest "$commit" --deny-self-hosted-runners
"$base/deploy.sh" "$environment" "$image"
