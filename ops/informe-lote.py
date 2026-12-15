"""Convierte la respuesta de /v1/admin/datos/lote/{id} (JSON por la entrada) en un informe Markdown legible.

Lo usa ops/completar-biblioteca.sh. Sin dependencias: solo la biblioteca estándar.
"""
import json
import sys


def texto(v):
    if isinstance(v, list):
        return ", ".join(str(x) for x in v)
    s = str(v)
    return s if len(s) <= 80 else s[:77] + "…"


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    r = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    if not r.get("correct"):
        print(f"**Error**: {r.get('message')} (código {r.get('errorCode')})")
        return
    lote = r["object"]
    inf = lote.get("informe") or {}
    res = inf.get("resumen") or {}
    print(f"# Lote {lote['id']} · {lote['estado']}")
    print()
    print(f"Usuarios: {lote.get('usuarios')} · avance {lote.get('hechos')}/{lote.get('total')}")
    if lote.get("error"):
        print(f"\n**Error**: {lote['error']}")
    if res:
        print(
            f"\nLibros revisados: {res.get('libros', 0)} · con datos: {res.get('conDatos', 0)} · portadas: "
            f"{res.get('portadas', 0)} · sugerencias: {res.get('sugerencias', 0)} · sin nada: {res.get('sinNada', 0)} · "
            f"errores: {res.get('errores', 0)}"
        )
        if res.get("sagas"):
            print("Sagas por fuente: " + ", ".join(f"{k}: {v}" for k, v in res["sagas"].items()))
    for clave in ("aplicado", "deshecho"):
        if inf.get(clave):
            print(f"\n**{clave.capitalize()}**: {json.dumps(inf[clave], ensure_ascii=False)}")
    libros = inf.get("libros") or []
    if libros:
        print("\n## Por libro\n")
        print("| Libro | Usuario | Confianza | Rellenaría | Saga (fuente) | Total | Portada | Sugerencia / avisos |")
        print("| --- | --- | --- | --- | --- | --- | --- | --- |")
        for p in libros:
            rell = "; ".join(f"{k}: {texto(v)}" for k, v in (p.get("rellenar") or {}).items())
            port = "sí" if p.get("portadaId") else ""
            notas = []
            if p.get("sugerencia"):
                notas.append(f"sugerencia ({p.get('motivoSugerencia')})")
            notas += p.get("avisos") or []
            if p.get("error"):
                notas.append(f"ERROR: {p['error']}")
            titulo = texto(p.get("titulo")).replace("|", "/")
            saga = ""
            if p.get("sagaNombre"):
                saga = f"{texto(p['sagaNombre'])} ({p.get('sagaFuente') or '?'})".replace("|", "/")
            total = p.get("totalSaga") or ""
            print(
                f"| {titulo} `{p.get('ejemplarId')}` | {p.get('usuarioId')} | {p.get('confianza') or ''} | "
                f"{rell.replace('|', '/')} | {saga} | {total} | {port} | {'; '.join(notas).replace('|', '/')} |"
            )
    dup = inf.get("duplicados") or []
    if dup:
        print("\n## Posibles duplicados (solo aviso)\n")
        for d in dup:
            print(f"- {d.get('titulo')} (usuario {d.get('usuarioId')}): {', '.join(d.get('ejemplares', []))}")


if __name__ == "__main__":
    main()
