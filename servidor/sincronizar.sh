#!/usr/bin/env bash
# POSTULA: aplica en /opt/postula los programas publicados en GitHub (carpeta servidor/).
# Corre con el usuario «postula», sin permisos de administrador.
set -uo pipefail
BASE="https://raw.githubusercontent.com/JuanLuisGarcia-app/postula-web/main/servidor"
D=/opt/postula
EST=/var/lib/postula/sinc
mkdir -p "$EST"
man=$(curl -fsS --max-time 20 "$BASE/manifiesto.txt?t=$(date +%s)") || exit 0
reiniciar=""
while read -r nombre sha serv _; do
  [[ -z "${nombre:-}" || "$nombre" == \#* ]] && continue
  [[ "$nombre" =~ ^[a-z0-9_]+\.py$ ]] || { echo "ignorado: $nombre"; continue; }
  [[ "$sha" =~ ^[0-9a-f]{64}$ ]] || { echo "sha inválido: $nombre"; continue; }
  [[ "${serv:-}" =~ ^postula-[a-z0-9-]+\.service$ ]] || serv=""
  actual=$(sha256sum "$D/$nombre" 2>/dev/null | cut -d' ' -f1)
  [ "$actual" = "$sha" ] && continue
  tmp=$(mktemp)
  if ! curl -fsS --max-time 60 "$BASE/$nombre?t=$(date +%s)" -o "$tmp"; then rm -f "$tmp"; continue; fi
  [ "$(sha256sum "$tmp" | cut -d' ' -f1)" = "$sha" ] || { echo "sha distinto: $nombre"; rm -f "$tmp"; continue; }
  python3 -m py_compile "$tmp" 2>/dev/null || { echo "Python inválido: $nombre"; rm -f "$tmp"; continue; }
  [ -f "$D/$nombre" ] && cp "$D/$nombre" "$EST/$nombre.anterior"
  if cat "$tmp" > "$D/$nombre.nuevo" && mv "$D/$nombre.nuevo" "$D/$nombre"; then
    chmod 755 "$D/$nombre"; echo "actualizado: $nombre"; [ -n "$serv" ] && reiniciar="$reiniciar $serv"
  else
    echo "sin permiso para actualizar: $nombre"; rm -f "$D/$nombre.nuevo"
  fi
  rm -f "$tmp"
done <<< "$man"
for s in $(printf '%s\n' $reiniciar | sort -u); do sudo -n /usr/bin/systemctl restart "$s" && echo "reiniciado: $s"; done
