#!/usr/bin/env bash
# POSTULA: aplica en /opt/postula los programas publicados en GitHub (carpeta servidor/).
# Corre con el usuario «postula», sin permisos de administrador. Deja un registro en /var/lib/postula/sinc/ultimo.log
set -uo pipefail
BASE="https://raw.githubusercontent.com/JuanLuisGarcia-app/postula-web/main/servidor"
D=/opt/postula
EST=/var/lib/postula/sinc
mkdir -p "$EST"
revisar() {
  echo "revisión: $(date -u +%FT%TZ)"
  man=$(curl -fsS --max-time 20 "$BASE/manifiesto.txt?t=$(date +%s)") || { echo "no se pudo leer el manifiesto"; return 0; }
  reiniciar=""
  while read -r nombre sha serv _; do
    [[ -z "${nombre:-}" || "$nombre" == \#* ]] && continue
    [[ "$nombre" =~ ^[a-z0-9_]+\.py$ ]] || { echo "ignorado: $nombre"; continue; }
    [[ "$sha" =~ ^[0-9a-f]{64}$ ]] || { echo "sha inválido: $nombre"; continue; }
    [[ "${serv:-}" =~ ^postula-[a-z0-9-]+\.service$ ]] || serv=""
    actual=$(sha256sum "$D/$nombre" 2>/dev/null | cut -d' ' -f1)
    [ "$actual" = "$sha" ] && { echo "al día: $nombre"; continue; }
    [ -w "$D/$nombre" ] || { echo "sin permiso para actualizar: $nombre"; continue; }
    tmp="$EST/descarga.tmp"
    curl -fsS --max-time 60 "$BASE/$nombre?t=$(date +%s)" -o "$tmp" || { echo "no se pudo bajar: $nombre"; continue; }
    [ "$(sha256sum "$tmp" | cut -d' ' -f1)" = "$sha" ] || { echo "sha distinto (GitHub aún no actualiza): $nombre"; continue; }
    python3 -m py_compile "$tmp" 2>/dev/null || { echo "Python inválido: $nombre"; continue; }
    cp "$D/$nombre" "$EST/$nombre.anterior"
    cat "$tmp" > "$D/$nombre" && echo "actualizado: $nombre" && [ -n "$serv" ] && reiniciar="$reiniciar $serv"
    rm -f "$tmp" "$EST"/__pycache__ 2>/dev/null
  done <<< "$man"
  for s in $(printf '%s\n' $reiniciar | sort -u); do sudo -n /usr/bin/systemctl restart "$s" && echo "reiniciado: $s" || echo "no se pudo reiniciar: $s"; done
}
revisar > "$EST/ultimo.log" 2>&1
cat "$EST/ultimo.log"
