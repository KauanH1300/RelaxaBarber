"""Expõe somente as leituras do Docker necessárias ao Agent 2."""
import http.client
import json
import os
import re
import socket
from http.server import BaseHTTPRequestHandler
from socketserver import ThreadingUnixStreamServer
from urllib.parse import unquote, urlencode, urlsplit


PREFIXOS = tuple(os.environ["DOCKER_MON_PREFIXOS"].split(","))
if not all(re.fullmatch(r"[a-z0-9][a-z0-9-]+-", prefixo) for prefixo in PREFIXOS):
    raise SystemExit("Prefixos Docker inválidos.")
LISTAGEM = "/containers/json?" + urlencode({
    "all": "true",
    "filters": json.dumps({"name": [f"^/{prefixo}" for prefixo in PREFIXOS]}),
})


class Docker(http.client.HTTPConnection):
    def connect(self):
        self.sock = socket.socket(socket.AF_UNIX)
        self.sock.settimeout(12)
        self.sock.connect("/docker.sock")


def consultar(path):
    con = Docker("localhost", timeout=12)
    try:
        con.request("GET", path)
        resp = con.getresponse()
        return resp.status, resp.headers.get("Content-Type", "application/json"), resp.read()
    finally:
        con.close()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        path = re.sub(r"^/v[0-9]+\.[0-9]+/", "/", urlsplit(self.path).path)
        try:
            status, tipo, corpo = self.responder(path)
        except (OSError, ValueError, http.client.HTTPException):
            self.send_error(502)
            return
        self.send_response(status)
        self.send_header("Content-Type", tipo)
        self.send_header("Content-Length", str(len(corpo)))
        self.end_headers()
        self.wfile.write(corpo)

    def responder(self, path):
        if path == "/_ping":
            return consultar(path)
        if path in {"/info", "/version"}:
            return consultar(path)
        if path != "/containers/json" and not re.fullmatch(r"/containers/[^/]+/(json|stats)", path):
            return 403, "text/plain", b"Forbidden"

        status, tipo, corpo = consultar(LISTAGEM)
        if status != 200:
            return status, tipo, corpo
        containers = [
            item for item in json.loads(corpo)
            if any(nome.lstrip("/").startswith(PREFIXOS) for nome in item["Names"])
        ]
        if path == "/containers/json":
            dados = [
                {chave: item[chave] for chave in ("Id", "Names", "Image", "State", "Status")}
                for item in containers
            ]
            return 200, tipo, json.dumps(dados).encode()

        _, _, nome, operacao = path.split("/")
        nome = unquote(nome).lstrip("/")
        alvo = next(
            (item["Id"] for item in containers if nome == item["Id"]
             or f"/{nome}" in item["Names"]),
            None,
        )
        if not alvo:
            return 404, "text/plain", b"Not found"
        if operacao == "stats":
            return consultar(f"/containers/{alvo}/stats?stream=false")
        status, tipo, corpo = consultar(f"/containers/{alvo}/json")
        if status != 200:
            return status, tipo, corpo
        item = json.loads(corpo)
        state = item["State"]
        state["Error"] = "Docker reportou uma falha." if state.get("Error") else ""
        if "Health" in state:
            state["Health"].pop("Log", None)
        dados = {chave: item[chave] for chave in ("Id", "Name", "Created", "RestartCount", "State")}
        return 200, tipo, json.dumps(dados).encode()


if __name__ == "__main__":
    destino = "/metricas/docker.sock"
    if os.path.exists(destino):
        os.unlink(destino)
    with ThreadingUnixStreamServer(destino, Handler) as server:
        os.chmod(destino, 0o666)
        server.serve_forever()
