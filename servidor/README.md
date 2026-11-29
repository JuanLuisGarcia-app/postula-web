# POSTULA · programas del servidor de Lima

Esta carpeta guarda los programas de POSTULA que corren en el servidor de Lima
(lectores de Talento Perú, prácticas del Estado y gob.pe).

Cómo se actualiza el servidor:
- Cada 10 minutos, el servidor lee `manifiesto.txt` desde este repositorio.
- Cada línea dice: `archivo.py  sha256  servicio-a-reiniciar`.
- Si un archivo cambió, el servidor lo baja, comprueba su sha256 y que sea Python válido,
  guarda una copia del anterior y lo reemplaza en /opt/postula.
- Solo actualiza archivos `.py` de POSTULA, con el usuario `postula` (sin permisos de administrador),
  y solo puede reiniciar servicios `postula-*` que corren con ese mismo usuario.
- No toca BuenaPro, el túnel ni el sistema.

Cada cambio queda registrado en el historial de este repositorio.
