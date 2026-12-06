"""Autoriza o commit atual a partir do PR mesclado e do workflow publicado."""

import json
import sys
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

REPO = "KauanH1300/RelaxaBarber"
BASE = Path("/srv/relaxabarber")


def consultar(recurso, **filtros):
    url = f"https://api.github.com/repos/{REPO}/{recurso}"
    if filtros:
        url += "?" + urlencode(filtros)
    with urlopen(url, timeout=15) as resposta:
        return json.load(resposta)


def autorizado(ambiente, commit):
    origem, destino = {"staging": ("develop", "staging"), "production": ("staging", "main")}[ambiente]
    prs = consultar(f"commits/{commit}/pulls", per_page=100)
    for pr in prs:
        if (
            pr["merged_at"]
            and pr["merge_commit_sha"] == commit
            and (pr["head"]["ref"], pr["base"]["ref"]) == (origem, destino)
            and (pr["head"].get("repo") or {}).get("full_name") == REPO
        ):
            break
    else:
        return False

    if ambiente == "production":
        staging = BASE / "staging" / "image.commit"
        if not staging.is_file() or staging.read_text().strip() != pr["head"]["sha"]:
            return False

    execucoes = consultar(
        "actions/workflows/devops-deploy.yml/runs",
        branch=destino,
        head_sha=commit,
        event="push",
        status="success",
        per_page=5,
    )
    for execucao in execucoes["workflow_runs"]:
        tarefas = consultar(f"actions/runs/{execucao['id']}/jobs", filter="latest")
        if any(job["name"] == "publish" and job["conclusion"] == "success" for job in tarefas["jobs"]):
            return True
    return False


if __name__ == "__main__":
    sys.exit(0 if autorizado(*sys.argv[1:]) else 2)
