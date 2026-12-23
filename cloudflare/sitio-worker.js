// POSTULA · sitio web (frontend). Sirve los archivos de la app.
// Origen: repositorio de GitHub JuanLuisGarcia-app/postula-web (carpeta public/).
// Cada archivo se guarda en KV (WEB): el visitante recibe siempre la copia guardada al instante
// y, en segundo plano, se compara con GitHub; si cambió, se actualiza. Si GitHub tarda o falla,
// la página sigue funcionando con la última copia buena (antes eso daba errores 504).
const GITLAB = "https://postula-286682.gitlab.io";
const TIPOS = { html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", mjs: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", json: "application/json", webmanifest: "application/manifest+json", svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", ico: "image/x-icon", txt: "text/plain; charset=utf-8", xml: "application/xml", pdf: "application/pdf", woff2: "font/woff2", mp4: "video/mp4", webm: "video/webm" };
const CORTOS = ["html", "js", "mjs", "css", "json", "webmanifest"];
const ESPERA_ORIGEN = 8000;   // ms máximos esperando a GitHub
const REVISAR_CADA = 60;      // s: cada cuánto (por centro de datos) se compara con GitHub

const noEncontrado = () => new Response("No encontrado", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=600" } });

async function sha(buf) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", buf))].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function origen(env, ruta) {
  return (env.GITHUB_RAW ? env.GITHUB_RAW.replace(/\/$/, "") : GITLAB) + ruta;
}
// Trae el archivo de GitHub. Devuelve {buf} si existe, {falta:true} si GitHub dice 404, o null si falló o tardó.
async function traer(env, ruta) {
  try {
    const o = await fetch(origen(env, ruta), { cf: { cacheTtl: 0 }, signal: AbortSignal.timeout(ESPERA_ORIGEN) });
    if (o.status === 404) return { falta: true };
    if (!o.ok) return null;
    return { buf: await o.arrayBuffer() };
  } catch { return null; }
}
// Compara con GitHub y guarda en KV solo si el archivo cambió (o se borró).
async function refrescar(env, ruta, hActual) {
  const t = await traer(env, ruta);
  if (!t) return null;
  if (t.falta) { if (hActual) await env.WEB.delete("f:" + ruta); return t; }
  const h = await sha(t.buf);
  if (h !== hActual) await env.WEB.put("f:" + ruta, t.buf, { metadata: { h } });
  return { buf: t.buf, h };
}
function armar(ruta, ext, buf) {
  const corto = CORTOS.includes(ext) || ruta.endsWith("sw.js");
  const h = new Headers({ "accept-ranges": "bytes", "content-type": TIPOS[ext], "cache-control": corto ? "public, max-age=60" : "public, max-age=86400", "x-content-type-options": "nosniff", "referrer-policy": "strict-origin-when-cross-origin" });
  if (ruta.endsWith("sw.js")) h.set("service-worker-allowed", "/");
  return new Response(buf, { status: 200, headers: h });
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    // Verificación de la app de Android en Play Store (Digital Asset Links)
    if (url.pathname === "/.well-known/assetlinks.json") {
      return new Response(JSON.stringify([{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: "com.kunturlabs.postula", sha256_cert_fingerprints: ["48:49:6C:49:39:12:EA:AA:37:B2:0D:05:3C:A4:06:08:ED:DC:49:1A:7D:F0:4E:37:72:E3:72:3D:72:31:CA:6C", "DC:C8:A0:8F:2E:5B:60:0A:1F:D2:14:5E:19:D5:F2:72:73:78:D0:83:50:24:38:9C:66:A5:DD:59:B2:FE:BF:83"] } }]), { headers: { "content-type": "application/json", "access-control-allow-origin": "*", "cache-control": "public, max-age=3600" } });
    }
    // Dominio principal: postulaapp.com. www y la dirección vieja de workers.dev redirigen aquí.
    if (url.hostname !== "postulaapp.com" && (url.hostname === "www.postulaapp.com" || url.hostname.endsWith(".workers.dev")) && (req.method === "GET" || req.method === "HEAD")) {
      return Response.redirect("https://postulaapp.com" + url.pathname + url.search, 301);
    }
    // Cuenta visitas a las páginas públicas (/empleos y /empleo/): origen = ?r=, Google u otro
    if ((url.pathname === "/empleos" || url.pathname.startsWith("/empleos/") || url.pathname.startsWith("/empleo/")) && env.CATALOGO && req.method === "GET") {
      const ref = req.headers.get("referer") || "";
      const org = url.searchParams.get("r") || (/google\./.test(ref) ? "google" : /bing\.|duckduckgo|yahoo/.test(ref) ? "buscador" : /chatgpt|openai|perplexity|gemini/.test(ref) ? "ia" : /facebook|fb\.|instagram/.test(ref) ? "facebook" : ref && !/postulaapp\.com/.test(ref) ? "otro" : ref ? "interno" : "directo");
      ctx.waitUntil(env.CATALOGO.fetch(new Request("https://catalogo/ev", { method: "POST", headers: { "user-agent": req.headers.get("user-agent") || "", "content-type": "application/json" }, body: JSON.stringify({ e: "pagina", o: org }) })).catch(() => null));
    }
    // Páginas por departamento y cargo (SEO): las genera el catálogo; copia en caché 30 min
    if ((url.pathname === "/empleos" || url.pathname.startsWith("/empleos/")) && env.CATALOGO && (req.method === "GET" || req.method === "HEAD")) {
      const clave = new Request(url.origin + url.pathname.toLowerCase().replace(/\/+$/, ""), { method: "GET" });
      let r = await caches.default.match(clave);
      if (!r) {
        r = await env.CATALOGO.fetch(new Request("https://catalogo" + url.pathname.toLowerCase().replace(/\/+$/, ""), { method: "GET", headers: { "user-agent": req.headers.get("user-agent") || "" }, redirect: "manual" }));
        if (r.status === 200) { const c = new Response(r.body, r); c.headers.set("cache-control", "public, max-age=21600"); const copia = c.clone(); ctx.waitUntil(caches.default.put(clave, c.clone())); if (env.WEB) ctx.waitUntil(copia.arrayBuffer().then(b => env.WEB.put("seo:" + clave.url, b, { metadata: { t: Date.now() } })).catch(() => null)); r = c; }
        else if (r.status >= 500) {
          // Base de datos ocupada: se sirve la última copia buena (si existe) en vez de un error
          const viejo = env.WEB ? await env.WEB.get("seo:" + clave.url, { type: "arrayBuffer" }).catch(() => null) : null;
          r = viejo ? new Response(viejo, { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=600" } }) : new Response("Estamos actualizando las vacantes. Vuelve en un minuto.", { status: 503, headers: { "content-type": "text/plain; charset=utf-8", "retry-after": "120" } });
        }
      }
      return r;
    }
    // Páginas de cada vacante (Google for Jobs) y mapa del sitio: las genera el catálogo
    if ((url.pathname.startsWith("/empleo/") || /^\/sitemap[\w-]*\.xml$/.test(url.pathname)) && env.CATALOGO) {
      if (req.method !== "GET" && req.method !== "HEAD") return env.CATALOGO.fetch(new Request("https://catalogo" + url.pathname + url.search, { method: req.method, headers: req.headers }));
      const clave2 = new Request(url.origin + url.pathname, { method: "GET" });
      let r2 = await caches.default.match(clave2);
      if (!r2) {
        const pedir = () => env.CATALOGO.fetch(new Request("https://catalogo" + url.pathname, { method: "GET", headers: { "user-agent": req.headers.get("user-agent") || "" } })).catch(() => new Response("", { status: 502 }));
        r2 = await pedir();
        if (r2.status >= 500) { await new Promise(z => setTimeout(z, 1500)); r2 = await pedir(); }
        if (r2.status >= 500) return new Response("Estamos actualizando las vacantes. Vuelve en un minuto.", { status: 503, headers: { "content-type": "text/plain; charset=utf-8", "retry-after": "120" } });
        if (r2.status === 200 || r2.status === 410) { const c2 = new Response(r2.body, r2); c2.headers.set("cache-control", "public, max-age=" + (r2.status === 410 ? 86400 : 21600)); ctx.waitUntil(caches.default.put(clave2, c2.clone())); r2 = c2; }
      }
      return r2;
    }
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("Método no permitido", { status: 405 });
    let ruta;
    try { ruta = decodeURIComponent(url.pathname); } catch { return noEncontrado(); }
    if (ruta.endsWith("/")) ruta += "index.html";
    const ext = (ruta.split(".").pop() || "").toLowerCase();
    // Solo archivos de la app: nada de rutas ocultas (/.env…), ".." ni tipos desconocidos (.php, .bak…).
    // Así los robots que buscan fallas reciben 404 al instante, sin consultar a GitHub.
    if (ruta.includes("..") || /\/\./.test(ruta) || !TIPOS[ext] || /wp-|\/cgi-bin\//i.test(ruta)) return noEncontrado();

    const cache = caches.default;
    const clave = new Request(url.origin + ruta + (ext === "mp4" || ext === "webm" ? "?medio=3" : "?v=3"), { method: "GET" });
    let r = await cache.match(clave);
    if (!r) {
      let buf = null;
      if (env.WEB) {
        const { value, metadata } = await env.WEB.getWithMetadata("f:" + ruta, { type: "arrayBuffer" });
        if (value) { buf = value; ctx.waitUntil(refrescar(env, ruta, metadata && metadata.h)); }
      }
      if (!buf) {
        // Primera vez que se pide este archivo: se trae de GitHub (máx. 8 s) y se guarda.
        const t = env.WEB ? await refrescar(env, ruta, null) : await traer(env, ruta);
        if (!t) return new Response("Servicio no disponible, inténtalo en un momento.", { status: 503, headers: { "content-type": "text/plain; charset=utf-8", "retry-after": "30" } });
        if (t.falta) { ctx.waitUntil(cache.put(clave, noEncontrado())); return noEncontrado(); }
        buf = t.buf;
      }
      r = armar(ruta, ext, buf);
      // Copia en el centro de datos por 60 s; luego se vuelve a mirar KV y GitHub.
      const paraCache = new Response(buf, { headers: new Headers(r.headers) });
      paraCache.headers.set("cache-control", "public, max-age=" + REVISAR_CADA);
      ctx.waitUntil(cache.put(clave, paraCache));
    }
    if (r.status !== 200) return r;
    // Videos: el navegador pide el archivo por partes (Range); se responde 206 con la parte pedida
    const rango = req.headers.get("range");
    if (rango && (ext === "mp4" || ext === "webm")) {
      const buf = await r.arrayBuffer(), total = buf.byteLength;
      const m = rango.match(/bytes=(\d*)-(\d*)/);
      let ini = m && m[1] !== "" ? Number(m[1]) : NaN, fin = m && m[2] !== "" ? Number(m[2]) : NaN;
      if (isNaN(ini)) { ini = Math.max(0, total - (isNaN(fin) ? total : fin)); fin = total - 1; } else if (isNaN(fin) || fin >= total) fin = total - 1;
      if (ini >= total || ini > fin) return new Response(null, { status: 416, headers: { "content-range": "bytes */" + total } });
      const h2 = new Headers(r.headers); h2.set("content-range", "bytes " + ini + "-" + fin + "/" + total); h2.set("content-length", String(fin - ini + 1));
      h2.set("cache-control", CORTOS.includes(ext) ? "public, max-age=60" : "public, max-age=86400");
      return new Response(req.method === "HEAD" ? null : buf.slice(ini, fin + 1), { status: 206, headers: h2 });
    }
    const h = new Headers(r.headers);
    h.set("cache-control", CORTOS.includes(ext) || ruta.endsWith("sw.js") ? "public, max-age=60" : "public, max-age=86400");
    return new Response(req.method === "HEAD" ? null : r.body, { status: 200, headers: h });
  }
};