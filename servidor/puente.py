#!/usr/bin/env python3
"""POSTULA - puente de Lima (v6).
Recibe consultas solo desde el Worker postula-catalogo (por el túnel privado de Cloudflare, en 127.0.0.1)
y las hace desde la IP fija de este servidor en Perú.
- /careerjet : API de socios de Careerjet (la clave llega en cada consulta y no se guarda).
- /estado    : páginas públicas de los portales de empleo del Estado (lista cerrada de dominios).
- /empresa   : API pública de empleos de empresas que solo responden desde el Perú (lista cerrada).
No guarda claves ni datos personales y no registra las consultas."""
import http.server, urllib.request, urllib.error, urllib.parse, socketserver, gzip, os, time, subprocess

DESTINOS = {"/careerjet": "https://search.api.careerjet.net/v4/query"}
PERMITIDOS = {"locale_code", "keywords", "location", "page_size", "page", "sort", "user_ip", "user_agent", "contract_type", "work_hours", "radius", "offset"}
SUFIJOS_ESTADO = ("servir.gob.pe", "empleosperu.gob.pe", "trabajo.gob.pe", "gob.pe")
# Portales de empleo de empresas que no responden fuera del Perú (lista cerrada: host -> ruta permitida)
EMPRESAS = {"egjl.fa.us6.oraclecloud.com": "/hcmRestApi/resources/latest/recruitingCEJobRequisitions"}
ARCHIVO_TP = "/var/lib/postula/talentoperu.json"
ARCHIVO_PR = "/var/lib/postula/practicas.json"

def dominio_estado(host):
    return any(host == s or host.endswith("." + s) for s in SUFIJOS_ESTADO)
UA = "POSTULA-puente/3.0 (+agregador de empleo; contacto via SERVIR/MTPE)"

class Puente(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        return self.atender("GET", None)

    def do_POST(self):
        largo = int(self.headers.get("Content-Length") or 0)
        return self.atender("POST", self.rfile.read(largo) if largo else b"")

    def atender(self, metodo, cuerpo):
        ruta, _, qs = self.path.partition("?")
        if ruta == "/salud":
            return self.responder(200, b'{"ok":true,"v":6}')
        if ruta == "/lectores":
            import json as _j
            info = {}
            try:
                with open("/var/lib/postula/sinc/ultimo.log", encoding="utf-8") as fh:
                    info["sincronizacion"] = fh.read()[-2000:]
            except Exception:
                info["sincronizacion"] = None
            for n in ("talentoperu", "practicas"):
                try:
                    with open("/var/lib/postula/%s.estado.json" % n, encoding="utf-8") as fh:
                        info[n] = _j.load(fh)
                except Exception:
                    info[n] = None
                info[n + "_corriendo"] = os.path.exists("/var/lib/postula/%s.corriendo" % n)
                try:
                    with open("/var/lib/postula/%s.salida.txt" % n, encoding="utf-8", errors="replace") as fh:
                        info[n + "_salida"] = fh.read()[-1500:]
                except Exception:
                    info[n + "_salida"] = None
                info[n + "_servicio"] = subprocess.run(["/usr/bin/systemctl", "is-active", "postula-%s.service" % n], capture_output=True, text=True).stdout.strip()
            return self.responder(200, _j.dumps(info, ensure_ascii=False).encode())
        if ruta == "/relanzar":
            n = dict(urllib.parse.parse_qsl(qs)).get("l", "")
            if n not in ("talentoperu", "practicas"):
                return self.responder(400, b'{"error":"lector desconocido"}')
            marca = "/var/lib/postula/%s.corriendo" % n
            if subprocess.run(["/usr/bin/systemctl", "is-active", "--quiet", "postula-%s.service" % n]).returncode == 0 or (os.path.exists(marca) and time.time() - os.path.getmtime(marca) < 1800):
                return self.responder(409, b'{"error":"ya se esta leyendo"}')
            open(marca, "w").close()
            subprocess.Popen(["/bin/sh", "-c", "/usr/bin/python3 /opt/postula/%s.py > /var/lib/postula/%s.salida.txt 2>&1; rm -f %s" % (n, n, marca)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
            return self.responder(202, b'{"ok":true}')
        if ruta == "/practicas":
            try:
                with open(ARCHIVO_PR, "rb") as fh:
                    return self.responder(200, fh.read())
            except FileNotFoundError:
                return self.responder(404, b'{"error":"todavia no hay lectura de practicas"}')
        if ruta == "/talentoperu":
            try:
                with open(ARCHIVO_TP, "rb") as fh:
                    return self.responder(200, fh.read())
            except FileNotFoundError:
                return self.responder(404, b'{"error":"todavia no hay lectura de Talento Peru"}')
        if ruta == "/careerjet" and metodo == "GET":
            params = [(k, v) for k, v in urllib.parse.parse_qsl(qs) if k in PERMITIDOS]
            url = DESTINOS[ruta] + "?" + urllib.parse.urlencode(params)
            cab = {"Accept": "application/json", "User-Agent": "POSTULA-puente/2.0"}
            for h in ("Authorization", "Referer"):
                if self.headers.get(h):
                    cab[h] = self.headers[h]
            return self.pedir(url, cab, None, "GET")
        if ruta == "/estado":
            url = dict(urllib.parse.parse_qsl(qs)).get("url", "")
            host = urllib.parse.urlparse(url).hostname or ""
            if not url.startswith("https://") or not dominio_estado(host):
                return self.responder(403, b'{"error":"dominio no permitido"}')
            cab = {"User-Agent": UA, "Accept": self.headers.get("Accept") or "text/html,application/json,*/*", "Accept-Language": "es-PE,es;q=0.9"}
            if self.headers.get("Content-Type"):
                cab["Content-Type"] = self.headers["Content-Type"]
            return self.pedir(url, cab, cuerpo, metodo)
        if ruta == "/empresa" and metodo == "GET":
            url = dict(urllib.parse.parse_qsl(qs)).get("url", "")
            p = urllib.parse.urlparse(url)
            if p.scheme != "https" or p.hostname not in EMPRESAS or not p.path.startswith(EMPRESAS[p.hostname]):
                return self.responder(403, b'{"error":"destino no permitido"}')
            cab = {"User-Agent": "Mozilla/5.0 (compatible; POSTULA/1.0; +https://postulaapp.com)", "Accept": "application/json", "Accept-Language": "es-PE,es;q=0.9"}
            return self.pedir(url, cab, None, "GET")
        return self.responder(404, b'{"error":"no existe"}')

    def pedir(self, url, cab, cuerpo, metodo):
        cab["Accept-Encoding"] = "gzip"
        try:
            req = urllib.request.Request(url, data=cuerpo, headers=cab, method=metodo)
            with urllib.request.urlopen(req, timeout=20) as r:
                datos = r.read()
                if r.headers.get("Content-Encoding") == "gzip":
                    datos = gzip.decompress(datos)
                return self.responder(r.status, datos, r.headers.get("Content-Type"))
        except urllib.error.HTTPError as e:
            return self.responder(e.code, e.read()[:4000])
        except Exception as e:
            return self.responder(502, ('{"error":"%s"}' % type(e).__name__).encode())

    def responder(self, estado, cuerpo, tipo=None):
        self.send_response(estado)
        self.send_header("Content-Type", tipo or "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(cuerpo)))
        self.end_headers()
        self.wfile.write(cuerpo)

    def log_message(self, *a):
        pass  # no registrar consultas (pueden contener la IP del usuario)

class Servidor(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True

if __name__ == "__main__":
    Servidor(("127.0.0.1", 8787), Puente).serve_forever()
