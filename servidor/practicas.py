#!/usr/bin/env python3
"""POSTULA - lector diario de Talento Perú (SERVIR).
Recorre el listado público de convocatorias del Estado con una pausa entre páginas
y guarda el resultado en /var/lib/postula/practicas.json para que el Worker lo lea.
Uso: talentoperu.py [max_paginas]"""
import http.cookiejar, urllib.request, urllib.error, urllib.parse, re, json, time, sys, html as H, os, datetime

URL = "https://app.servir.gob.pe/DifusionOfertasExterno/faces/consultas/modalidades_formativas.xhtml"
UA = "POSTULA-puente/2.0 (+agregador de empleo; contacto via SERVIR)"
SALIDA = "/var/lib/postula/practicas.json"
PAUSA = 1.2

jar = http.cookiejar.CookieJar()
op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))

def pedir(datos=None):
    cab = {"User-Agent": UA, "Accept-Language": "es-PE,es;q=0.9"}
    if datos is not None:
        cab.update({"Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", "Faces-Request": "partial/ajax", "X-Requested-With": "XMLHttpRequest", "Accept": "application/xml, text/xml, */*; q=0.01"})
        datos = urllib.parse.urlencode(datos).encode()
    # si el portal de SERVIR está caído (5xx) o no responde, se reintenta con esperas crecientes
    esperas = [30, 60, 120, 300, 600]
    for i in range(len(esperas) + 1):
        try:
            with op.open(urllib.request.Request(URL, data=datos, headers=cab), timeout=40) as r:
                return r.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as e:
            if e.code < 500 or i == len(esperas):
                raise
        except (urllib.error.URLError, TimeoutError, ConnectionError):
            if i == len(esperas):
                raise
        time.sleep(esperas[i])

def limpiar(s):
    return re.sub(r"\s+", " ", H.unescape(re.sub(r"<[^>]+>", " ", s or ""))).strip()

def campo(bloque, etiqueta):
    m = re.search(r"\s+".join(map(re.escape, etiqueta.split())) + r"\s*</div>\s*<div[^>]*detalle-sp[^>]*>([\s\S]*?)</div>", bloque)
    return limpiar(m.group(1)) if m else ""

def ofertas_de(html):
    salida = []
    for b in html.split('class="col-sm-12 cuadro-vacantes"')[1:]:
        puesto = limpiar((re.search(r'titulo-vacante[^>]*>\s*<label>([\s\S]*?)</label>', b) or [None, ""])[1])
        entidad = limpiar((re.search(r'nombre-entidad[^>]*>([\s\S]*?)</div>', b) or [None, ""])[1])
        if not puesto:
            continue
        salida.append({"puesto": puesto, "entidad": entidad, "tipo": campo(b, "Tipo de Modalidad:"),
            "ubicacion": campo(b, "Ubicación:"), "convocatoria": campo(b, "Número de Convocatoria:"),
            "vacantes": campo(b, "Número de Vacante:"), "inicio": campo(b, "Inicio de Publicación:"), "fin": campo(b, "Cierre de Publicación:")})
    return salida

def formulario(html):
    """Campos del formulario frmLstModFormativas para la siguiente página."""
    f = re.search(r'<form id="frmLstModFormativas"[\s\S]*?</form>', html)
    cuerpo = f.group(0) if f else html
    datos = {}
    for m in re.finditer(r'<input([^>]*)>', cuerpo):
        a = m.group(1)
        nombre = re.search(r'name="([^"]+)"', a); tipo = re.search(r'type="([^"]+)"', a)
        if not nombre or (tipo and tipo.group(1) in ("submit", "button", "image")):
            continue
        if tipo and tipo.group(1) in ("checkbox", "radio") and "checked" not in a:
            continue
        valor = re.search(r'value="([^"]*)"', a)
        datos[H.unescape(nombre.group(1))] = H.unescape(valor.group(1)) if valor else ""
    for m in re.finditer(r'<select[^>]*name="([^"]+)"[^>]*>([\s\S]*?)</select>', cuerpo):
        sel = re.search(r'<option[^>]*selected[^>]*value="([^"]*)"', m.group(2)) or re.search(r'<option[^>]*value="([^"]*)"', m.group(2))
        datos[m.group(1)] = sel.group(1) if sel else ""
    sig = re.search(r'<button id="([^"]+)"[^>]*>(?:(?!</button>)[\s\S])*?Sig\.\s*</span>', cuerpo)
    return datos, (sig.group(1) if sig else None)

def viewstate(xml, anterior):
    m = re.search(r'ViewState[^"]*"[^>]*><!\[CDATA\[([^\]]+)\]\]>', xml)
    return m.group(1) if m else anterior

def pagina_txt(html):
    m = re.search(r"Página\s+(\d+)\s+de\s+(\d+)", limpiar(html))
    return (int(m.group(1)), int(m.group(2))) if m else (None, None)

def main():
    maximo = int(sys.argv[1]) if len(sys.argv) > 1 else 1000
    html = pedir()
    todas, vistas = [], set()
    def sumar(lista):
        n = 0
        for o in lista:
            k = (o["puesto"], o["entidad"], o["convocatoria"], o["ubicacion"])
            if k not in vistas:
                vistas.add(k); todas.append(o); n += 1
        return n
    sumar(ofertas_de(html))
    actual, total = pagina_txt(html)
    datos, sig = formulario(html)
    vs = datos.get("javax.faces.ViewState", "")
    paginas = 1
    while sig and total and actual and actual < total and paginas < maximo:
        time.sleep(PAUSA)
        d = dict(datos)
        d.update({"javax.faces.partial.ajax": "true", "javax.faces.source": sig, "javax.faces.partial.execute": "@all",
                  "javax.faces.partial.render": "frmLstModFormativas:mensaje frmLstModFormativas", sig: sig, "javax.faces.ViewState": vs})
        try:
            xml = pedir(d)
        except Exception as e:
            print("error en página", actual + 1, type(e).__name__); break
        cuerpo = "".join(re.findall(r"<!\[CDATA\[([\s\S]*?)\]\]>", xml)) or xml
        nuevo, _ = pagina_txt(cuerpo)
        if not nuevo or nuevo <= actual:
            print("la paginación no avanzó en", actual); break
        actual = nuevo; paginas += 1
        sumar(ofertas_de(cuerpo))
        vs = viewstate(xml, vs)
        d2, sig2 = formulario(cuerpo)
        if d2: datos.update(d2)
        sig = sig2 or sig
    resultado = {"generado": datetime.datetime.utcnow().isoformat() + "Z", "paginas": paginas, "total_paginas": total, "ofertas": todas}
    os.makedirs(os.path.dirname(SALIDA), exist_ok=True)
    tmp = SALIDA + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(resultado, fh, ensure_ascii=False)
    os.replace(tmp, SALIDA)
    print(f"Prácticas del Estado: {len(todas)} convocatorias en {paginas} de {total} páginas")

def _estado(ok, **datos):
    """Deja el resultado de la última lectura para que el puente lo informe (sin datos personales)."""
    try:
        os.makedirs(os.path.dirname(SALIDA), exist_ok=True)
        with open("/var/lib/postula/practicas.estado.json", "w", encoding="utf-8") as fh:
            json.dump({"ok": ok, "fecha": datetime.datetime.utcnow().isoformat() + "Z", **datos}, fh, ensure_ascii=False)
    except Exception:
        pass

if __name__ == "__main__":
    try:
        main()
        _estado(True)
    except Exception as e:
        import traceback
        _estado(False, error=f"{type(e).__name__}: {e}"[:300], detalle=traceback.format_exc()[-1500:])
        raise
