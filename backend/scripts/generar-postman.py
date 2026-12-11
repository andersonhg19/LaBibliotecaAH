"""Genera collection/La Biblioteca AH.postman_collection.json a partir de las specs
OpenAPI publicadas en documentación/api/ (las mantiene al dia LaSpecPublicadaEstaAlDiaTest).

Uso (desde la raiz del repo):  python backend/scripts/generar-postman.py
Una carpeta por servicio; variables {{gateway}} y {{token}} (vacio: nunca un token real).
"""
import json
import pathlib
import sys

RAIZ = pathlib.Path(__file__).resolve().parents[2]
API = RAIZ / "documentación" / "api"
SALIDA = RAIZ / "collection" / "La Biblioteca AH.postman_collection.json"
SERVICIOS = [("auth-service", "AUTH-SERVICE"), ("biblioteca-service", "BIBLIOTECA-SERVICE")]
CONTEXTO = "/biblioteca"

# Peticiones de ejemplo ademas de la generada desde la spec: (ruta, nombre, cuerpo).
# La clave va en la variable {{clave}} (vacia): nunca una clave real en el repo.
VARIANTES = {
    "/v1/auth/login": [
        ("Login por alias", {"usuario": "anderson", "password": "{{clave}}"}),
        ("Login por correo", {"usuario": "anderson@biblioteca.ah", "password": "{{clave}}"}),
    ],
    # v1.2: null explicito vacia el campo (QA BI-07, BI-08).
    "/v1/libros/save": [
        ("Quitar calificacion y vaciar anio",
         {"id": "00000000-0000-0000-0000-000000000000", "calificacion": None, "anio": None}),
    ],
    # v1.2: facetas de una pestana (QA BI-13).
    "/v1/libros/facetas": [
        ("Facetas de documentos", {"pestana": "DOCUMENTOS"}),
        # 0.5.5: una pestana por cada estado de lectura.
        ("Facetas de Para despues (0.5.5)", {"pestana": "PARA_DESPUES"}),
    ],
    # 0.5.5: filtrar el catalogo por estado (PARA_DESPUES, ABANDONADOS, SIN_ESTADO se suman a las de antes).
    "/v1/libros/all": [
        ("Catalogo: Para despues (0.5.5)", {"pestana": "PARA_DESPUES", "orden": "RECIENTES", "page": 0, "size": 30}),
        ("Catalogo: sin estado (0.5.5)", {"pestana": "SIN_ESTADO", "orden": "RECIENTES", "page": 0, "size": 30}),
    ],
    "/v1/libros/lote": [
        ("Lote a Para despues (0.5.5)", {"ids": ["00000000-0000-0000-0000-000000000000"], "estado": "PARA_DESPUES"}),
    ],
    # v1.2: un capitulo en ERROR solo se reintenta si se pide (QA DA-02).
    "/v1/audio/estado": [
        ("Reintentar un capitulo en ERROR",
         {"ejemplarId": "00000000-0000-0000-0000-000000000000", "vozId": "edge.es-ES-AlvaroNeural",
          "capitulo": 0, "reintentar": True}),
    ],
    # v1.3: traduccion autoalojada.
    "/v1/traducir": [
        ("Traducir desde ingles (origen fijo)",
         {"texto": "She folded the letter twice and walked out into the street.", "origen": "en", "destino": "es"}),
    ],
    "/v1/traducir/capitulo": [
        ("Reintentar un capitulo traducido en ERROR",
         {"ejemplarId": "00000000-0000-0000-0000-000000000000", "capitulo": 0, "destino": "es", "reintentar": True}),
    ],
    # 0.4.0 (contratos C3, C4).
    "/v1/ejemplares/{ejemplarId}/capitulos/{indice}/voz": [
        ("Volver al defecto de la estructura", {"enVoz": None}),
    ],
    "/v1/ejemplares/{ejemplarId}/capitulos/voz": [
        ("Quitar 'solo la historia' (borra preferencias)", {"soloHistoria": False}),
    ],
    "/v1/sesiones/latido": [
        ("Latido de escucha con sesion del cliente",
         {"ejemplarId": "00000000-0000-0000-0000-000000000000", "modo": "VOZ",
          "sesionId": "11111111-1111-1111-1111-111111111111", "capitulo": 3, "posicion": 812.4, "segundos": 60,
          "dispositivo": "iPhone"}),
    ],
    # 0.5.0 (contratos C9, C10.2, C11).
    "/v1/diario": [
        ("Lote minimo (solo cuando y tipo)", {"eventos": [{"cuando": "2026-11-25T21:03:11.120Z", "tipo": "pausa-sistema"}]}),
    ],
    "/v1/voz/preparar-libro": [
        ("Preparar desde el capitulo 7 (luego los anteriores)",
         {"ejemplarId": "00000000-0000-0000-0000-000000000000", "vozId": "edge.es-ES-AlvaroNeural",
          "desdeCapitulo": 7}),
    ],
    "/v1/libros/registro": [
        ("Solo registro: por leer, sin fecha", {"titulo": "Rayuela", "autores": ["Julio Cortázar"], "estado": "POR_LEER"}),
        ("Solo registro: para despues (0.5.5)",
         {"titulo": "Misericordia", "autores": ["Benito Pérez Galdós"], "estado": "PARA_DESPUES"}),
    ],
}

# Valores de ejemplo de los parametros de query (0.4.0: GET /v1/sesiones/resumen y /v1/voz/preparar-libro).
QUERY = {"desde": "2026-11-01", "hasta": "2026-11-14", "ejemplarId": "00000000-0000-0000-0000-000000000000",
         "vozId": "edge.es-ES-AlvaroNeural"}


