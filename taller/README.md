# Taller de La Biblioteca AH

Servicio Python 3.12 (FastAPI + trabajadores en segundo plano, **mismo proceso**) que:

1. **Convierte** EPUB, PDF con texto, DOCX, DOC y TXT a un EPUB3 normalizado con un id estable por frase
   (`<span class="bah-f" id="cNNN-sNNNNN">`), más `estructura.json`, `portada.jpg` y `frases/cap-NNN.json`.
2. **Genera la voz** de un capítulo (edge-tts, frase a frase, con caché): `cap-NNN.m4a` (AAC-LC mono 48 kbps),
   `cap-NNN-2x.m4a` (atempo=2.0) y `cap-NNN.tiempos.json` (tiempos por frase y por palabra).

El contrato vinculante está en `../documentación/contratos.md` (§2 volumen, §3 ids, §4-6 JSON, §7 cola, §8 voces).

## Estructura

```
app/
  __main__.py          arranque: valida la configuración y lanza uvicorn (python -m app)
  cli.py               conversión / voz a mano, sin base de datos (python -m app.cli …)
  api/servidor.py      FastAPI: GET /salud, GET /voces; ciclo de vida (hilos de trabajo, muestras de voz)
  config/              ajustes.py (pydantic-settings), rutas.py (/datos), registro.py (logs clave=valor)
  dominio/             modelo.py (Libro, Capitulo, NodoToc, errores), mensajes.py (textos al usuario), voces.py
  cola/                repositorio.py (SQL de bah_lib_trabajo/archivo/audio), trabajador.py (bucle + manejadores)
  conversion/          desde_epub|pdf|docx|txt.py → html_util (limpieza) → normalizador → segmentador
                       → frases (spans por frase) → epub_salida (EPUB3) ; convertir.py orquesta
                       limites.py (topes anti zip-bomb), aislado.py (subproceso acotado), partir.py (troceo de
                       capítulos largos), metadatos.py (títulos genéricos, "Apellido, Nombre")
  voz/                 motor.py (MotorDeVoz, EdgeTts, PiperLocal pendiente), capitulo.py (síntesis + ensamblado),
                       alineacion.py (palabras → offsets del texto visual), audio.py (ffmpeg), muestras.py
tests/                 corpus generado por programa (corpus.py) + pruebas pytest
```

## Novedades 0.4.0 (contratos §12)

- **Estructura v2** (`conversion/estructura.py`): cada capítulo de `estructura.json` lleva `tipo`, `region`, `numero`,
  `enVoz`, `palabrasVoz` y `origenTipo` (epub:type → landmarks/guide → linear → título → posición), con `"version": 2`.
  Los XHTML con varios capítulos del índice se parten (libros nuevos); notas, «sobre el autor» y no lineales ya no se
  pegan al último capítulo; metadatos OPF con criterio (título main, solo autores, idioma ISO 639-1).
- **RECLASIFICAR_ESTRUCTURA** (`conversion/reclasificar.py`, hilo `estructura`): añade esa clasificación a libros ya
  convertidos sin cambiar índices; idempotente.
- **Voz** (`voz/lectura.py`, `voz/volumen.py`): capa de lectura al sintetizar (números, abreviaturas, URL, emojis,
  otros idiomas → voz multilingüe, diccionario de pronunciación del payload; con `"regenerar": true` rehace un capítulo LISTO sin quitarle el audio viejo hasta tener el nuevo), frases mudas en vez de capítulos en
  ERROR, MP3 truncados fuera de la caché, pausas 0,4/0,35/0,7/1,0 s y silencios internos ≤ 0,40 s, −18 LUFS /
  −1,5 dBTP (ganancia por voz calibrada en `cache-voz/volumen.json`), 2x desde el PCM y envolvente en `tiempos.json`.
- Audio ya generado: no se regenera; suena como en 0.3.3 hasta que se regenere su capítulo.
- Arreglos de la validación 0.4.0: `estructura.json` lleva `"clasificador": 2` (versión de las reglas; RECLASIFICAR
  rehace los v2 con un clasificador menor, solo los campos de la clasificación); cuentos y poemas cortos con nombre son
  cuerpo; si nada queda en voz, se lee todo lo que tiene texto; libros en otro idioma enteros con voz multilingüe; pico
  verdadero medido en el m4a final (≤ −1,5 dBTP) y silencios internos medidos por energía (contratos §12).

## Configuración (variables de entorno, validadas al arrancar)

