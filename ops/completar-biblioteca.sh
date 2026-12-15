#!/usr/bin/env bash
# «Completar biblioteca» (0.7.2): rellena los HUECOS de datos (año, editorial, ISBN, sinopsis, géneros, saga…) y las
# portadas automáticas de los libros que YA estaban, con ENSAYO primero. Se lanza desde la consola (Git Bash).
#
#   ops/completar-biblioteca.sh ensayar 1            # usuarios explícitos, separados por comas (nunca «todos»)
#   ops/completar-biblioteca.sh ensayar 1 <ej>,<ej>  # solo esos libros
#   ops/completar-biblioteca.sh lote <loteId>        # estado e informe de un lote
#   ops/completar-biblioteca.sh aplicar <loteId>     # aplica EXACTAMENTE el informe del ensayo
#   ops/completar-biblioteca.sh aplicar <loteId> <ej>,<ej>   # solo esos libros del informe
#   ops/completar-biblioteca.sh deshacer <loteId>    # devuelve cada campo a su antes (si nadie lo cambió después)
#
# Cómo entra: `docker exec` en el contenedor de biblioteca-service y una petición a 127.0.0.1 con la cabecera
# X-Mantenimiento = el SECRET del propio contenedor (MantenimientoLocalFilter). Sin contraseña de admin, y el SECRET
# no sale del contenedor. Los informes se guardan en esta consola, en $INFORMES (por defecto ~/biblioteca-informes),
# nunca en el repositorio (llevan títulos de libros de la familia).
#
# Variables: HOST (casa), CONTENEDOR (biblioteca-ah-biblioteca-service-1; en QA, el de QA).
set -euo pipefail
HOST="${HOST:-casa}"
CONTENEDOR="${CONTENEDOR:-biblioteca-ah-biblioteca-service-1}"
INFORMES="${INFORMES:-$HOME/biblioteca-informes}"
ACCION="${1:?Uso: completar-biblioteca.sh ensayar|lote|aplicar|deshacer ...}"

# POST a /v1/admin/datos/<ruta> dentro del contenedor. El cuerpo viaja en base64 (sin comillas que PowerShell
# o sh puedan romper por el camino).
pedir() {
  local ruta="$1" cuerpo="${2:-{\}}"
  local b64
  b64=$(printf '%s' "$cuerpo" | base64 | tr -d '\n')
  ssh "$HOST" "docker exec $CONTENEDOR sh -c 'echo $b64 | base64 -d > /tmp/cuerpo.json && wget -q -O - --content-on-error --header=X-Mantenimiento:\$SECRET --header=Content-Type:application/json --post-file=/tmp/cuerpo.json http://127.0.0.1:8925/biblioteca/v1/admin/datos/$ruta; rm -f /tmp/cuerpo.json'"
}

campo() { # campo <json> <clave> → valor simple (sin jq)
  printf '%s' "$1" | python -c "import json,sys; o=json.load(sys.stdin); v=(o.get('object') or {}).get('$2'); print('' if v is None else v)"
}

lista() { # "1,2" → [1,2] ; "a,b" → ["a","b"]
  printf '%s' "$1" | python -c "import json,sys; x=[s.strip() for s in sys.stdin.read().split(',') if s.strip()]; print(json.dumps([int(s) if s.isdigit() else s for s in x]))"
}

esperar() { # sigue el avance hasta que el lote termina; guarda el informe
  local id="$1" r estado
  while :; do
    r=$(pedir "lote/$id")
    estado=$(campo "$r" estado)
    echo "  $estado $(campo "$r" hechos)/$(campo "$r" total)"
    case "$estado" in ENSAYANDO|APLICANDO) sleep 5 ;; *) break ;; esac
  done
  guardar "$id" "$r"
}

guardar() {
  mkdir -p "$INFORMES"
  printf '%s' "$2" > "$INFORMES/lote-$1.json"
  printf '%s' "$2" | python "$(dirname "$0")/informe-lote.py" > "$INFORMES/lote-$1.md"
  echo "Informe: $INFORMES/lote-$1.md (y .json)"
  head -20 "$INFORMES/lote-$1.md"
}

case "$ACCION" in
  ensayar)
    USUARIOS="${2:?Faltan los usuarios (ej. 1 o 1,2)}"
    CUERPO="{\"usuarios\":$(lista "$USUARIOS")"
    [ -n "${3:-}" ] && CUERPO="$CUERPO,\"ejemplares\":$(lista "$3")"
    r=$(pedir ensayar "$CUERPO}")
    id=$(campo "$r" id)
    [ -z "$id" ] && { echo "FALLA: $r"; exit 1; }
    echo "Ensayo $id (no cambia nada):"
    esperar "$id"
    echo "Para aplicarlo: ops/completar-biblioteca.sh aplicar $id"
    ;;
  lote) r=$(pedir "lote/${2:?Falta el lote}"); guardar "$2" "$r" ;;
  aplicar)
    CUERPO="{\"lote\":\"${2:?Falta el lote}\""
    [ -n "${3:-}" ] && CUERPO="$CUERPO,\"ejemplares\":$(lista "$3")"
    r=$(pedir aplicar "$CUERPO}")
    [ -z "$(campo "$r" id)" ] && { echo "FALLA: $r"; exit 1; }
    echo "Aplicando $2:"
    esperar "$2"
    echo "Para deshacerlo: ops/completar-biblioteca.sh deshacer $2"
    ;;
  deshacer) r=$(pedir "deshacer/${2:?Falta el lote}"); guardar "$2" "$r" ;;
  *) echo "Acción desconocida: $ACCION"; exit 2 ;;
esac