def resolver(spec, esquema):
    if "$ref" in esquema:
        nombre = esquema["$ref"].split("/")[-1]
        return spec["components"]["schemas"][nombre]
    return esquema


def ejemplo(spec, esquema, profundidad=0):
    esquema = resolver(spec, esquema)
    if "example" in esquema:
        return esquema["example"]
    if profundidad > 3:
        return None
    tipo = esquema.get("type")
    if tipo == "object" or "properties" in esquema:
        return {k: ejemplo(spec, v, profundidad + 1) for k, v in esquema.get("properties", {}).items()}
    if tipo == "array":
        return [ejemplo(spec, esquema.get("items", {}), profundidad + 1)]
    if "enum" in esquema:
        return esquema["enum"][0]
    if tipo == "string":
        return {"uuid": "00000000-0000-0000-0000-000000000000", "date-time": "2026-11-10T20:00:00Z"}.get(
            esquema.get("format"), "")
    if tipo in ("integer", "number"):
        return 0
    if tipo == "boolean":
        return False
    return None


def peticion(spec, prefijo, ruta, metodo, op):
    segmentos = [s for s in (prefijo + CONTEXTO + ruta).split("/") if s]
    url_cruda = "{{gateway}}/" + "/".join(segmentos).replace("{", ":").replace("}", "")
    req = {
        "method": metodo.upper(),
        "header": [],
        "url": {"raw": url_cruda, "host": ["{{gateway}}"],
                "path": [s.replace("{", ":").replace("}", "") for s in segmentos]},
        "description": op.get("description") or op.get("summary", ""),
    }
    variables = [p["name"] for p in op.get("parameters", []) if p.get("in") == "path"]
    if variables:
        req["url"]["variable"] = [{"key": v, "value": ""} for v in variables]
    cuerpo = op.get("requestBody", {}).get("content", {})
    if "application/json" in cuerpo:
        req["header"].append({"key": "Content-Type", "value": "application/json"})
        req["body"] = {"mode": "raw", "raw": json.dumps(ejemplo(spec, cuerpo["application/json"]["schema"]),
                                                        ensure_ascii=False, indent=2),
                       "options": {"raw": {"language": "json"}}}
    elif "multipart/form-data" in cuerpo:
        req["body"] = {"mode": "formdata", "formdata": [
            {"key": "archivos", "type": "file", "src": []},
            {"key": "tipo", "value": "LIBRO", "type": "text"}]}
    consulta = [p["name"] for p in op.get("parameters", []) if p.get("in") == "query"]
    if consulta and metodo == "get":
        req["url"]["query"] = [{"key": n, "value": QUERY.get(n, "")} for n in consulta]
        req["url"]["raw"] += "?" + "&".join(f"{n}={QUERY.get(n, '')}" for n in consulta)
    if "/archivos/" in ruta or "muestra.mp3" in ruta:
        req["url"]["query"] = [{"key": "t", "value": "{{token}}"}]
        req["url"]["raw"] += "?t={{token}}"
    if "/v1/auth/" in ruta:
        req["auth"] = {"type": "noauth"}
    binario = "/archivos/" in ruta or "muestra.mp3" in ruta
    ejemplo_resp = {
        "name": "OK",
        "originalRequest": req,
        "status": "OK" if not binario else "Partial Content",
        "code": 200 if not binario else 206,
        "_postman_previewlanguage": "json",
        "header": [{"key": "Content-Type", "value": "application/json"}],
        "body": json.dumps({"correct": True, "message": "OK", "errorCode": 0, "object": {}}, indent=2)
        if not binario else "(binario; con Range: bytes=0-99 responde 206 y Content-Range)",
    }
    return {"name": op.get("summary", metodo.upper() + " " + ruta), "request": req, "response": [ejemplo_resp]}


def main():
    carpetas = []
    for archivo, prefijo in SERVICIOS:
        fichero = API / f"{archivo}.json"
        if not fichero.exists():
            sys.exit(f"FALLA: no existe {fichero}; genera la spec con -Dactualizar.spec=true")
        spec = json.loads(fichero.read_text(encoding="utf-8"))
        items = []
        for ruta, metodos in sorted(spec["paths"].items()):
            for metodo, op in metodos.items():
                if metodo in ("get", "post", "put", "head"):
                    if metodo == "head":
                        continue
                    items.append(peticion(spec, "/" + prefijo, ruta, metodo, op))
                    for nombre, cuerpo in VARIANTES.get(ruta, []):
                        variante = peticion(spec, "/" + prefijo, ruta, metodo, op)
                        if "body" not in variante["request"]:
                            continue  # la variante es un cuerpo: no va en el GET de la misma ruta (preparar-libro)
                        variante["name"] = nombre
                        variante["request"]["body"]["raw"] = json.dumps(cuerpo, ensure_ascii=False, indent=2)
                        items.append(variante)
        carpetas.append({"name": archivo, "item": items})
    coleccion = {
        "info": {"name": "La Biblioteca AH",
                 "description": "Generada desde documentación/api con backend/scripts/generar-postman.py. "
                                "Pon {{token}} con el JWT de POST /v1/auth/login.",
                 "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json"},
        "auth": {"type": "bearer", "bearer": [{"key": "token", "value": "{{token}}", "type": "string"}]},
        "variable": [{"key": "gateway", "value": "http://localhost:8920"}, {"key": "token", "value": ""},
                     {"key": "clave", "value": ""}],
        "item": carpetas,
    }
    SALIDA.parent.mkdir(parents=True, exist_ok=True)
    SALIDA.write_text(json.dumps(coleccion, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    total = sum(len(c["item"]) for c in carpetas)
    print(f"RESUMEN: {total} peticiones en {SALIDA}")


if __name__ == "__main__":
    main()