| Variable | Defecto | Notas |
|---|---|---|
| `TALLER_DB_URL` | **obligatoria** | `postgresql://USUARIO:CLAVE@postgres:5432/biblioteca_db`. Sin ella el proceso sale con código 2 y un mensaje claro |
| `TALLER_DATOS` | `./datos-dev` (`/datos` en la imagen) | raíz del volumen compartido con biblioteca-service |
| `TALLER_PUERTO` | `8926` | |
| `TALLER_INTERVALO_SEG` | `2` | sondeo de la cola |
| `TALLER_MAX_INTENTOS` | `3` | |
| `TALLER_MINUTOS_ATASCADO` | `5` | EN_CURSO sin latido durante más de esto vuelven a PENDIENTE (barrido periódico) |
| `TALLER_INTERVALO_BARRIDO_SEG` | `60` | cada cuánto se barren los EN_CURSO colgados |
| `TALLER_HILOS_VOZ` | `2` | trabajos de voz simultáneos (un capítulo largo no bloquea a los demás) |
| `TALLER_CONCURRENCIA_VOZ` | `4` | peticiones simultáneas a edge-tts **por hilo de voz** |
| `TALLER_CONCURRENCIA_VOZ_URGENTE` | `8` | (v1.5) las mismas, para el capítulo que alguien escucha (prioridad ≤ 10) |
| `TALLER_HILO_VOZ_URGENTE` | `true` | (v1.5) hilo `voz-urgente` que solo toma prioridad ≤ `TALLER_PRIORIDAD_URGENTE` (10) |
| `TALLER_INTERVALO_VOZ_SEG` | `0.5` | (v1.5) sondeo de la cola de los hilos de voz |
| `TALLER_AISLAR_CONVERSION` | `true` | cada conversión en un subproceso con memoria y tiempo acotados |
| `TALLER_MEMORIA_CONVERSION_MB` | `1536` | tope de memoria virtual del subproceso de conversión |
| `TALLER_TIEMPO_CONVERSION_SEG` | `1200` | tiempo máximo de una conversión |
| `TALLER_TRABAJADORES` / `TALLER_MUESTRAS` | `true` | apagar hilos / generación de muestras (pruebas) |
| `TALLER_LOG` | `INFO` | |

Zona horaria del contenedor: `America/Bogota`. Logs: `fecha nivel=… hilo=… trabajo=<id> archivo=<id> origen=… msg=…`.

## Cola de trabajos

Hilos: `conversion` (tipo `CONVERTIR`), `metadatos` (`RELEER_METADATOS`), `estructura` (`RECLASIFICAR_ESTRUCTURA`,
0.4.0) y `voz`, `voz-2`… (`TALLER_HILOS_VOZ`, tipo `VOZ_CAPITULO`); la voz nunca
bloquea conversiones y un capítulo largo no deja esperando a los demás.
(v1.5) Más `voz-urgente`, reservado al capítulo que se escucha. Síntesis por partes (contratos §6 bis): las frases
se piden en orden y se ensamblan mientras llegan; la primera parte (3 frases) sale a los pocos segundos y la web
empieza a sonar con ella. Las 3 primeras frases no hacen cola y se duplican si tardan más de 2 s; mientras un
capítulo pedido no tiene su primera parte, las precargas no empiezan frases nuevas.
SQL de toma = el del contrato **más** `AND tipo = ANY(%(tipos)s)` en la subconsulta (ver `cola/repositorio.py`).
Fallo: intentos < 3 → `PENDIENTE` (con el mensaje en `error`); 3.º fallo o error sin arreglo (`ErrorDefinitivo`:
PDF escaneado, formato no soportado, archivo dañado, DRM, voz inexistente, libro desmesurado…) → `ERROR`.
Los mensajes al usuario salen de `dominio/mensajes.py` y nunca llevan detalle técnico (va al log).

Recuperación (QA DA-01):
- Todo trabajo en curso refresca `actualizado` cada 60 s (latido, en un hilo aparte).
- Al arrancar se devuelven a `PENDIENTE` **todos** los `EN_CURSO` de los tipos del taller (hay un único taller por
  base de datos: lo que estaba en curso murió con el proceso anterior), junto con su archivo (`PROCESANDO` →
  `PENDIENTE`) o su audio (`GENERANDO` → `PENDIENTE`). El contador de intentos no se toca: un archivo que tumba el
  proceso tres veces acaba en `ERROR`.
- Un barrendero devuelve a `PENDIENTE` cada minuto los `EN_CURSO` sin latido desde hace `TALLER_MINUTOS_ATASCADO`.

