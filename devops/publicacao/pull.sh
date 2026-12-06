#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

environment=${1:-}
case "$environment" in staging|production) ;; *) exit 2 ;; esac
base=/srv/relaxabarber
repo=KauanH1300/RelaxaBarber
approval="/etc/relaxabarber/$environment.approved"
image_commit="$base/$environment/image.commit"
automatic="/etc/relaxabarber/$environment.automatic"
head_commit() {
  git ls-remote --exit-code "https://github.com/$repo.git" "$ref" | cut -f 1
}

if [[ -f "$automatic" ]]; then
  case "$environment" in
    staging) ref=refs/heads/staging ;;
    production) ref=refs/heads/main ;;
  esac
  commit=$(head_commit)
  [[ "$commit" =~ ^[a-f0-9]{40}$ ]]
  if [[ -s "$image_commit" && $(cat "$image_commit") == "$commit" ]]; then
    exit 0
  fi
  resultado=0
  python3 "$base/promocao.py" "$environment" "$commit" || resultado=$?
  if [[ "$resultado" == 2 ]]; then
    echo "Aguardando PR autorizado, staging saudável e publicação concluída: $environment $commit"
    exit 0
  fi
  [[ "$resultado" == 0 ]]
  digest=$(docker buildx imagetools inspect --format '{{.Manifest.Digest}}' \
    "ghcr.io/kauanh1300/relaxabarber-$environment:$commit")
else
  [[ -f "$approval" ]] || exit 0
  read -r ref commit digest extra < "$approval"
  [[ -z "$extra" ]]
fi
[[ "$commit" =~ ^[a-f0-9]{40}$ && "$digest" =~ ^sha256:[a-f0-9]{64}$ ]]
case "$environment:$ref" in
  staging:refs/heads/staging|staging:refs/heads/feat/devops-entrega-final|production:refs/heads/main) ;;
  *) echo 'Ref fora da política de promoção.' >&2; exit 2 ;;
esac

image="ghcr.io/kauanh1300/relaxabarber-$environment@$digest"
if [[ -s "$image_commit" && $(cat "$image_commit") == "$commit" &&
      -f "$base/$environment/image.current" && $(cat "$base/$environment/image.current") == "$image" ]]; then
  exit 0
fi
if [[ -f "$base/$environment/image.failed" && $(cat "$base/$environment/image.failed") == "$image" ]]; then
  echo "Digest em quarentena após falha no deploy: $image"
  exit 0
fi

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
if [[ -f "$automatic" && $(head_commit) != "$commit" ]]; then
  echo 'A branch avançou durante a verificação. O próximo ciclo avaliará o novo commit.'
  exit 0
fi
"$base/deploy.sh" "$environment" "$image"
printf '%s\n' "$commit" > "$image_commit.tmp"
mv "$image_commit.tmp" "$image_commit"
