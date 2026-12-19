#!/usr/bin/env python3
"""POSTULA - lector diario de Talento Perú (SERVIR).
Recorre el listado público de convocatorias del Estado con una pausa entre páginas
y guarda el resultado en /var/lib/postula/talentoperu.json para que el Worker lo lea.
Uso: talentoperu.py [max_paginas]"""
import http.cookiejar, urllib.request, urllib.error, urllib.parse, re, json, time, sys, html as H, os, datetime

URL = "https://app.servir.gob.pe/DifusionOfertasExterno/faces/consultas/ofertas_laborales.xhtml"
UA = "POSTULA-puente/2.0 (+agregador de empleo; contacto via SERVIR)"
SALIDA = "/var/lib/postula/talentoperu.json"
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
    m = re.search(re.escape(etiqueta) + r"\s*</span>\s*<span[^>]*>([\s\S]*?)</span>", bloque)
    return limpiar(m.group(1)) if m else ""

def ofertas_de(html):
    salida = []
    for b in html.split('class="col-sm-12 cuadro-vacantes"')[1:]:
        puesto = limpiar((re.search(r'titulo-vacante[^>]*>\s*<label>([\s\S]*?)</label>', b) or [None, ""])[1])
        entidad = limpiar((re.search(r'nombre-entidad[^>]*>[\s\S]*?<b>([\s\S]*?)</b>', b) or [None, ""])[1])
        if not puesto:
            continue
        boton = re.search(r'<button id="([^"]+)"[^>]*title="\u00a1Ver m\u00e1s!"', b) or re.search(r'<button id="([^"]+)"[^>]*>(?:(?!</button>)[\s\S])*?Ver m', b)
        salida.append({
            "_boton": boton.group(1) if boton else None,
            "puesto": puesto, "entidad": entidad,
            "ubicacion": campo(b, "Ubicación:"), "convocatoria": campo(b, "Número de Convocatoria:"),
            "vacantes": campo(b, "Cantidad de Vacantes:"), "remuneracion": campo(b, "Remuneración:"),
            "inicio": campo(b, "Fecha Inicio de Publicación:"), "fin": campo(b, "Fecha Fin de Publicación:"),
        })
    return salida

def formulario(html):
    """Campos del formulario frmLstOfertsLabo para la siguiente página."""
    f = re.search(r'<form id="frmLstOfertsLabo"[\s\S]*?</form>', html)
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

DETALLE = "/var/lib/postula/talentoperu_detalle.json"
MAX_DETALLES = 1500  # avisos nuevos por corrida (con pausa entre cada uno)

def clave(o):
    return "|".join([o.get("puesto", ""), o.get("entidad", ""), o.get("convocatoria", ""), o.get("ubicacion", "")])

def texto_detalle(html, puesto):
    h = re.sub(r"<(script|style|noscript|nav|header|footer)[\s\S]*?</\1>", " ", html, flags=re.I)
    m = re.search(r'id="main-content-sidel"', h)
    if m:
        h = h[m.start():]
    t = limpiar(h)
    i = t.upper().find((puesto or "").upper()[:30]) if puesto else -1
    if i > 0:
        t = t[i:]
    t = re.sub(r"(Ofertas Laborales \(Convocatoria Pública\)|Prácticas|Contratación Directa[^.]{0,60}|Cooperación Laboral[^.]{0,60}|Ver Convocatorias Talento V\.2)", " ", t)
    return re.sub(r"\s+", " ", t).strip()[:3000]