Libro retirado mientras se procesa (QA DA-14/DA-28): el taller comprueba que el original, la fila de
`bah_lib_archivo` y la carpeta `normalizados/` siguen existiendo; si no, borra lo que escribió y termina el trabajo
sin reintentos. El UPSERT de `bah_lib_audio` solo inserta si el archivo existe (no deja filas huérfanas).

Disco (0.7.2 / 0.7.4): el mantenimiento diario del taller (`cola/mantenimiento.py`) poda `cache-voz` sin uso
(`TALLER_DIAS_CACHE_VOZ`, 60), purga los trabajos HECHO viejos (`TALLER_DIAS_TRABAJOS_HECHOS`, 90) y solo **mide** el
audio. El audio de los libros que ya nadie va a escuchar lo libera biblioteca-service (`TareaAudiosLeidos`,
`BIBLIOTECA_AUDIOS_LEIDOS` = activo | ensayo | apagado y `BIBLIOTECA_AUDIOS_LEIDOS_DIAS`, 7): borra sus filas de
`bah_lib_audio` y sus ficheros de `audio/<archivo>/`; si alguien vuelve a escucharlo, el taller recibe trabajos
`VOZ_CAPITULO` como para un libro nuevo. Un trabajo con `"regenerar": true` de un capítulo cuyo audio ya no está
hace una generación normal (`_hay_audio`).

Seguridad de la conversión (QA SE-01): topes antes de leer (ZIP: entradas, tamaño total y por parte, ratio de
compresión; TXT 32 MB; DOC 64 MB; PDF 3000 páginas; ver `conversion/limites.py`) y subproceso con `RLIMIT_AS`,
`oom_score_adj=1000` y tiempo máximo: un archivo hostil acaba en `ERROR` con un mensaje claro sin tumbar el servicio.

## Pruebas y calidad (una sola puerta)

No hace falta Python, ffmpeg, pandoc ni LibreOffice en el PC: todo corre dentro de la imagen.

```bash
cd taller
docker build --target pruebas -t bah-taller:pruebas .
docker run --rm bah-taller:pruebas          # ruff check + ruff format --check + mypy + pytest (cobertura ≥ 85 %)
```

Opcionales:

```bash
# Pruebas contra PostgreSQL real (SQL de la cola, SKIP LOCKED concurrente, upserts)
docker network create bah-prueba
docker run -d --name bah-pg-prueba --network bah-prueba -e POSTGRES_PASSWORD=prueba -e POSTGRES_DB=biblioteca_db postgres:14
docker run --rm --network bah-prueba \
  -e TALLER_DB_URL_PRUEBA=postgresql://postgres:prueba@bah-pg-prueba:5432/biblioteca_db \
  bah-taller:pruebas python -m pytest -q -m postgres --no-cov
# Prueba con internet (edge-tts real)
docker run --rm bah-taller:pruebas python -m pytest -q -m red --no-cov
```

## Ejecutar

```bash
docker build -t bah/taller .
docker run --rm -p 127.0.0.1:8926:8926 -v "$PWD/../datos-dev:/datos" \
  -e TALLER_DB_URL=postgresql://biblioteca:CLAVE@host.docker.internal:5433/biblioteca_db bah/taller
curl http://127.0.0.1:8926/salud
```

En el stack completo lo levanta `../docker-compose.yml` (servicio `taller`).

Herramienta manual sin base de datos (dentro del contenedor):

```bash
python -m app.cli convertir /ruta/libro.epub 00000000-0000-0000-0000-000000000001
python -m app.cli voz 00000000-0000-0000-0000-000000000001 edge.es-ES-AlvaroNeural 0
```

## Pendiente (conocido)

- OCR de PDF escaneados (Ola 7): hoy quedan en `ERROR` con "PDF escaneado: el OCR llegará en una ola posterior".
- Motor Piper local: solo la interfaz (`PiperLocal`), sin modelos descargados.
- PDF: las imágenes internas no se copian (solo la portada = página 1); capítulos con granularidad de página.
- PDF sin marcadores: capítulos por tramos de 15 páginas, no por los títulos grandes (QA DA-22 / CF-11).
- Voz: entonación de incisos de diálogo (M-10) y lectura de tablas por filas (hoy se omiten): pendientes.
- PDF a tres columnas: el orden de lectura se mezcla (QA DA-23; dos columnas sí va bien).
- RTF/MOBI/AZW3/FB2 (Calibre) no soportados todavía.