def detalles():
    """Abre «¡Ver más!» de los avisos que aún no tienen detalle y lo agrega al JSON. Si algo falla, el listado ya guardado no se toca."""
    try:
        with open(SALIDA, encoding="utf-8") as fh:
            res = json.load(fh)
    except Exception:
        return
    try:
        with open(DETALLE, encoding="utf-8") as fh:
            cache = json.load(fh)
    except Exception:
        cache = {}
    vigentes = {clave(o) for o in res.get("ofertas", [])}
    cache = {k: v for k, v in cache.items() if k in vigentes}
    faltan = sum(1 for o in res.get("ofertas", []) if clave(o) not in cache)
    hechos = 0
    sesiones = 0
    while faltan and hechos < MAX_DETALLES and sesiones < 4:
        sesiones += 1
        fallos = 0
        antes = hechos
        global jar, op
        jar = http.cookiejar.CookieJar()
        op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
        try:
            html = pedir()
            cuerpo = html
            actual, total = pagina_txt(html)
            datos, sig = formulario(html)
            vs = datos.get("javax.faces.ViewState", "")
            while hechos < MAX_DETALLES:
                for o in ofertas_de(cuerpo):
                    if hechos >= MAX_DETALLES or not o.get("_boton") or clave(o) in cache:
                        continue
                    time.sleep(PAUSA)
                    d = dict(datos)
                    d.update({o["_boton"]: o["_boton"], "javax.faces.ViewState": vs})
                    try:
                        cab = {"User-Agent": UA, "Accept-Language": "es-PE,es;q=0.9", "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8"}
                        with op.open(urllib.request.Request(URL, data=urllib.parse.urlencode(d).encode(), headers=cab), timeout=40) as r:
                            det = r.read().decode("utf-8", "replace")
                        t = texto_detalle(det, o["puesto"])
                        if len(t) > 150:
                            cache[clave(o)] = t
                            hechos += 1
                            fallos = 0
                        else:
                            fallos += 1
                    except Exception as e:
                        fallos += 1
                        print("detalle con error:", type(e).__name__)
                    if fallos >= 3:
                        break
                if fallos >= 3:
                    print("detalles: 3 fallos seguidos, nueva sesión")
                    break
                if not sig or not total or not actual or actual >= total:
                    break
                time.sleep(PAUSA)
                d = dict(datos)
                d.update({"javax.faces.partial.ajax": "true", "javax.faces.source": sig, "javax.faces.partial.execute": "@all",
                          "javax.faces.partial.render": "frmLstOfertsLabo:mensaje frmLstOfertsLabo", sig: sig, "javax.faces.ViewState": vs})
                xml = pedir(d)
                cuerpo = "".join(re.findall(r"<!\[CDATA\[([\s\S]*?)\]\]>", xml)) or xml
                nuevo, _ = pagina_txt(cuerpo)
                if not nuevo or nuevo <= actual:
                    print("detalles: la paginación no avanzó en", actual)
                    break
                actual = nuevo
                vs = viewstate(xml, vs)
                d2, sig2 = formulario(cuerpo)
                if d2: datos.update(d2)
                sig = sig2 or sig
        except Exception as e:
            print("detalles detenidos:", type(e).__name__, str(e)[:120])
        if hechos == antes:
            break
        faltan = sum(1 for o in res.get("ofertas", []) if clave(o) not in cache)
    tmp = DETALLE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(cache, fh, ensure_ascii=False)
    os.replace(tmp, DETALLE)
    for o in res.get("ofertas", []):
        o.pop("_boton", None)
        if clave(o) in cache:
            o["detalle"] = cache[clave(o)]
    res["detalles"] = sum(1 for o in res.get("ofertas", []) if o.get("detalle"))
    tmp = SALIDA + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(res, fh, ensure_ascii=False)
    os.replace(tmp, SALIDA)
    print(f"detalles: {hechos} nuevos, {res['detalles']} avisos con detalle")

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
                  "javax.faces.partial.render": "frmLstOfertsLabo:mensaje frmLstOfertsLabo", sig: sig, "javax.faces.ViewState": vs})
        xml = None
        for intento in range(3):
            try:
                xml = pedir(d); break
            except Exception as e:
                print("error en página", actual + 1, type(e).__name__, "intento", intento + 1)
                time.sleep(15 * (intento + 1))
        if xml is None:
            break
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
    print(f"Talento Perú: {len(todas)} convocatorias en {paginas} de {total} páginas")

def _estado(ok, **datos):
    """Deja el resultado de la última lectura para que el puente lo informe (sin datos personales)."""
    try:
        os.makedirs(os.path.dirname(SALIDA), exist_ok=True)
        with open("/var/lib/postula/talentoperu.estado.json", "w", encoding="utf-8") as fh:
            json.dump({"ok": ok, "fecha": datetime.datetime.utcnow().isoformat() + "Z", **datos}, fh, ensure_ascii=False)
    except Exception:
        pass

if __name__ == "__main__":
    try:
        main()
        try:
            detalles()
        except Exception as e:
            print("detalles con error:", type(e).__name__, str(e)[:200])
        _estado(True)
    except Exception as e:
        import traceback
        _estado(False, error=f"{type(e).__name__}: {e}"[:300], detalle=traceback.format_exc()[-1500:])
        raise
