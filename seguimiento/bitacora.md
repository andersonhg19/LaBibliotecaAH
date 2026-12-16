# La Biblioteca AH - Registro de Mejoras y Actividades
## Estado: 0.5.0 en produccion (rama main, github.com/andersonhg19/LaBibliotecaAH)
## Servicios: discovery (8860), gateway (8920), auth (8921), biblioteca-service (8925), taller Python (8926), traductor, web
## Ultima actualizacion: 2026-12-05

---

## Estado Actual
- En produccion la 0.5.0 (todas las imagenes `bah/*:0.5.0`, verificado el 2026-12-05); QA sigue viva con `:qa`.
- Plan maestro aprobado y ejecutado por olas (`documentación/plan-maestro.md`); las entradas de abajo van en orden.
- Pendiente de la auditoria 2026-12-05: ver la ultima entrada.

---

### 2026-11-10 - Fase 0: Investigacion y plan
**Actividad:**
- Investigacion de la app de referencia "Lector de textos" / Voice Aloud Reader (App Store ES/US/GB/DE, politica de privacidad, ficha ONCE, 595 resenas).
- Investigacion de voces TTS en espanol (edge-tts, Azure, Polly, Google, Piper, Kokoro, Chatterbox, Qwen3-TTS), reproduccion en segundo plano (react-native-track-player v5; expo-audio topa en 2x), conversion de documentos (PyMuPDF, ebooklib, pandoc, LibreOffice, Calibre), lector (foliate-js), metadatos (Open Library, Google Books, Claude) y distribucion iOS.
- Exploracion de Oh Churus para reutilizar: auth/JWT/roles/modulos/auditoria, gateway, discovery, frontend (contextos, atomos, tema), CI, Sonar.
- Inspeccion del servidor casa: Intel Core 5 210H, 32 GB RAM, RTX 5050 Laptop 8 GB; C: NVMe 1 TB; D: (WD Elements USB) y E: (ADATA HD330 USB) externos.

**Hallazgos clave:**
- No existe una voz "Carlos" de Espana en ningun catalogo: Polly Carlos = es-US; Nuance Carlos = es-CO; Azure Carlos = es-HN.
- La referencia no tiene notas, marcadores ni temporizador; su biblioteca es pobre (lo que mas critican).

**Decisiones (Anderson, 2026-11-10):**
- D1: copia propia del modulo administrativo (Oh Churus no se toca).
- D2: nada instalado; web en Docker usada desde Safari/Chrome por Tailscale. Primera tarea de la Ola 0: prueba P1 de pantalla bloqueada en el iPhone.
- D3: voz por defecto Alvaro (es-ES-AlvaroNeural, edge-tts); las otras 8 voces de la Sala de voces quedan disponibles.
- D4: archivos en E:\LaBibliotecaAH, respaldos en D:.
- D5: los libros estan en Google Drive, iCloud y el iPhone; Anderson los sube a mano. La subida web debe aceptar varios archivos y funcionar con el selector de Safari/Chrome (que da acceso a iCloud Drive y Google Drive).
- Anderson aprobo el plan y pidio avanzar todo lo posible, no solo la Ola 0.

### 2026-11-10 - Ola 0: Cimientos (en curso)
**Hecho:**
- `git init` en `Z:\Personales\LaBibliotecaAH` (rama main; safe.directory agregado en el PC Rhiscom), `.gitignore`, `README.md`.
- `documentación/contratos.md`: contrato entre backend, taller y frontend (puertos, /datos, ids de frase, estructura.json, tiempos.json, cola de trabajos en Postgres, API y DTOs).
- Puertos en casa verificados libres: 3100, 5433, 8860, 8920, 8921, 8925, 8926. Tailscale: **7050** (web) y **7051** (API) — 7010/7011 ya estaban ocupados por otro proyecto.
- **Prueba P1 desplegada** en casa: `https://casa.tail60fcb5.ts.net:7052/` (contenedor `bah-p1`, nginx:1.28-alpine, 127.0.0.1:3102, archivos en `C:\srv\biblioteca-p1`). Dos capitulos con Alvaro en m4a AAC 48 kbps + variantes 2x. **Resultado 2026-11-10 (iPhone de Anderson, Safari): OK** — la voz de Alvaro suena y los botones de velocidad funcionan. El plan web (sin app instalada) queda confirmado. Pendiente confirmar en Android.
  Para retirarla: `docker rm -f bah-p1` y `tailscale serve --https=7052 off`.
- En paralelo (agentes): `backend/` (copia adaptada de Oh Churus + biblioteca-service), `taller/` (conversion + voz), `frontend/` (web).
- `documentación/estandares.md` (39 reglas, a pedido de Anderson: nivel HexaQuantum/Oh Churus o mejor), CI `.github/workflows/ci.yml`, hook `.githooks/commit-msg` (commits convencionales), compose endurecido (TZ Bogota, CORS obligatorio, postgres:14.15).

#### Taller (Python) — TERMINADO 2026-11-10
- Capas `app/{api,config,dominio,cola,conversion,voz}`; Dockerfile multi-etapa `python:3.12.16-slim-bookworm`, no root, healthcheck (imagen 1,19 GB por LibreOffice/ffmpeg/pandoc).
- Calidad: ruff + mypy limpios, **73 pruebas, 89% cobertura**; pruebas con postgres:14 real (cola, SKIP LOCKED con 4 hilos) y edge-tts real.
- Humo real: 4 formatos convertidos a LISTO, PDF escaneado → ERROR con mensaje claro, 9 muestras de voz, capitulo con Alvaro 24,42 s (1x) / 12,20 s (2x), tiempos exactos contra ffprobe.

| Decision | Eleccion | Motivo |
|---|---|---|
| Toma de trabajos | filtro `tipo = ANY(:tipos)` | un hilo de conversion y otro de voz, sin robarse trabajos |
| frases.json | + `finParrafo`, `esTitulo` | pausas naturales (250/500/700 ms) |
| Reintentos | vuelve a PENDIENTE con el error; ERROR al 3.º o si no tiene arreglo | no perder trabajos por fallos transitorios |
| PyMuPDF | 1.28.2 (no 2.x) | la 2.x arrastra onnxruntime+numpy (~200 MB) sin uso |

Pendiente del taller: OCR, Piper, RTF/MOBI, imagenes internas de PDF.

#### Backend (Java) — TERMINADO 2026-11-10
- `mvn -B clean verify` verde en los 5 modulos con JaCoCo bloqueante: auth-service 230 pruebas (95,5% lineas / 84,6% ramas); biblioteca-service 91 pruebas con Testcontainers postgres:14 (97,1% / 88,7%); gateway 4; discovery 1.
- Documentacion: `documentación/codigos-de-error.md`, `documentación/api/{auth,biblioteca}-service.json` (vigiladas por `LaSpecPublicadaEstaAlDiaTest`), `collection/La Biblioteca AH.postman_collection.json` (52 peticiones).
- Compose: los servicios Java construyen con `context: ./backend` (Dockerfile multi-etapa con pom padre); se quito `AUTH_SERVICE_URL` (no se usa).

| Decision | Eleccion | Motivo |
|---|---|---|
| Obra | una por ejemplar; autores `text[]` | corregir datos de un libro no altera el del otro usuario |
| Pagina por defecto | 30 (max 200) | lo fija el contrato |
| Registro publico | asigna rol USER | hueco heredado de Oh Churus cerrado |
| Semilla de usuarios | solo si existe `SEED_*_PASSWORD` | sin contrasenas en el repo |
| Cobertura en Z: | archivo jacoco en tmp local, cierre de JVM 300 s | en el recurso SMB la cobertura salia en 0% |
| Progreso | no se audita en `bah_lib_cambio` | llega cada pocos segundos |

Pendiente del backend: Karate; archivo huerfano en `originales/` si falla la transaccion a mitad; sesiones de lectura, `visible_hogar` y bibliotecario IA (olas posteriores).

#### Frontend (Expo web) — TERMINADO 2026-11-10
- tsc limpio, ESLint `--max-warnings=0`, Prettier, Jest 17 suites / 184 pruebas; export web y Docker multi-etapa (node 20.18.1-alpine, no root, healthcheck).
- Estanteria de roble procedural, efecto de libro fisico (sacar, girar, bisagra), catalogo con 7 pestanas y facetas, subida multiple, ficha, lector foliate-js con notas re-ancladas, motor de voz de un solo `<audio>` + Media Session, 0.5–5x, resaltado de frase/palabra.
- Modo demo (`npm run demo`) con libro propio "El guardian de los lomos".

### 2026-11-10 - Integracion local (stack completo en docker compose)
**Fallos encontrados y corregidos:**

| Fallo | Causa | Arreglo |
|---|---|---|
| `database "auth_db" does not exist` | Docker Desktop no ve bind mounts de la unidad de red Z:; en casa tampoco habria repo | imagen propia `bah/postgres` con `init-databases.sql` horneado (`backend/init-db/Dockerfile`) |
| Conversion → `PermissionError` | biblioteca-service (uid 999) creaba originales 0600; el taller es uid 10001 | todas las imagenes Java con uid/gid 10001 + `temporal()` crea 0644 |
| Taller sin tablas al arrancar | arrancaba antes que Flyway de biblioteca-service | `depends_on: biblioteca-service: service_healthy` |
| Web atascada en "preparando" con ERROR_CONVERSION | el tipo `EstadoAudio` no tenia los estados v1.1 | tipos + mensajes + 2 pruebas en `motorAudio.test.ts`; contrato §API actualizado |

**Humo de punta a punta por el gateway (todo OK):** login, token invalido → 401, subida de 2 archivos (EPUB + TXT) → LISTO en 2 s con metadatos del EPUB, EPUB con Range → 206, voces con Alvaro por defecto, audio cap. 0 con Alvaro LISTO en 8 s (1x, 2x y tiempos servidos con 206), progreso guardado y retomado, Samy no ve el libro de Anderson (404). CORS acepta `localhost:3100` y rechaza otros origenes (403).
**Web real contra el backend (Chrome sin cabeza):** entrada → estanteria → ficha (indice con minutos) → lector (EPUB del servidor) → reproductor; todas las llamadas 200 y consola sin errores.
- Verificacion final 2026-11-10: biblioteca-service 91 pruebas + puerta JaCoCo OK tras el cambio de permisos; motorAudio 11 pruebas OK; tsc y ESLint limpios; imagen web reconstruida.

### 2026-11-11 - Ola 8 (adelantada): despliegue en casa
- Repo publico `github.com/andersonhg19/LaBibliotecaAH` (cuenta personal), commit inicial `7aa9e05`; `.gitattributes` fija LF.
- Imagenes `0.1.0` (web construida con `API_URL=https://casa.tail60fcb5.ts.net:7051`) → `docker save | gzip` (1 GB) → scp → `docker load` → `docker compose up -d --no-build` en `C:\srv\biblioteca-ah`.
- `.env` de casa con secretos nuevos (solo en casa). Datos en `E:\LaBibliotecaAH\datos`.
- Tailscale: **7050** web → 3100, **7051** API → 8920 (solo tailnet).
- Humo en casa por la tailnet con la cuenta admin (luego retirados los libros): todo OK, conversion 4 s, voz Alvaro 4 s, CORS solo para el origen 7050.
- Respaldo: `ops/respaldo.ps1` + tarea `BibliotecaAH-Respaldo` diaria 03:30; prueba manual OK (`D:\respaldos\biblioteca\2026-11-11_0004`).
- Oh Churus sin cambios (contenedores siguen arriba).
- Pendiente: probar en el iPhone y en el Android de Samy; retirar la prueba P1 (`bah-p1`, puerto 7052) cuando ya no haga falta.

### 2026-11-11 - Todo pasa al PC de casa; ronda de QA especializada
**Pedido de Anderson:** el Lenovo queda solo como consola; construir, probar y desplegar se hace en casa. Claves de admin/anderson/samy = `<clave>` e inicio de sesion con correo **o alias** (`anderson`). QA a fondo con QA especializados (como en Oh Churus) porque "falta muchisimo en diseño" y hay muchos bugs.

| Decision | Eleccion | Motivo |
|---|---|---|
| Docker build/pull en casa | tarea `BibliotecaAH-Sesion` (Interactive) + `ops/en-sesion.ps1` y `ops/casa-sesion.sh` | por SSH falla el gestor de credenciales de Docker Desktop ("A specified logon session does not exist") |
| Instancia de QA | proyecto `biblioteca-ah-qa` en casa, `.env` en `C:\srv\biblioteca-ah-qa`, datos `E:\LaBibliotecaAH-qa`, puertos web 4100 / gateway 9920 | probar sin tocar produccion ni Oh Churus |
| Puertos del compose | `PUERTO_*` en `.env` (por defecto los de siempre) | dos instancias en la misma maquina |
| Maven en casa | 3.9.9 portable en `C:\tools` (sha512 verificado) | no habia; pruebas del backend en casa |
| Claves <clave> | produccion: UPDATE directo con hash bcrypt (no en migraciones: repo publico); QA: `SEED_*=<clave>` | pedido explicito de Anderson |

- Stack local del Lenovo bajado y sus imagenes borradas.
- QA lanzados sobre la instancia de casa: UX/diseño, lector y voz, biblioteca, seguridad, conversion y datos; en paralelo, desarrollo del login por alias.

### 2026-11-11 - Backend: arreglos de la ronda de QA (seguridad, biblioteca, datos) — contrato v1.2
Sin commit. Detalle de cambios de API en `documentación/contratos.md` (Cambios v1.2) y `codigos-de-error.md`.

| Decision | Eleccion | Motivo |
|---|---|---|
| Revocar sesiones (SE-02) | claim `ver` + columna `version_sesion` (V4 auth); auth la comprueba en BD por peticion; biblioteca pregunta a `POST /v1/auth/sesion` con cache 30 s por (usuario, version), revocada 10 min, auth caido = pasa con la firma (5 s) | auth_db es de auth; leerla desde biblioteca ataria esquemas; 30 s de retraso maximo es aceptable para 2 usuarios y no tumba la lectura si auth cae |
| Vida del token | `EXP_TIME` 24 h + `POST /v1/auth/renovar` | token robado acotado aunque la revocacion fallara; la web renueva sin pedir clave |
| Registro publico (SE-03) | `REGISTRO_PUBLICO=false` por defecto | app privada; el admin crea cuentas |
| Correos (SE-04) | normalizar en codigo + migracion Java V5; gemelas NO se fusionan (WARN con ids); indice unico `lower(email)` solo en PostgreSQL y solo sin gemelas | fusionar mezclaria bibliotecas; un indice que falla tumbaria el arranque |
| Freno de login (SE-08) | por cuenta+origen (5/5 min), por origen (20/10 min), global (60/min); origen = X-Forwarded-For contando `LOGIN_PROXIES_CONFIABLES` saltos | backoff solo no evita que otro te bloquee; con el origen fiable, los fallos ajenos no te bloquean |
| Retirar (BI-01) | borrado logico del ejemplar (V2 biblioteca: `retirado_en`, `archivo_sha256`); reaparece al volver a subir el mismo fichero; deseos se borran | conserva todo sin tocar el modelo de anotaciones; el archivo fisico se libera igual |
| null en `/libros/save` (BI-07/08) | setters que anotan los campos presentes | distingue ausente de null sin dependencias nuevas |
| Doble peticion (BI-09/10) | `ON CONFLICT DO NOTHING` en estantes/favoritos; candado `pg_advisory_xact_lock` + ventana 10 s para comentarios y anotaciones; `DataIntegrityViolation` → 101 | sin columnas nuevas ni claves de idempotencia que la web aun no manda |
| Subida simultanea (DA-13) | `saveAndFlush` + reintento unico; si la transaccion se deshace el fichero vuelve a su temporal | ni 103 ni carpetas huerfanas |
| Restos del taller (DA-14/28) | borrar trabajos/audio al retirar el ultimo; `TareaLimpieza` horaria (filas sin archivo y carpetas UUID sin fila con > 6 h) | el taller puede escribir tarde; el contrato le pide comprobar que el archivo existe |
| Audio en ERROR (DA-02) | se informa con `error`; solo `reintentar: true` reencola; sin latido 10 min = muerto en biblioteca (`TrabajoRepository.MINUTOS_SIN_LATIDO`), el taller ya reabre a los 5 (`TALLER_MINUTOS_ATASCADO`) (DA-01; corregido en v1.3.2: aqui decia 30) | evita la cola infinita |
| Progreso (SE-13/BI-05) | fecha > ahora+2 min → hora del servidor (tambien la guardada); NaN/rango → 120 | descongela progresos y no confia en relojes adelantados |
| Topes (SE-07) | env para subida/espacio/estantes; @Size fijos en DTO para textos | los de despliegue cambian por maquina; los de texto son contrato |

Pendiente para frontend: renovar token, reemplazar token tras cambiar la clave, 401 = volver a login, texto del dialogo de retirar, `reintentar` en el reproductor, `yaLoTenias`, facetas por pestaña, `null` para vaciar, Recién llegados con `pestana TODO`, CSP en `serve.json`, clave minima 10.
Taller: ya comprueba que el archivo existe antes de escribir y late cada 60 s (cambios anotados en contratos v1.2).
- Compilacion 2026-11-11: `mvn -B clean verify` en casa OK en los 5 modulos (auth 355 pruebas, biblioteca 128, gateway 8, discovery 1); JaCoCo auth lineas 0.966 / ramas 0.871, biblioteca 0.96 / 0.87. Specs regeneradas y coleccion Postman (59 peticiones).

### 2026-11-11 - Traducción autoalojada inglés → español (contrato v1.3)
**Pedido de Anderson:** "la opción de traducción desde inglés que tiene la app de referencia sería genial". Sin commit.

| Decision | Eleccion | Motivo |
|---|---|---|
| Motor | LibreTranslate `v1.9.6` (imagen oficial, modelos Argos en↔es) | funciona tal cual, mantenido, sin codigo propio; medido en casa: ~0,2 s por frase, capitulo de 1 100 palabras en ~6 s, 3 100 en ~13 s, ~460 MB con 2 procesos |
| Alternativa medida | Opus-MT `opus-mt-en-es` con CTranslate2 int8 en CPU: ~0,09 s por frase, 3 100 palabras en 4,7 s, modelo 78 MB, y claramente mejor en las 15 frases de prueba (LibreTranslate: ~7 errores graves, p. ej. "lighthouse keeper" → "guardaespaldas"; Opus-MT: 1). `tc-big` mas fluido pero 2x mas lento | no se adopta aun: exige imagen y servicio propios (API compatible con LibreTranslate, deteccion de idioma, pruebas y puerta de calidad). Queda como opcion B para Anderson: el cliente ya habla el protocolo de LibreTranslate, el cambio seria solo de imagen |
| GPU | no | la CPU ya traduce un capitulo en segundos; CUDA en la RTX 5050 (sm_120) complica la imagen sin necesidad |
| Capitulos en segundo plano | ejecutor acotado en biblioteca-service (1 hilo, cola 20, 429 si se llena), NO la cola `bah_lib_trabajo` del taller | el traductor es HTTP y el cliente con timeouts ya esta en Java; el taller esta ocupado con la voz y tocarlo exige Python + puerta de calidad; si se reinicia, el estado sale de los ficheros y la siguiente consulta relanza |
| Corto vs largo | <= 1500 caracteres en la misma peticion (LISTO); mas, PENDIENTE con `progreso` | lo corto no obliga a la web a sondear |
| Cache | textos sueltos en `bah_lib_traduccion` (V3, sha256 de origen\|destino\|texto, sin usuario, purga a 180 dias); capitulos en `normalizados/{archivoId}/traducciones/{destino}/cap-NNN.json` con el sha256 de las frases | compartido por archivo; si el taller reconvierte, se rehace solo; se borra con el archivo |
| Freno | 20 000 caracteres/min por usuario en textos sueltos (la cache no cuenta) y 30 capitulos nuevos/hora → 429 | nadie satura el traductor; leer lo ya traducido es libre |
| Traductor caido | 503 `traductorNoDisponible` solo en traduccion; biblioteca-service sin `depends_on` al traductor | la lectura no depende del traductor |
| Puerto | sin publicar (solo red interna) | QA y produccion usan el mismo compose: un puerto fijo en 127.0.0.1 chocaria |

- Prueba real en casa (jar nuevo + postgres:14 + LibreTranslate propios, contenedores borrados al terminar): capitulo de 78 frases / 1 092 palabras (texto original escrito para la prueba) → PENDIENTE en 0,4 s, LISTO en 6,6 s; segunda lectura 27 ms; otro usuario 102; texto suelto 194 ms frio / 15 ms de cache; traductor parado → 503 con mensaje y el resto de la API OK.
- Pendiente para frontend: boton traducir seleccion (`/v1/traducir`) y modo "capitulo traducido" (`/v1/traducir/capitulo`, sondear cada 2-3 s mientras PENDIENTE, mostrar `progreso`, `error` y `reintentar`).
- Pendiente de despliegue: la imagen `libretranslate/libretranslate:v1.9.6` ya esta descargada en casa; primer arranque descarga ~394 MB de modelos al volumen.
- Compilacion 2026-11-11: `mvn -B -pl biblioteca-service clean verify` en casa OK, 161 pruebas (antes 128), JaCoCo lineas 0.966 / ramas 0.887. Spec regenerada; coleccion Postman 63 peticiones.

### 2026-11-11 - Traductor propio: Opus-MT + CTranslate2 en lugar de LibreTranslate (contrato v1.3.1)
**Pedido de Anderson:** adoptar la opcion B medida en la entrada anterior (Opus-MT con CTranslate2), con servicio
propio y la misma API, sin tocar biblioteca-service. Sin commit.

| Decision | Eleccion | Motivo |
|---|---|---|
| Motor | Opus-MT `Helsinki-NLP/opus-mt-en-es` y `opus-mt-es-en` (revisiones `5bc4493` y `c96e2c5`, sha256 de cada archivo fijado) en CTranslate2 int8, CPU | 1 error grave frente a 7 de LibreTranslate en las 15 frases de novela; 2,6x mas rapido en un capitulo; 79 MB por modelo |
| Servicio | `traductor/` (FastAPI) con la API de LibreTranslate que usa `TraductorClient` (`POST /translate` con `q` texto o lista, `source` incl. `auto`, `translatedText`, `detectedLanguage`), mas `/detect`, `/languages`, `/health` | biblioteca-service no cambia (mismo puerto 5000 y `TRADUCTOR_URL`); verificado con su jar real |
| Modelos | convertidos EN LA CONSTRUCCION (etapa `modelos`: torch CPU 2.5.1 + transformers 4.46.3 + ctranslate2 4.6.0, solo ahi); la imagen final lleva ctranslate2 + sentencepiece + fastapi/uvicorn | arranca en ~1 s sin internet y sin volumen; nada de torch en ejecucion |
| ctranslate2 | 4.6.0 en conversion y en ejecucion | el conversor de 4.9.0 pasa `dtype=` y exige transformers >= 4.56 (+ torch >= 2.6 para leer `pytorch_model.bin`); 4.6.0 es la combinacion ya probada en casa y misma version a ambos lados = mismo formato |
| Tokenizacion | SentencePiece directo (`source.spm` + `</s>`, `target.spm` al decodificar) | reproduce exactamente al tokenizador de transformers: 15/15 frases identicas a `opus.json` con beam 4 |
| Dependencias | `requisitos/*.in` → `requirements*.txt` y `requisitos/convertir.txt` con hashes (pip-tools 7.6.2, `--require-hashes`); base `python:3.12.16-slim-bookworm` | versiones exactas y verificables |
| beam | 4 (`TRADUCTOR_BEAM`) | medido: beam 1 = 10 de 15 frases distintas y peores ("el viento se desgarró en las persianas"); beam 2 = 4 distintas, una con error de concordancia ("silencio... pesadas y pacientes... la rompiera") y 3,0 s por capitulo frente a 4,8 s; beam 5 no mejora y es mas lento |
| Hilos | `TRADUCTOR_HILOS=4`, `TRADUCTOR_LOTES_PARALELOS=1` | capitulo: 4x1 = 4,8 s; 2x1 = 7,1 s; 6x1 = 14,7 s; 8x1 = 17,8 s (se pisa con la casa); 4x2 = 8,5 s; 2x2 = 6,6 s y pico al limite de 768 MB |
| Segmentacion | frases sin cortar en abreviaturas (Mr., Dr., St., Sra., e.g., U.S.), iniciales ni citas abiertas; corta antes del inciso del narrador ("—¿Quien anda ahi? —pregunto.") ; frases > 400 caracteres por ; : o , | conserva espacios, sangrias y saltos tal cual |
| Tipografia | comillas “” y «» se enderezan para el modelo y se reponen (Opus-MT BORRA las “”); raya inicial y cursiva que envuelve la frase se apartan; cursivas interiores con segunda pasada marcada con «» (el modelo borra los `*`); coma fuera de las comillas en espanol | medido con casos en casa |
| Nombres propios | heuristica de mayusculas (no al inicio de frase salvo rachas de 2+ palabras, o nombres ya vistos en el lote); si la 1a traduccion no conserva el nombre, 2a pasada con marcador ("Xantor") y se repone; si el marcador no sobrevive, queda la 1a; titulos en mayusculas se excluyen | "Thomas" ya no sale "Tomas", "Tobias"/"Elias" consistentes en todo el capitulo (LibreTranslate mezclaba Elias/Elías); nunca empeora la frase |
| Limites | 100 textos, 20 000 caracteres, 1 MB por peticion → 413; errores `{"error"}` 400/404/405/500/503 sin trazas | como `LT_BATCH_LIMIT`/`LT_CHAR_LIMIT` anteriores |
| Compose | `bah/traductor:${TAG}`, `build: ./traductor`, sin puerto, sin volumen, `mem_limit` 768 MB; se elimina `bah-traductor-modelos` | pico medido 527 MB |

Medidas en casa (contenedores propios `bah-traductor-prueba`, `-exp`, `-pg`, borrados al terminar), mismos scripts del
agente anterior (`C:\srv\biblioteca-ah-qa\qa\traductor-ct2\`):

| | LibreTranslate v1.9.6 | Traductor propio |
|---|---|---|
| Frase suelta (media de 15) | 186 ms | 109 ms |
| Capitulo 3 125 palabras (150 frases, 4 lotes de 40) | 12,6 s | 4,8 s |
| 2 lotes de 40 en paralelo | 14,4 s | 2,5 s |
| Punta a punta con biblioteca-service (capitulo 78 frases / 1 092 palabras) | LISTO en 6,6 s | LISTO en 3,5 s (2,3 s en el servidor) |
| Texto suelto por biblioteca-service, frio / cache | 194 / 15 ms | 133 / 18 ms |
| RAM reposo / tras traducir / pico | 200-260 / ~460 MB | 240 / 400-520 / 527 MB |
| Imagen | 201 MB comprimida + 394 MB de modelos al primer arranque | 244 MB comprimida con modelos |
| Arranque | ~28 s el primero (descarga), < 10 s despues | ~1 s, sin red |
| Errores graves en 15 frases | 7 | 1 |

- Punta a punta con el jar real de biblioteca-service: PENDIENTE en 0,35 s → LISTO 3,5 s; segunda lectura 40 ms; otro
  usuario 102; texto suelto con `origenDetectado: en`; traductor parado → 503 con mensaje y el resto de la API OK.
- Puerta: ruff + ruff format + mypy limpios; pytest 127 pruebas (126 unitarias con traductor falso + 1 de humo con el
  modelo real en la imagen `pruebas`), cobertura 99,5 %. CI: job `traductor` (sin el modelo).
- Pendiente (no hace falta para funcionar): `TraductorDeCapitulos` escribe `"motor": "libretranslate"` en el fichero
  del capitulo traducido (solo informativo); cambiarlo a `opus-mt` cuando se toque biblioteca-service.
- Pendiente de despliegue: construir `bah/traductor` en casa (ver `documentación/despliegue.md`) y `docker compose up -d traductor`.
- Compilacion 2026-11-11: `docker build --target pruebas` + `docker run` en casa OK (127 pruebas, 99,46 %); imagen final `bah/traductor:prueba-ct2` 821 MB.

### 2026-11-11 - Arreglos de la QA de regresion (contrato v1.3.2)
Informe: `documentación/pruebas/qa-regresion-api.md` (NU-01, NU-02, BI-15, BI-24, SE-16) + RG-02 (parte de
biblioteca-service) y UX-14 (textos de auth) pedidos por el integrador. El gateway lo arreglo el integrador (no se toco).

| Decision | Eleccion | Motivo |
|---|---|---|
| NU-01 frases largas | segmentador: `; : ,` → espacio mas cercano al centro → corte a 400 caracteres; motor: `trocear_tokens` a 480 piezas (prefiere `, ; :`, luego inicio de palabra) y `max_input_length=512` de red | nunca 503 por longitud, sin perder texto; la red de tokens cubre textos raros (simbolos, palabras enormes) |
| NU-02 idioma en el taller | heuristica de palabras vacias exclusivas (es/en/pt/fr/it/de) sobre inicio/centro/final, minimo 20 aciertos y 2x sobre el segundo; si no, `null` | `langdetect` no es determinista y esta sin mantener; `lingua` pesa cientos de MB; misma tecnica que el traductor; sin dependencia nueva |
| NU-02 en biblioteca | idioma del libro desconocido o igual al destino → `/detect` del capitulo (2000 caracteres, confianza ≥ 60) y 120 solo si es el destino; si no, `origen=auto` | arregla tambien los libros ya guardados con el "es" inventado, sin migrar datos; un fallo de `/detect` no impide traducir |
| BI-15 «Ya lo tengo» | `deseoId` en `/subir`: el ejemplar que llega (nuevo, ya tenido o retirado) hereda nota/etiquetas/estantes/ISBN y el deseo se borra en una transaccion; `save` no saca un DESEO de su tipo | un mismo camino para los tres casos de la ingesta; nunca un libro sin archivo |
| BI-24 orden por autor | funcion SQL `bah_clave_autor` (V4 biblioteca, IMMUTABLE) en el ORDER BY | sin columna ni relleno ni desincronizacion; vale para obras viejas y nuevas |
| SE-16 a | `ErrorJsonValve` (ErrorReportValve del host) en auth y biblioteca | lo que Tomcat rechaza antes de Spring sale como ResultDTO JSON, sin HTML ni version |
| SE-16 c | `ArchivoController` valida el Range con `HttpRange` antes de servir | 416 sin cuerpo con `Content-Range: bytes */N` |
| RG-02 | `swallowAbortedUploads=true` + `max-swallow-size` = tope por peticion | Tomcat descarta el resto del cuerpo en streaming y responde el 413 sin cortar la conexion |
| UX-14 | tildes en textos de auth; V6 auth actualiza nombres visibles solo si conservan el texto de la semilla | V2 no se puede editar (checksum); codigos y rutas intactos |
| Latido (DA-01) | documentado 10 min en biblioteca y 5 min en el taller (la tabla de la ola v1.2 decia 30) | coincide con `MINUTOS_SIN_LATIDO` y `TALLER_MINUTOS_ATASCADO` |

- Compilacion 2026-11-11 (en casa): `mvn -B clean verify` auth-service OK, 361 pruebas, JaCoCo lineas 0.966 / ramas
  0.871; biblioteca-service OK, 183 pruebas, lineas 0.967 / ramas 0.885 (spec regenerada con `-Dactualizar.spec=true`).
  Taller: ruff + format + mypy + pytest OK, 164 pruebas, 90,9 % (imagen `bah/taller:pruebas` reconstruida).
  Traductor: puerta OK con la de humo del modelo real, 137 pruebas, 99,4 %.
- Coleccion Postman: 66 peticiones (script `postman_v132.py` ejecutado en `bah/taller:qa`).
- Pendiente para la web (contratos v1.3.2): «Ya lo tengo» ya no debe borrar el deseo tras subir con `deseoId`; mostrar
  el 120 `deseoSoloConArchivo` si se intenta cambiar el tipo de un deseo.
- Pendiente de despliegue: reconstruir taller, traductor, auth y biblioteca; RG-02 punta a punta por el gateway de QA.

### 2026-11-11 - Integracion de la ronda de QA (version 0.2.0 candidata)
- Cinco QA especializados (UX/diseño, lector y voz, biblioteca, seguridad, conversion y datos) + dos QA de regresion; informes en `documentación/pruebas/`.
- Arreglos de taller, backend (contrato v1.2 → v1.3.2), web (rediseño de lujo, lector tipo papel, modo «Hojas», Mis notas como cuaderno, colecciones, tema de dia), login por correo o alias, traduccion inglés↔español con servicio propio `traductor/` (Opus-MT + CTranslate2).
- Puertas en casa: backend `mvn clean verify` verde (auth 361, biblioteca 183, gateway 10), web 412 pruebas, taller 164, traductor 137.
- Humo de punta a punta en la instancia QA: alias, voz, traduccion de frase y capitulo, progreso a 5x, null explicito, subida 250 MB OK y 301 MB → 413.

| Incidente en la integracion | Causa | Arreglo |
|---|---|---|
| CORS roto (preflight 403) | bloque `loadbalancer` mal sangrado dejo `globalcors` fuera de `spring.cloud.gateway` | YAML corregido + `LaConfiguracionDelGatewayEsLaEsperadaTest` |
| Subidas grandes → OOM en el gateway | el filtro Retry de Spring Cloud Gateway guarda en memoria el cuerpo de TODA peticion | Retry eliminado; Tomcat de biblioteca descarta el cuerpo sobrante y responde 413 |
| ~90 s de 500 tras redesplegar | Eureka y el balanceador guardaban la IP vieja | latido 5 s, baja a 15 s, desalojo 5 s, cache del balanceador 5 s; queda el arranque (~15 s) |
| Claves en un repo publico | informes y pruebas citaban la clave real | tachadas en documentos; pruebas con «clave-de-prueba» |

Pendientes menores: orden por autor con apellidos compuestos (usar `file-as` del EPUB), DA-22/23/26, desplazamiento tactil del modo Hojas sin verificar en un telefono real, prueba de pantalla bloqueada en iPhone y Android.

## 2026-11-11 — Versión 0.2.0 en producción
- Respaldo previo solo de las bases (0,07 MB). Desde hoy `respaldo.ps1` ya no copia libros (decisión de Anderson: gastaría el disco).
- `.env` de producción: TAG=0.2.0, EXP_TIME=86400000 (24 h con renovación), REGISTRO_PUBLICO=false, LOGIN_PROXIES_CONFIABLES=2.
- Imágenes construidas en casa (commit 911b1fe): rediseño, modo Hojas, anotaciones, traductor Opus-MT, login por alias, lomos legibles en el móvil y baldas por género/autor con filtros.
- Verificado en 7050/7051: 8 contenedores sanos; CORS 200 (7050) / 403 (ajeno); entran anderson, samy y admin; 18 libros de Anderson; facetas; traducción; captura iPhone con títulos completos en los lomos.
- Pendiente: confirmar los lomos en Safari de un iPhone real.

## 2026-11-12 — Géneros desde las materias del archivo (contratos v1.4, sin desplegar en producción)
- taller: `metadatos.materias` (EPUB `dc:subject`, PDF/DOCX `keywords`), OPF Windows-1252 que dice UTF-8 recodificado,
  mojibake reparado; trabajo nuevo `RELEER_METADATOS` (hilo «metadatos») que solo relee materias.
- biblioteca-service: tabla única `util/ClasificadorDeMaterias` (sinónimos → lista canónica; forma y público a
  etiquetas); rellena géneros solo si la obra no tiene; `POST /v1/admin/libros/rellenar-generos` (ADMIN, idempotente);
  403 con ResultDTO en `/v1/admin/**`.
- Verde: `mvn verify` (235 pruebas, JaCoCo ok), taller ruff+mypy+pytest (193, incl. PostgreSQL real, 91 %).
- QA (imágenes `:qa` reconstruidas): 4 EPUB fabricados → Fantasía/Suspense/Romance (OPF Latin-1)/Fantasía con sus
  etiquetas; relleno: 259 archivos releídos, 2 «viejos» simulados rellenados, el vaciado por el usuario no se rellena,
  2.ª llamada 0, samy 403.
- Producción: tras desplegar, lanzar el relleno (`despliegue.md` § Relleno de géneros).

## 2026-11-12 — La voz empieza en segundos + «Ver texto» al escuchar (contratos v1.5, sin desplegar en producción)
- Causa del «tarda muchísimo / no empieza»: el taller sintetizaba el capítulo ENTERO (≈ 200 frases, 60–80 s con 4 a la
  vez) y luego lo ensamblaba (≈ 25 s) antes de marcar LISTO; nada sonaba hasta entonces. Además, con solo 2 hilos, el
  capítulo pedido podía quedar detrás de precargas u otros libros, y su prioridad no subía si ya estaba encolado como
  precarga.
- taller: síntesis por partes (`cap-NNN.parte-KKK.m4a` + `cap-NNN.partes.json`, 3/12/60 frases), ensamblado mientras
  se sintetiza, hilo `voz-urgente` (prioridad ≤ 10), concurrencia 8 para el pedido, las 3 primeras frases sin cola y
  con duplicado a los 2 s, las precargas ceden el paso hasta la primera parte, sondeo de voz cada 0,5 s, limpieza de
  partes viejas.
- biblioteca-service: `urlPartes` en `/audio/estado`, partes servidas por GET, `GET /v1/archivos/{id}/frases/cap-NNN.json`,
  prioridad del capítulo pedido (sube a 10; lo pedido antes del mismo libro baja a 20), precarga cuando el pedido ya suena.
- web: el motor suena por partes en el mismo `<audio>` (cambio de `src` al acabar cada parte; pasa al archivo entero
  cuando está LISTO), sondeo de 0,7 s al principio; «Ver texto» (hoja/panel con la frase resaltada que sigue al audio,
  «Volver a la frase actual», tocar frase = saltar); capítulos plegados en una pastilla «Capítulo N de M ▾» con hoja.
- Medido en QA (capítulos de 201 frases, ≈ 24 min de voz): ANTES 83–95 s hasta la primera palabra. DESPUÉS 2,5–3,7 s
  (6 voces seguidas, con precargas de por medio), 3,1 s en el navegador; en momentos en que el servicio de Microsoft
  responde lento, 5–6 s. Corte entre partes: 150–180 ms. Capítulo entero: 45–60 s (antes 83–95).
- Verde: biblioteca `mvn verify` (270, JaCoCo ok), taller (mis pruebas + PostgreSQL real; fallan solo `test_hojas`/
  `test_documentos` del trabajo de formatos en curso, por dependencias que aún no están en la imagen de pruebas),
  web lint + tipos + jest (559; `BibliotecaDeLujo` se pasó de tiempo una vez con todo en paralelo, sola pasa).
- Pendiente: confirmar en un iPhone real con la pantalla bloqueada el paso de una parte a otra (mismo mecanismo que
  el cambio de capítulo, que ya funciona) y en Android Chrome.

## 2026-11-12 — Documentos: más formatos, visor de hojas de cálculo y carpetas (contratos v1.6, sin desplegar en producción)

| Decisión | Elección | Motivo |
|---|---|---|
| Markdown, HTML, RTF, ODT, PPTX, JSON/YAML/LOG | Al EPUB normalizado del taller (mismo lector) | Voz, notas, subrayado, traducción y progreso gratis; Markdown con pandoc `gfm` y la lista blanca de siempre |
| Código en Markdown | `pre.bah-codigo` tal cual, sin segmentar ni leer en voz | Colapsar espacios rompía la sangría; leer código en voz no sirve |
| Hojas de cálculo | Taller → `hoja.json` + visor propio (DOM virtualizado) | Rendimiento y seguridad: nada de parsear binarios en el iPhone ni SheetJS (versiones con fallos en npm); valores calculados guardados, sin macros |
| Formato de celdas | Texto ya formateado en el taller (es-CO) | El visor solo pinta; fechas, monedas y % iguales en todos los clientes |
| Detección | ZIP por partes, OLE por flujos, RTF por firma | Un .xlsx que es un Word se rechaza; lo de antes ilegible sigue entrando como siempre |
| Borrar carpeta con contenido | Elegir: subirlo a la carpeta de arriba o retirarlo | «A la raíz» para las de primer nivel; para subcarpetas, subir un nivel no desperdiga lo ordenado |
| Navegación del archivador | `/documentos?carpeta=…` con `push` | Atrás del navegador sube un nivel; recargar deja donde estabas |
| iPhone y `accept` | Sin `accept` en iOS, filtro después | Safari deja en gris .md/.yaml/.log de iCloud si no los reconoce |

- biblioteca-service: `Formato` + 12, `DetectorDeFormato` (ZIP/OLE por dentro), `GET /v1/archivos/{id}/hoja.json`,
  originales de texto como `text/plain`; carpetas (Flyway V5 `bah_lib_carpeta` + `ejemplar.carpeta_id`),
  `/v1/carpetas/{all,contenido,save,mover,mover-documentos,delete/{id}}`, `/libros/subir` con `carpetaId`,
  `BIBLIOTECA_MAX_CARPETAS` (500); mensajes nuevos en `Message.Msj`; spec y Postman al día.
- taller: `formatos.py`, `desde_html.py`, `desde_codigo.py`, `desde_pptx.py`, `hojas/*` (xlsx con openpyxl, xls con
  xlrd, ods con lxml, csv; formateador de códigos de Excel); deps openpyxl 3.1.5, xlrd 2.0.1, defusedxml 0.7.1.
- web: archivador con carpetas kraft, migas de latón, iconos por tipo, «⋯» con el resto, selección para mover varios,
  buscar dentro, subir aquí; ruta `Hoja` (`/hoja/:id`) con visor de hojas (pestañas, fila/columna fijas, combinadas,
  búsqueda en todas las hojas, zoom, ancho de columna arrastrando); FichaLibro «Abrir hoja».
- Verde: backend `mvn verify` (JaCoCo ok), taller ruff + mypy + pytest (310, 91,5 %), web lint + tipos + jest (575;
  `BibliotecaDeLujo` se pasa de tiempo con la suite entera en paralelo, sola pasa 23/23).
- QA de punta a punta (imágenes `:qa`): .md con tareas/tablas/cita/código (+ script, iframe y `javascript:` que no
  pasan), .xlsx con 3 hojas visibles + 1 oculta, fechas, COP, EUR, %, negativos entre paréntesis, combinadas e
  inmovilización, .csv Latin-1 con `;`, .ods, .pptx con notas y diapositiva oculta, .json; carpetas y subcarpetas,
  subir a carpeta, mover dos a la vez, buscar dentro, borrar vacía, con «subir» y con «borrar». Capturas en casa:
  `C:\srv\biblioteca-ah-qa\qa\dev-docs\capturas\`.
- Pendiente: XLS real (no se puede generar en el contenedor; probado con dobles), probar en iPhone real la selección
  de .md/.xlsx desde iCloud, y desplegar a producción (aplica V5).

## 2026-11-12 — Versión 0.3.0 en producción

- Commit `f8d9330`. Respaldo previo solo de bases (`D:\respaldos\biblioteca\2026-11-12_0325`, 0,08 MB). `.env` anterior en
  `C:\srv\biblioteca-ah\.env.antes-0.3.0`. Imágenes construidas en la sesión de Windows y `up -d --no-build`.
- Flyway aplicó la V5 (carpetas de documentos). Los 8 contenedores sanos.
- Relleno de géneros: 19 archivos encolados y releídos; facetas tras el relleno: Fantasía 14, Romance 3, Suspense 2,
  Ciencia ficción 1; etiquetas Novela 17, Juvenil 10.
- Verificado: login de anderson, samy y admin; facetas; `/v1/carpetas/all`; web 200 local y por Tailscale (7050); CORS 7051.
- Pendiente en iPhone real: voz por partes con pantalla bloqueada, zonas seguras del lector, elegir .md/.xlsx desde iCloud.

## 2026-11-12 — Arreglos tras probar la 0.3.0 en el iPhone

- **Inicio tapado por la hora/muesca** (app instalada en el iPhone): todas las salas bajan `env(safe-area-inset-top)`
  desde el `contentStyle` de la pila; el lector conserva su propio manejo (barra a sangre).
- **«Ver texto» tapaba los controles de sonido**: el panel lleva abajo una barra compacta (frase anterior, −15 s,
  reproducir/pausar, +15 s, frase siguiente) con la zona segura inferior.
- **Pausas raras en la voz**: cada frase trae de edge-tts ~0,1 s de silencio delante y ~0,9 s detrás; sumado a la pausa
  del taller quedaban 1,2 s entre frases y 1,7 s entre párrafos (medido en producción). `recortar_silencio` quita ese
  silencio al ensamblar (por energía, sin cortar palabras) y deja solo la pausa del taller (0,25 / 0,50 / 0,80 s).
  Con voz real: hueco entre frases 1,22 s → 0,27 s; el mismo fragmento 33,5 s → 26,0 s.

## 2026-11-12 — Versión 0.3.1 en producción

- Commit `36f6b73`. Respaldo de bases `D:\respaldos\biblioteca\2026-11-12_0859`; `.env` anterior en `.env.antes-0.3.1`.
- Los 18 capítulos de voz ya generados se marcaron PENDIENTE (prioridad 200) y se reensamblaron desde la caché de frases
  en ~3 min. Capítulo 5 de prueba: 2015 s → 1650 s; hueco entre frases p50 0,28 s, p90 0,53 s (antes ~1,2 s).

## 2026-11-12 — Capítulo sin frases y tarjeta del PC

- **«El capítulo 3 no tiene texto para leer»** (Percy Jackson, «Sección 4»): un capítulo con la lista de frases vacía
  (portadilla o imagen) era un ERROR definitivo y paraba la escucha. Ahora da 1 s de silencio, como los que solo
  tienen separadores (DA-11), y el reproductor sigue al siguiente. Prueba de regresión nueva.
- **Tarjeta blanca «Sigue donde lo dejaste»** junto al atril en el PC: quitada a pedido de Anderson; en el PC, como en
  el móvil, se toca el libro y se sigue desde ahí.

## 2026-11-12 — Escucha de corrido, capítulos de verdad, «Ver texto» centrado y voz plegada
- Caso de Anderson («La diosa de tres cabezas»): al acabar los créditos (índice 2) pasó a «Sección 4» (índice 3, 0 frases: página de imagen) → ERROR del taller 0.3.1 → la escucha se paraba y «Reintentar» volvía a fallar (mismo taller). El taller de 6d7807c ya da 1 s de silencio.
- `motorAudio.ts`: escuchando de corrido se pasa de largo una página sin palabras (minutos 0) y un capítulo en ERROR (máx. 3 seguidos); «Capítulo siguiente/anterior» también saltan las páginas vacías. Elegido a mano, el ERROR sí se dice.
- `logica/capitulos.ts`: si un capítulo dice ser el primero («1 • …», «Capítulo 1», «Capítulo uno»), lo de antes es preliminar; sin ese ancla, las «Sección N» sin título del principio tampoco cuentan; una página vacía nunca se numera. Ese libro pasa de «Capítulo 4 de 46» a «Inicio · N capítulos».
- `PanelTexto.tsx`: en tablet y PC (≥ 820 px) ventana centrada (hasta 820×980, 90 %), márgenes de libro y letra 20/34.
- `ReproductorScreen.tsx`: «La voz» plegada en acordeón (se ve la elegida; «Cambiar» abre la lista).
- Pruebas: jest 580/581 (la de siempre, BibliotecaDeLujo, pasa sola 23/23); capturas QA en iPhone 390, Android 412, iPad 820 vertical y 1180 horizontal, PC 1440 (C:\srv\biblioteca-ah-qa\qa\dev-iphone3\capturas).

## 2026-11-12 — Desplegada la 0.3.2
- Respaldo de bases 2026-11-12_2106, `.env.antes-0.3.2`, build en sesión y `up -d --no-build`: los 8 contenedores en 0.3.2 y healthy; web 200.

## 2026-11-12 — Escucha continua con el iPhone bloqueado: precarga y «cinta»
- Investigación: WebKit 173332/261554 (iOS suspende la página cuando un <audio> llega al fin; un audio arrancado en segundo plano puede sonar mudo), Audiobookshelf #2655 (abierto, mismo fallo con un archivo por pista), Legato PR #427 (resuelto con un solo ManagedMediaSource continuo; 12 pistas seguidas bloqueado en iOS 18.7). Spotify/YouTube Music: código cerrado, no verificado.
- Paso 1 (todos los navegadores) `motorAudio.ts`: a 45 s (× velocidad) del final se pide el capítulo siguiente; al acabar se cambia de src y se da ▶ dentro del mismo 'ended', sin esperar al servidor. `navigator.audioSession.type = 'playback'` (Safari 16.4+).
- Paso 2 (iPhone/iPad) `utils/cinta.ts`: los .m4a se trocean en el navegador a MP4 fragmentado con mp4box 2.4.1 (sin segunda copia en disco) y se encadenan en un ManagedMediaSource: el <audio> nunca cambia de src ni termina; pasar de capítulo es contabilidad. ~90 s por delante, se suelta lo oído (> 40 s atrás), la lista de edición del AAC recorta el cebado, la duración del MediaSource cubre la cinta. Si la cinta falla, se apaga en la sesión y sigue el <audio> normal. Partes (capítulo generándose) siguen por el <audio> normal. `localStorage['bah.cinta']` = '1' la fuerza (Chrome, MediaSource) y '0' la apaga.
- QA (Chrome con la cinta forzada, «la travesia del faro», Elvira): cruce cap 1→2 a 1x y 2→3 a 3x (archivo 2x) sin 'ended', mismo blob, búfer continuo sin huecos; −15 s exacto; «Ver texto» resalta la frase del capítulo nuevo; pausa/▶; cero errores de consola. Jest 585/586 (la de siempre).
- Falta: probar en el iPhone real (pantalla de inicio y Safari), 30 min bloqueado cruzando ≥ 5 capítulos.

## 2026-11-12 — Desplegada la 0.3.3 (precarga y cinta continua)
- Respaldo de bases 2026-11-12_2216, `.env.antes-0.3.3`, build en sesión, `up -d --no-build`: 8 contenedores 0.3.3 healthy, web 200, el bundle lleva la cinta y el gateway da CORS a :7050 para el audio.
- Pendiente: prueba de Anderson en el iPhone (bloqueado ~30 min cruzando capítulos; PWA y Safari).

## 2026-11-13 — Auditoría completa de la 0.3.3 (7 agentes, solo QA)
- 7 auditores aislados (voz, reproductor/cinta, backend/seguridad, conversión/capítulos, UX, ops, producto) contra QA
  (backend 0.3.3 + web 0.3.3 exportada); producción, Oh Churus y libros reales sin tocar. 0 bloqueantes y 16 altas:
  CI rojo en los 12 últimos runs de main (OP-01), vuelta atrás con migraciones que rompía la base (OP-02), respaldo
  sin copia fuera del disco USB y sin avisos (OP-03/04), Spring Boot 3.2 sin soporte (OP-05); frases truncadas
  cacheadas y capítulos en ERROR por un carácter griego o «ª» (V-01/02), «1.250» y «$30» mal leídos (V-03); cinta que
  arranca en el capítulo siguiente y temporizador que deja la UI atrás (RP-16/01); back matter numerado y leído,
  «Capítulo primero» sin ancla, XHTML con varios capítulos como uno (CF-01/02/03); reproductor móvil con ▶ fuera de
  pantalla (UX5-01); sin sesiones de lectura (P-01); hogar compartido inexistente (P-02).
- Bien verificado: seguridad (IDOR, JWT, CORS, revocación), restauración real de respaldo, 2x exacta, tiempos.json y
  resaltado al 100 %, cruce de cinta sin huecos, sin scroll horizontal, reduced-motion.
- Advertencia cruzada: nada de AnalyserNode sobre el <audio> (iOS lo silencia en segundo plano); la onda usa una
  envolvente precalculada en el taller.
- Plan de la 0.4.0: 109 casos (A–H, Z) en `documentación/pruebas/casos-0.4.0.md` y contratos C1–C8 (v1.7).

## 2026-11-14 — 0.4.0: olas de implementación (rama `integracion/0.4.0`)
- **taller**: capa de lectura al sintetizar (`voz/lectura.py`, vale también para libros ya convertidos): números,
  monedas, horas, ordinales, romanos, abreviaturas, URL breves, emojis fuera, alfabetos no latinos y frases en otro
  idioma con voz multilingüe; frases que edge no lee → silencio (capítulo LISTO); mp3 truncados fuera de la caché.
  Pausas 0,4/0,35/0,7/1,0 s, −18 LUFS / −1,5 dBTP, 1x y 2x en una pasada, `tiempos.json` con `versionAudio: 2` y
  `envolvente`. `estructura.json` v2 (tipo, región, número, enVoz) y trabajo `RECLASIFICAR_ESTRUCTURA` sin cambiar
  índices. La caché no se invalida: solo se piden de nuevo las frases cuyo texto cambia.
- **backend**: freno de login por origen (250 ms → 4 s) en vez de global (BK-01); preferencias de voz por capítulo,
  sesiones de lectura con upsert por `sesionId` y día en America/Bogota, preparar el libro (prioridad 40), estado de la
  casa, reclasificar (ADMIN); Flyway V6 solo aditiva; timeout del gateway 2 min (30 min en subidas).
- **web-voz**: fallos de la cinta clasificados (solo 2 de plataforma la apagan), épocas contra cargas tardías, descarga
  troceada que suena con el primer trozo, ▶ al final de capítulo/libro nunca mudo, latido con keepalive, barra fija
  con zona segura y reproductor apaisado.
- **web-ui**: ficha con índice agrupado, 🎧 por capítulo, «Solo la historia», «Preparar el libro entero», lámpara de
  la casa, «Tus lecturas» (racha y minutos); contraste de día, foco, hojas como diálogo, 320 px y horizontal;
  experiencia viva (palabra que se desliza, portada que vuela, esqueletos, confeti, modo cine, Atkinson/OpenDyslexic),
  todo con reducir movimiento.
- **ops**: CI en verde por primera vez (extra `[dev]` inexistente); respaldo con espejo en `C:\respaldos-espejo`
  (sha256 en los dos sitios, `-FALLIDO`), vigía cada 10 min con notificación de Windows, vuelta atrás expand/contract
  + restauración en base nueva (probadas), compose con `cpus`, `no-new-privileges`, `cap_drop: ALL` y Eureka sin puerto.
  Protección de `main` preparada (se aplica tras integrar).
- **dependencias**: Spring Boot 3.5.16 + Spring Cloud 2025.0.3 (Flyway 11 con `flyway-database-postgresql`), Node
  22.23.5 por digest en CI, imagen y `.nvmrc`, npm audit de ejecución 1 crítica + 19 altas → 0 + 2 altas justificadas
  (zod 3), pip 26.2.2. Expo SDK 57/58 y zod 4, aparte.

## 2026-11-14 — 0.4.0: validación en tres rondas y arreglos
- Validadores independientes por área (api, voz, web) contra QA reconstruido con cada integración.
  - **Ronda 1** (`53b5543`): api 25/28 ✅; voz 32/40 ✅ (3 ❌ B8, B10, C12); web 35/47 ✅ (2 ❌ D1, D10). 24 fallos
    nuevos (V-NUEVO-* por área, A-1, A-2), entre ellos dos altos: cuentos cortos fuera del audiolibro (VOZ-1) y el
    reproductor haciendo ~100 peticiones por segundo, también en 0.3.3 (WEB-1).
  - Arreglos 1: `fix/taller` (clasificador 2, idiomas, pico verdadero, silencios de diálogo), `fix/backend` (cabeceras
    y ResultDTO en 404/400/405, tope de latidos, C12, A-1, resubida que reclasifica), `fix/web` (tormenta de peticiones,
    atasco de la cinta, dos pestañas, modo cine, accesibilidad), `fix/ops` (respaldo con D: desconectado, vigía sin
    errores de PowerShell, Pester 9/9) y `fix/sesion` (401 sueltos: vigencia cacheada por huella del token, `iat`
    tolerante, WARN por cada 401 sin el token).
  - **Ronda 2** (`6eaf3d6`): api 33/33 ✅; voz 37/40 ✅ (R2-1 regresión del ZWSP, Media; R2-2 sonoridad, Baja);
    web 41/48 ✅ (E8 título cortado; V-NUEVO-WEB-10 reintento de red sin espera creciente).
  - Arreglos 2 (`fix/taller-r3`): ZWSP decidido por tramo, teléfonos por grupos, sonoridad del m4a final (la causa era
    el AAC en coma flotante), E8/Z5, espera creciente de la cinta y **diccionario de pronunciación por libro** (B17:
    Flyway V7, GET/PUT `/v1/ejemplares/{id}/pronunciacion`, regeneración que no quita el audio viejo, «Cómo se
    pronuncia» en la ficha; contratos v1.8).
  - **Ronda 3** (`6786c2b`): voz 40/40 ✅; web 54 ✅ + 3 ⚠️ solo unitarias (D6, D7, D9) + 1 📱 (D16); 0 ❌. Nuevo R3-1
    (Baja: el diccionario aceptaba marcas que la voz leía en voz alta), arreglado en `cebbc10` (rechaza `< > { } \`,
    `mvn verify` biblioteca 337/337).
- Puertas finales: jest 750/750, taller 533 (92,43 %), traductor 137 (99,38 %), backend verify con JaCoCo; CI 5/5.
- Estado definitivo de los 109 casos y los 28 IDs nuevos: `documentación/pruebas/casos-0.4.0.md` (104 ✅, 3 ⚠️,
  1 📱, H2 pendiente hasta integrar). `despliegue.md` con el orden de la 0.4.0 (V6 + V7, reclasificar, proteger
  `main`) y la construcción por SSH (`ops/construir-ssh.ps1`) cuando la tarea de sesión no corre.
- Pendiente: D16 en el iPhone físico, AirPlay (RP-13), escucha continua en Ajustes (RP-15), Expo SDK 57/58, zod 4,
  entonación de exclamaciones, hogar compartido e IA (decisión de Anderson).

## 2026-11-25 — Desplegada la 0.4.0
- Producción estaba aún en 0.3.3 (la 0.4.0 llevaba 11 días validada sin desplegar) y Anderson seguía viendo cortes de
  voz y cambios de capítulo que no entraban. CI en verde de `ff5e36e`, `main` adelantada (fast-forward), respaldo
  `2026-11-25_1319` con espejo, build por la sesión (las 8 imágenes), `up -d --no-build`: V6 y V7 aplicadas, todo
  healthy. Reclasificación pedida como ADMIN (37 libros encolados). Vigía instalado (`OK: biblioteca-ah sano…`).
  `main` protegida (5 checks, `enforce_admins`).
- Los logs del servidor de los 10 días anteriores no tenían ni un error de audio: los cortes pasan en el iPhone y no
  quedaban en ningún sitio. De ahí el diario del reproductor de la 0.5.0.

## 2026-11-25 — 0.5.0: Leyendo manda, sin conexión, diario y reproductor blindado
Pedido de Anderson: se corta el sonido y no sigue; quitar libros de «en proceso»; al marcar un libro como que lo va a
leer, tener todas sus pistas (y borrarlas al terminarlo o quitarlo), sin esperar a que estén todas para empezar;
algún tipo de offline; apuntar libros ya leídos sin preparar audio; pausas raras, capítulos que no entran, reanudar
que no suena; y la carátula del centro de control del iPhone que abría Oh Churus. Decisión: al salir de «Leyendo» se
borra la copia del DISPOSITIVO; el audio del servidor se queda. Contratos C9–C13 en `documentación/contratos-0.5.0.md`.
- **backend** (V8): `POST /v1/diario` (tabla `bah_lib_diario`, 600/usuario/hora, 30 días, línea INFO por evento);
  POR_LEER → LEYENDO solo con avance real; `preparar-libro` con `desdeCapitulo` y orden garantizado en la cola
  (`creado = now() + n ms`: con `DEFAULT now()` todos empataban); `POST /v1/libros/registro` (libros solo registro,
  `sinArchivo`), con 120 «solo registro» en voz, preparar, pronunciación y traducir. Contratos v1.9.
- **voz**: diario en el cliente (cola local, lotes, keepalive); vigilante de atascos (8 s, 3 recuperaciones, luego
  «Reintentar»), pausa del sistema frente a la del usuario (se reanuda sola solo la del sistema), cambio de capítulo
  robusto por todas las vías, `setPositionState`, artwork del propio origen. **Sin conexión**: `public/sw.js`
  (cachés `bah-app-*`, `bah-api` por usuario, `bah-libro-<id>` sin token en la clave, 206 para Range, estado LISTO
  sin red), `utils/sinConexion.ts` (prepara desde donde vas y baja de uno en uno m4a, -2x, tiempos, frases, portada y
  EPUB; borra lo que sale de «Leyendo»), cola sin red de progreso y latidos, la sesión no se cierra por falta de red.
- **web-ui**: «⋯ Quitar de En proceso» en el atril y el catálogo (Por leer / Abandonado / Leído, con Deshacer), al pasar
  a Leyendo se prepara y se guarda sin conexión, marca «Sin conexión ✓ / Guardando n/N», Ajustes › Sin conexión, y
  «Apuntar un libro que ya leí».
- **ops**: nombre propio en la tailnet (`biblioteca.<tailnet>`, contenedor `nombre-propio`, perfil del compose) para
  separar la Biblioteca de las otras apps del PC; la web elige la API según el nombre por el que se abrió y la CSP
  permite las dos. Manifest con `id`.
- Integración: jest 876/876 (+ la regresión del fallo A), `mvn clean verify` en verde, lint y prettier. Una prueba
  nueva del backend era intermitente (progreso sin hora: dependía del reloj del servidor) y se arregló dándole hora.
- **Validación independiente en QA** (Chrome por CDP, iPhone 390 y PC 1440): API C9/C10/C11 y regresión 0.4.0 ✅;
  quitar de Leyendo, apuntar, SW y Ajustes ✅; **sin conexión de punta a punta ✅** (modo avión: abrir, escuchar,
  cambiar capítulo, 2x; al volver la red llegan progreso y diario sin cerrar sesión; al quitar el libro se borra la
  copia). ❌ **Fallo A (Alta)**: tras un error de carga del audio, «Reintentar» no volvía a sonar hasta recargar
  (un `<audio>` en error no vuelve a pedir su fuente si solo se cambia `currentTime`) — arreglado forzando `load()`.
  Fallo B (Baja): el diario anotaba «4/3» en el atasco sin remedio — arreglado. Pendiente menor: dos progresos a la
  vez del mismo libro nuevo dan un conflicto de clave que se resuelve solo.
- Solo en iPhone real: cuota y `persist()` de iOS, la cinta MSE sin conexión, pausas reales (llamada, Siri) y la
  carátula del centro de control con el nombre propio.

## 2026-12-05 — Auditoría: backend, taller y ops (rama `auditoria/2026-12-05`, sin desplegar)
- **taller** (`78a7dad`): espera creciente entre reintentos (60 s × intentos desde el fallo; un corte de internet ya
  no agota los 3 intentos en un minuto); HECHO/FALLO solo si el trabajo sigue EN_CURSO; tope de 60 s por intento de
  edge-tts; barrido de temporales abandonados al arrancar (solo nombres de temporal exactos: nunca originales, audio
  terminado ni portadas); 1x, 2x y tiempos de un capítulo se publican seguidos; una reconversión a medio publicar no
  cuenta como libro retirado; sin /docs; /salud da 503 si murió un trabajador. ruff + mypy + pytest 533 → 540
  (92,43 %), PostgreSQL real 8 → 10.
- **biblioteca** (`fd0d43b`): progreso y cola de voz con candado de transacción (sin conflicto de clave ni capítulos
  encolados dos veces); audio con Last-Modified/ETag (304); catálogo de voces: el fallo se recuerda 60 s y el
  timeout baja a 5 s; el token del usuario ya no viaja al taller; `estructura.json` en memoria por fecha y tamaño;
  **Flyway V9** (índice `(archivo_id, tipo)` de la cola, solo aditiva). `mvn clean verify` biblioteca 367 → 373.
- **ops** (`b91c881`): respaldo con sha256 comprobado contra el del contenedor, aviso de base encogida contra el
  mayor de los últimos 7 y sin rotar mientras haya aviso; logs con tope (3 × 10 MB); `init: true` en el taller; el
  vigía mira también el nombre propio. Pester 9 → 11. **Al desplegar hay que copiar `ops/respaldo.ps1` y
  `ops/vigia.ps1` a `C:\srv\biblioteca-ah\`** (allí corren copias).
- Propuesto, sin hacer (decisión de Anderson): purgar trabajos HECHO antiguos y la caché de voz, retirar endpoints
  sin uso de auth, el buzón y `bah_lib_cambio`, subir Postgres, despliegue desde un clon fijo, tope a la renovación
  del token.

## 2026-12-05 — Auditoría: arreglos de la web (rama `auditoria/2026-12-05`, sin desplegar)
Hallazgos de la auditoría del frontend que no piden decisión de Anderson. Cada uno con su prueba.
- **Sin conexión**: al instalar, el service worker guarda foliate-js y las fuentes del lector (leer sin red ya no
  depende de haber abierto el lector con red en esa versión); se calientan también las notas del libro y el lector
  abre aunque no lleguen notas ni progreso (H01). Lo que el SW sirve de su copia lleva la marca `deCopia` y
  `X-BAH-Copia`: una lista de «Leyendo» de copia ya no borra copias de libros; y la sincronización de copias corre
  una vez al entrar aunque la app no se abra por la estantería (H05). El SW nunca guarda el index.html bajo una URL
  de JS o fuente, y `serve.json` sirve index.html, sw.js, sw-logica.js, registro-sw.js y el manifiesto con
  `no-cache` y `/assets/**` inmutable (H16, comprobado con serve 14.2.4). Portadas del catálogo en `bah-portadas`,
  sin el token y por usuario, con puesta al día por detrás (H07).
- **Catálogo**: al volver de una ficha no se pierden las páginas ya cargadas (H06) y un fallo con libros en pantalla
  se dice al pie con «Reintentar» (H21). **Notas**: un libro que falla no tumba el cuaderno y se pone al día al
  volver del lector (H12).
- **Voz y progreso**: «anterior» en el primer capítulo con voz vuelve al principio (H09); el último progreso al
  cerrar u ocultar la página va por `fetch keepalive` (y por la cola sin red si falla con la página viva), también
  en el lector con `visibilitychange` (H20); si el servidor ya tenía un punto más reciente, el sello dice «No se
  guardó…» en vez de «Guardado en casa» (H19); la red lenta que sí baja datos no cuenta como atasco (H08, solo con
  readyState < 3, NETWORK_LOADING y lo bajado creciendo); el lector y los avisos ya no se re-pintan con cada
  `timeupdate` (`useVozSel`, H13).
- **Arranque**: con sesión guardada se entra ya y `users/get` se comprueba por detrás (H10).
- **Limpieza**: tope de 12 capítulos en el texto en memoria, sondeo de «preparando…» parado con la página oculta,
  «visible» una vez en el diario, versión de una sola fuente (`app.json`, 0.5.0; package.json igual) (H24);
  fuera `CapsuleToggle`, `ConfirmarDescarte`, `tieneDibujo`, `urlOriginal`, `reiniciarDemo`, `baseDemo`,
  `trocear`, `sonidosActivos` y las dependencias `@expo-google-fonts/eb-garamond` y `lora` (H25); las fuentes de la
  app se importan por peso (antes entraban ~30 .ttf en la imagen) (H03); icono maskable aparte (H27); el nombre
  real de la tailnet fuera de documentos y ejemplos (H14); CI con `expo export` + CSP y sintaxis del SW (H17).
- Sin hacer, y por qué: H02 (revalidar copias de audio regeneradas: toca la cola de descargas; queda propuesto),
  H11 (carga perezosa: los trozos nuevos no quedarían en la caché del SW y rompería el modo sin conexión), no
  bloquear el primer pintado por las fuentes (ninguna prueba cubre el arranque de App), recargas de la estantería
  por foco (un tope de tiempo rompería BI-03). Decisión de Anderson: H04, H15, H18, H22, H23, H26.

## 2026-12-05 — Desplegada la 0.5.1 (auditoría)
Commit `824e06e` (PR #1, CI con los 5 checks y SonarCloud en verde; `main` por avance rápido). Orden de «Versión
nueva»: 0a `success`, 0b TAG nuevo, respaldo `D:\respaldos\biblioteca\2026-12-05_0703` (espejo OK), `.env.antes-0.5.1`
y `TAG=0.5.1`, construcción de las 8 imágenes por la sesión (las 0.5.0 se conservan para volver atrás) y
`--profile nombre-propio up -d --no-build`: se recrearon todos los contenedores (logs con tope e `init` del taller).
- Flyway: `8` → `9 - indice de la cola por archivo`; biblioteca-service `Started` en 13 s.
- Humo: 9/9 contenedores healthy, gateway UP, taller `ok` con sus 6 trabajadores vivos, web 200, `sw.js` 200,
  `index.html` y `sw.js` con `Cache-Control: no-cache`, 0 líneas ERROR en biblioteca, auth, gateway y taller; web y
  API responden por los dos nombres de la tailnet (puerto 7050/7051 y nombre propio 443/8443).
- `respaldo.ps1` y `vigia.ps1` del repo copiados a la carpeta de producción (las copias anteriores con sufijo
  `.antes-0.5.1`); una corrida manual del respaldo nuevo dio `RESUMEN: ... espejo OK ... (sha256 verificado)` y el
  vigía `OK`.
- Sin hacer en el humo: lecturas con sesión (catálogo, ETag/304 de un libro): las claves semilla del `.env` ya no son
  las de las cuentas y no se probaron otras en producción. Pendiente comprobarlo desde el celular.
- Vuelta atrás (camino A): `.env.antes-0.5.1` y `up -d --no-build`; la V9 es solo un índice.

## 2026-12-07 — 0.5.2: reproductor del iPhone, pausas sin razón, botones tapados y «Leídos» (rama `reproductor-ios-y-leidos`, sin desplegar)
Pedidos de Anderson. Se miró antes el diario del reproductor de producción (solo lectura, nada se copió al repo).
- **▶ de la pantalla de bloqueo reanudaba otra app** (WhatsApp, YouTube). Causa: de la plataforma (WebKit 243258,
  foro de Apple 762582): con nada sonando y la página oculta, iOS suspende la PWA a los pocos segundos y suelta su
  sesión de audio; el ▶ va a la última app que sonó aunque siga la carátula del libro. El diario lo confirma: cada
  `pausa-usuario` con la página oculta va seguida de `visible` + `reanuda` (hubo que abrir la app), salvo pausas de
  2–3 s. El reproductor ya tenía un solo `<audio>`, Media Session completa, metadatos y `playbackState`.
  Arreglo: **guardia de la pausa** (`utils/guardiaPausa.ts`, solo iPhone/iPad): con el libro en pausa por el usuario
  y la página oculta, un segundo `<audio>` repite 1 s de silencio para que la página no se suspenda; se arma dentro
  de la orden de pausa (o al bloquear tras pausar en la app hace < 2 min), se suelta ANTES del ▶ del libro, al
  volver a la app, al cerrar el libro, si otra app suena, y a los 10 min. `localStorage['bah.guardia']='0'` la
  apaga. Va al diario (`guardia`). **Pendiente de probar en el iPhone real**: si funciona, el diario mostrará
  `reanuda` con la página oculta tras pausas largas.
- **Pausas sin razón aparente** (diario: atasco con `rs=4 paused=false` y la página oculta → 3 recargas de la cinta →
  error y pausa): con la página oculta y el `<audio>` con datos, el vigilante ya no recarga ni se rinde (da un ▶
  suave y espera a verse la página); con la sesión de audio `interrupted` (llamada, otra app) no cuenta atasco;
  una pausa del propio cambio de fuente, queriendo sonar, ya no deja la app en pausa (se vuelve a dar ▶) y un
  `pause` tardío con la voz sonando se ignora (antes la app decía «en pausa» sonando).
- **Fin del libro repetido con la cinta**: ▶ tras «Has terminado el libro» volvía al principio pero la cinta aún
  estaba al final y daba otra vez `fin-libro` (visto en el diario). El salto en la cinta se espera (3 s) antes de
  mirar el final.
- **Botones Leer/Escuchar tapados**: la barra fija de la ficha y el mini reproductor iban los dos a `bottom: 0`; la
  barra va ahora justo encima del mini (que cubre la zona segura del iPhone) y el scroll deja sitio a los dos.
- **Terminar un libro lo marca leído**: al acabar la voz el último capítulo con voz (también si lo para el
  temporizador ahí) o al llegar leyendo a la última página, por el mismo `/libros/save` con `estado: LEIDO` de «Ya lo
  terminé» (`utils/terminarLibro.ts`): solo libros, solo si no estaba leído, una vez; sin red, al volver la red.
- **«Leídos» por fecha**: la fecha ya existía (`fecha_fin`, la pone `cambiarEstado` al marcar LEIDO; en producción los
  47 leídos la tienen) → **sin migración**. Orden nuevo `TERMINADO` (`fecha_fin DESC NULLS LAST`); la pestaña
  «Leídos» del catálogo se abre en ese orden y cada fila dice «Leído el 10 nov 2026». Cada usuario ve lo suyo.
- Versión 0.5.2 (app.json, package.json). Contratos: orden `TERMINADO`, tipos de diario `guardia` y `pausa-cambio`.

## 2026-12-11 — 0.5.4: terminar un libro lo marca leído (de verdad), «Por leer», cambios en lote y la barra del catálogo (rama `leidos-por-leer-y-subida`, sin desplegar)
Pedidos de Anderson. Antes de tocar nada se miró producción **solo en lectura** (`docker logs` y SELECT; nada se
copió al repo ni se escribió en la base).
- **Causa de «terminé el libro y no se marcó leído»** (diario del reproductor, eventos `fin-libro`, y `last_update`
  de los ejemplares):
  1. Los fines de libro de antes del 2026-12-09 se hicieron con la 0.5.0/0.5.1 en el iPhone: esas versiones no
     marcaban nada. En cada caso el libro se marcó a mano 20 s – 3 min después.
  2. Con la 0.5.2 el servidor **sí** lo marcó (`fin-libro` con la página oculta y `LEIDO` 0,7 s después), pero la app
     no lo dijo: ni aviso, ni la biblioteca se puso al día, el libro siguió en «Leyendo» con su copia sin conexión.
     Al volver a la app, diez minutos más tarde, se vio «Leyendo» y se volvió a marcar a mano (un `/save` sin cambio).
  3. Latente: si el `/save` fallaba con la página oculta (iOS suspende la PWA a mitad de la petición) solo se
     reintentaba con el evento `online`, que no llega si la red nunca se cayó → se perdía. Y eran dos idas y vueltas
     (`detalle` + `save`) con la página oculta.
  4. El porcentaje de un libro terminado con la voz no siempre es 100 (se estima por los minutos del capítulo: hubo
     98,98 / 99,08 / 99,64 / 100), así que una red de seguridad no puede exigir 100.
  El servidor nunca devolvía un leído a «Leyendo» por progreso (solo `POR_LEER → LEYENDO`); se blinda con pruebas.
- **Arreglo** (`utils/terminarLibro.ts`): el fin del libro se apunta en el dispositivo **antes** de pedir nada
  (`bah.terminados-pendientes`, 30 días) y se tacha al confirmarse; se reintenta al abrir la app, con `online` y al
  volver a verse la página. Cuando queda marcado (al terminar o en la revisión), aviso «¡Libro terminado!», la
  biblioteca y la ficha se recargan y «Leyendo» se sincroniza (se suelta la copia sin conexión).
- **Red de seguridad** `POST /v1/libros/terminados`: al abrir la app y al volver a ella (cada 10 min como mucho) el
  servidor marca leídos los libros con progreso ≥ 98,5 % guardado después del último cambio de estado a mano
  (columna nueva `estado_cambiado_en`, V10). Idempotente; respeta «Abandonado» y las relecturas. En producción no hay
  hoy ningún libro sin terminar por encima del umbral: no cambia ningún dato existente.
- **«Por leer»**: era el estado por defecto de todo lo subido, así que no significaba nada. Nuevo `SIN_ESTADO` para
  lo recién llegado; «Por leer» pasa a ser una elección con su balda en la entrada (antes de «Recién llegados», solo
  si hay alguno) y su pestaña. «Leyendo» se guarda sin conexión; «Por leer» no descarga nada. Empezar a leer o
  escuchar un «Por leer» (o un sin estado) lo pasa a «Leyendo». En la ficha, tocar otra vez «Por leer» lo quita.
- **Lote**: al traer libros, «Para todo el lote»: estado (Ninguno / Por leer / Leyendo), colecciones y etiquetas,
  aplicados de una vez (`POST /v1/libros/lote`) solo a lo que llegó nuevo (lo que ya tenías no se pisa). En el
  catálogo, «Elegir»: casillas en las tarjetas, barra con la cuenta, «Todos» y «Cambiar estado».
- **Barra del catálogo**: pestañas en dos grupos con rótulo («Tu lectura»: Todo, Leyendo, Por leer, Leídos; «Más»:
  Favoritos, Deseos, Documentos), cada una con su cuenta (`facetas.pestanas`); debajo una sola fila de herramientas
  (Filtros, Orden, Elegir, vista). La hoja de orden va agrupada (Por fecha / Por el libro / Por tu lectura) y los
  filtros van de lo corto a lo largo con la cuenta de cada valor. En horizontal sigue la fila única.
- No se tocó el lector ni el reproductor (los trabaja la rama `magia-ui`).

| Decisión | Elección | Motivo |
|---|---|---|
| Los «Por leer» que ya existen | se quedan como están | no se puede saber cuáles se eligieron; se limpian con «Elegir» → «Sin estado» |
| Estado al subir | `SIN_ESTADO` | «Por leer» vuelve a significar algo |
| Umbral de terminado | 98,5 % | el % de la voz es estimado; el lector marca al 99,5 % de la página |
| Red de seguridad | no toca `ABANDONADO` ni lo cambiado a mano después de terminar | no deshacer decisiones de la persona |
| Versión | 0.5.4 | la 0.5.3 es el arreglo urgente del pausar en el iPhone |

- Versión 0.5.4 (app.json, package.json). Contratos v1.10. Postman: `/libros/lote` y `/libros/terminados`.
## 2026-12-11 — Magia de la UI (rama `magia-ui`, sin desplegar)
Pedido del dueño: «la UI es bonita pero le faltan animaciones y cosas… más chispa y detalle». Investigación de Apple
Books, Kindle, Libby, BookPlayer, Audible, StoryGraph, Literal y otras, inventario de lo que ya había y lo elegido en
`documentación/magia-ui.md`. Solo web; sin rutas nuevas, sin migraciones y sin dependencias. No se tocan la barra de
filtros, la subida ni los estados de lectura (rama paralela `leidos-por-leer-y-subida`).
- **Tus lecturas**: meta del año (anillo, ritmo, − / +, confeti una vez al cumplirla), «Tu año hasta hoy» (libros,
  tiempo, días, mejor racha, mes más lector, libro que más acompañó), cifras que cuentan y sello de la mejor racha.
  Más «Lo que has leído»: lo leído por meses con su fecha de fin (consulta de la pestaña «Leídos»). Todo solo
  dentro de «Tus lecturas», nunca en la entrada (pedido del dueño).
- **Reproductor**: resplandor con el color de la portada, celebración al terminar escuchando, el fundido del
  temporizador ya no se promete en el iPhone, esqueleto al cargar.
- **Voz**: retroceso al reanudar por tramos (1–5 min: principio de la frase; > 5 min: la anterior, como antes).
- **Toda la app**: transición de vista noche ↔ día, esqueletos en lector y notas, hápticos en un solo sitio.

| Decisión | Elección | Motivo |
|---|---|---|
| Dónde vive la meta anual | En el dispositivo (AsyncStorage) | Es un número de la persona; con dos usuarios no compensa tabla + migración + contrato |
| Libros del año | De «Leídos» (`orden: TERMINADO`) y `fechaFin` | Ya existe; un «Ya lo leí» a las 00:00 UTC cuenta en el día elegido |
| Fundido del temporizador en iOS | No se intenta con Web Audio; la pantalla deja de prometerlo | Web Audio calla la voz en segundo plano en iOS (C7); el volumen del `<audio>` es de solo lectura allí |
| Agitar para alargar | Descartado | DeviceMotion pide permiso en iOS y no llega con la pantalla bloqueada |
| Botón «+5 min» en el temporizador | Descartado (se quitó) | El dueño no lo quiere |
| Animaciones | CSS + Web Animations API + View Transitions | Sin librerías; todo apagado con «Reducir movimiento» |
| Dónde va el resumen | Solo en «Tus lecturas», no en la entrada | El dueño lo quiere como sala aparte a la que se entra a propósito |
## 2026-12-11 — QA y limpieza de la 0.5.4 (rama `limpieza-qa-054`, encima de `magia-ui-054`, sin desplegar)
Revisión de la 0.5.4 + magia de la UI antes de desplegar, solo con la demo y pruebas (nada de producción).
- **Código muerto** (con herramientas y comprobado con `git grep` en todo el repo): taller (`vulture`):
  `variante_2x`, `duracion_pcm`, `metadatos_vacios`, `Msj.CAPITULO_SIN_TEXTO`. Backend: 10 métodos de
  repositorio de auth sin llamadas, 8 claves de `Message.Msj` sin uso (y 2 textos), `spring-security-test` en
  biblioteca (`mvn dependency:analyze`). Web (`knip`): nada muerto de verdad; lo marcado son exportaciones usadas
  en su propio archivo, archivos `.web.tsx` y `public/`.
- **Arreglos**: «Elegir un libro» con el atril vacío llevaba a «Por leer» vacío (lo nuevo llega sin estado): va a
  «Todo» si no hay nada por leer · cerrar sesión olvida los terminados pendientes de marcar (C12, como la cola
  sin red) · la API simulada contaba «Todo» con deseos y documentos (la cuenta no cuadraba con la lista).
- **Navegador** (demo exportada, Chrome sin cabeza a 390×844, con y sin «Reducir movimiento»): entrada con su
  balda «Por leer», pestañas con cuenta, «Elegir» → «Cambiar estado» en lote, «Por leer» que se quita al tocarlo
  otra vez, «Tus lecturas» (meta, Tu año, Lo que has leído) y el resplandor de la portada en el reproductor.

| Decisión | Elección | Motivo |
|---|---|---|
| Exportaciones que solo usa su archivo (knip) | no se tocan | quitar `export` es un refactor sin ganancia |
| `olvidarTodoSinConexion` (nadie la llama) | se deja | borrar las copias al cerrar sesión es decisión de producto |
| `servo-core` en gateway | se deja | puede hacer falta al cliente Eureka en ejecución; no se prueba sin desplegar |

## 2026-12-11 — 0.5.5: «Para después» y filtrar por cada estado (rama `para-despues`, sin desplegar; contrato v1.11)
Pedido del dueño: un estado aparte para lo pendiente que interesa menos, y poder filtrar el catálogo por cada estado
(Sin estado, Por leer, Para después, Leyendo, Leído, Abandonado), con su cuenta.
- **Backend**: `EstadoLectura.PARA_DESPUES` (cuenta en `sinEmpezar()`, así que C10.1, BI-27 y `/terminados` lo tratan
  como a `POR_LEER`); `FiltroLibrosDTO.Pestana` suma `PARA_DESPUES`, `ABANDONADOS` y `SIN_ESTADO` (solo libros) y
  `cuentasDePestanas` las cuenta en la misma pasada. Sin migración: cabe en el `varchar(20)` sin CHECK. Pruebas:
  `Mejoras055Test`; `Mejoras054Test` cuenta ahora las diez pestañas.
- **Web**: «Para después» en la ficha (segmentado de cinco; tocarlo otra vez lo quita, como «Por leer»), en la
  elección múltiple, en «para todo el lote» al subir y al apuntar un libro sin archivo. Barra del catálogo: el
  mismo sistema de pestañas (no hay un segundo sistema de filtros); «Tu lectura» queda Todo · Leyendo · Por leer ·
  Para después · Leídos · Abandonados · Sin estado, y las tres nuevas solo salen si tienen algo o están abiertas.
  Demo: un libro de ejemplo pasa a «Para después». Pruebas: `ParaDespues055.test.tsx`.
- **Pendiente del dueño** (aparte, en producción): pasar sus `POR_LEER` actuales a `PARA_DESPUES`.

| Decisión | Elección | Motivo |
|---|---|---|
| Filtrar por estado | Pestañas nuevas en «Tu lectura», no un filtro aparte | Ya había pestañas por estado con cuenta; un segundo sistema chocaría con ellas |
| Pestañas nuevas a cero | Ocultas (salvo la abierta) | La 0.5.4 ordenó la barra; siete chips con ceros la volverían a llenar |
| Balda «Para después» en la entrada | No | El dueño lo describe como de menor interés; la entrada es para lo que se va a leer |
| «Lo dejo para después» (salir de «Leyendo») | Va a «Para después»; se suma «Lo retomo pronto» → «Por leer» | El nombre ya es un estado propio: la hoja ofrece las dos salidas |
| Nombre de la pestaña de abandonados | `ABANDONADOS` | Como `LEIDOS`: la pestaña es la lista, el estado es `ABANDONADO` |

## 2026-12-12 — 0.5.6 (parte A): terminar un libro lo marca como leído de verdad (rama `fix/056-terminar`)
Queja del dueño: «no marca los libros como leídos porque no llega al 100 %». Causa (base de producción, solo lectura):
el % de la voz se medía sobre TODO el archivo, también lo que la voz se salta (`enVoz: false`, páginas sin palabras,
anexos); al acabar el último capítulo con voz quedaba por debajo del 98,5 % de la red de seguridad (15 de 94
estructuras; la peor, 63,66 %). Leyendo en «Hojas» (el modo del PC) se quedaba en 78 %. Ningún libro atascado hoy:
sin cambio de datos.
- **Voz**: `porcentajeDeVoz` mide sobre lo que se oye; el fin del libro (o parar al final del último capítulo con
  voz) guarda 100. «Siguiente» en los últimos 30 s del último capítulo con voz termina el libro.
- **Lectura**: en «Hojas» la fracción es la del FINAL de lo visto (`fraccionAlFinalDeLaVista`); pasar del último
  capítulo `cuerpo` a lo de detrás (página a página, no desde el índice) también es terminarlo.
- **Releer**: `marcarLeidoAlTerminar` ya no recuerda los marcados (solo evita dos avisos a la vez): releer y
  terminar otra vez marca; un aviso repetido de un libro ya leído no guarda nada (`ya-leido`).
- **Aviso falso** «en casa hay un punto más reciente» al terminar: dos guardados propios que llegaban al revés.
  `resultadoDelGuardado` recibe el último `actualizadoEn` propio; un punto de otro dispositivo, o más nuevo que todo
  lo nuestro, sigue avisando.
- Pruebas: `terminarEscuchando056.test.ts`, `terminarLibro.test.ts`, `capitulos.test.ts`, `LectorCapitulos.test.tsx`,
  `progresoAlSalir.test.ts`. Sin tocar el clasificador del taller ni el umbral del servidor.

## 2026-12-12 — 0.5.6: marcar una cita con la voz sonando (rama `fix/056-citas`, sin desplegar)

| Hallazgo (QA 0.5.5) | Arreglo |
| --- | --- |
| Con la voz sonando, la selección y su menú se borraban en < 5 s (la voz movía la página) | Con texto elegido, el menú o la nota abiertos, la página no sigue a la voz (que sigue sonando); al soltar vuelve a la frase que suena. Solo un movimiento de la persona quita el menú |
| `reading 'getContents'` al entrar al lector con la voz sonando | `renderer?.` antes de que foliate abra el libro |
| La pista «Toca el centro…» tapaba la selección | No sale con selección ni al llegar con la voz sonando (queda para otra vez) |
| El menú salía a mitad del arrastre y arriba, donde iOS pone su globo | Sale al soltar; en pantallas táctiles va debajo si cabe; rótulos cortos bajo los iconos |
| En páginas, ampliar la selección con el dedo arrastraba la página | Parche mínimo `BAH 0.5.6` en `public/foliate/paginator.js` (anotado en `VERSION.txt`) |

## 2026-12-12 — 0.5.6 (C): arreglos visuales del catálogo y la ficha (rama `fix/056-catalogo`, sin desplegar)

Del QA en el móvil (320–430 px) y en el PC (768–1920 px), solo defectos; el rediseño de filtros es de la 0.6.0.

| Defecto | Arreglo |
|---|---|
| La fila Filtros · Orden · Elegir · vista medía 433 px fijos: la vista quedaba fuera en todo teléfono y, al recibir el foco, el catálogo se corría 61 px | Filtros y orden se estrechan (el orden corta con «…», su etiqueta accesible no); por debajo de 400 px «Elegir» es un botón con icono |
| El «+» flotante tapaba «Todos» al elegir varios | Se esconde mientras se elige (`onEligiendo`) |
| Miniatura de la lista (56 px): «Cuen/tos/de la/alha/mbra» | Por debajo de 90 px la tapa lleva florón e inicial, sin texto; la casilla de elegir va delante, no encima |
| Ficha: «Abandonado» solo en otra fila (390–430 px y panel del PC) | Si los cinco no caben (< 480 px), 3 + 2 |
| Índice: «◂ vas / aquí» | En su propia línea bajo el título |
| Panel de la ficha en el PC: «Atrás» sacaba de la biblioteca, Esc no cerraba, el foco no entraba | `useAtrasCierra` (entrada de historial con el mismo id de React Navigation) + `useEscape`; el foco entra al rótulo y vuelve al cerrar |
| Esc no cerraba la guía ni salía de «Elegir» | `useEscape` en ambos (si hay una Hoja abierta, el Esc es suyo) |
| Rejilla: «Guardando 0…» cortado y los «⋯» a alturas distintas | Marca corta «↓ 30 %» y celda que llena la fila; en el resto, «Descargando 30 %» en vez de «Guardando 0/3» |
| Mis notas: colores escondidos sin pista; la fila saltaba ~60 px sin resultados | Borde que se desvanece mientras queda algo a la derecha (`useFilaDesplazable`, el mismo de las pestañas) y `flexGrow: 0` |

### 0.5.6: revisión de código antes de desplegar

| Hallazgo | Arreglo |
|---|---|
| Pasar del último capítulo a los anexos casi nunca marcaba: al cruzar de sección pasando página, foliate emite `navigation` (como un salto del índice) | `motivoReal`: un `navigation` a otra sección justo después de pasar página (`pasar`, `page`, `snap`) es `page`; `irA` (índice, «Ir a %») lo anula |
| En «Hojas», saltar desde el índice a una sección final corta (cabe entera: 100 %) marcaba leído | La regla de la última página solo cuenta pasando página (`esPaseDePagina`) |
| Una selección viva fuera de la vista dejaba la página sin seguir a la voz ni deslizarse | Pasar página suelta lo elegido (no al desplazarse en «Hojas»); solo retiene lo elegido que se ve (`seVe`); «Volver a la voz» lo suelta |
| Esc en otra pantalla cerraba el panel de debajo (y dejaba una entrada huérfana en el historial); un Esc cerraba panel y «Elegir» a la vez | `useEscape` con pila (un Esc, lo de más arriba) y solo con la biblioteca enfocada |
| «Siguiente» por partes, con la duración estimada, marcaba leído antes de tiempo | Solo con la duración de verdad, y «casi al final» es como mucho el último décimo del capítulo |

## 2026-12-12 — 0.6.0 (parte D): el catálogo en dos filas y los filtros plegados (rama `feat/060-d`)

Pedido del dueño: que los filtros tengan «ese toque de calidad», limpio y sin saturar; acordeones y hojas para
minimizar. Auditoría UX: en un iPhone 13 los controles del catálogo ocupaban 288 px antes del primer libro (seis
franjas); la hoja de filtros, tres pantallas con el botón al final.

| Antes | Ahora |
|---|---|
| Búsqueda; «TU LECTURA» + pestañas; «MÁS» + pestañas; fila Filtros · Orden · Elegir · vista; «15 libros» | Búsqueda con embudo (insignia de latón con el número), orden y vista al lado; UNA fila de estados con un filete de latón antes de Favoritos · Deseos · Documentos. 106 px en el iPhone 13 |
| «15 libros» suelto (la cuenta iba también en la pestaña) | La cuenta solo en la pestaña; con filtros, una fila «7 de 15» + fichas quitables + «Limpiar» (sin filtros no existe) |
| «Elegir» y rejilla/lista en la fila de herramientas | Botón de la vista (su icono es la vista actual) → hoja «La lista»: «Ver como» (Portadas/Fichas) y «Elegir varios»; mantener pulsado un libro también empieza a elegir, con ese elegido |
| Hoja de filtros plana: Formato primero, 12 géneros, 30 autores, botón al final | Acordeones (`Acordeon`) con lo elegido en la cabecera, en orden Género → Autor → Etiqueta → Calificación y notas → Año → Formato; seis valores y «Ver los N» (lo elegido siempre a la vista); buscador en Autor con más de 12; pie FIJO de la `Hoja` (prop `pie`) con «Limpiar» y «Ver N libros» (la cuenta de la lista, que ya se filtra en vivo) |
| Orden en fichas sueltas | Una columna de opciones por grupo (`FilaOpcion`), la elegida con la placa |
| Tres lenguajes de «elegido» (placa en pestañas, relleno miel con ✓ en los chips) | Uno: la placa de latón (también el `Chip`, con su ✓ y texto en seminegrita). Contraste medido en la prueba |

Pruebas: `CatalogoYFiltros060.test.tsx` (nueva); ajustadas `PorLeerYLote054`, `ParaDespues055`, `ArreglosVisuales056`,
`BibliotecaDeLujo` y `lote.test.ts` (ayuda común `elegirVarios` en `pruebas/entornoDePantallas.tsx`).

## 2026-12-12 — 0.6.0 (parte E): «Tus lecturas» de inicio a fin y por rangos (rama `feat/060-e`, sin desplegar)

Pedido del dueño: «ver cuándo empecé un libro y cuándo lo terminé, y los leídos en rangos de este mes, el año…; no
agregar más, hacer muy bien lo que está». Base: `qa-ux` (B y E) y referentes (StoryGraph, Kindle, Goodreads).

| Antes | Ahora |
|---|---|
| `fecha_inicio` existía (V1) pero no salía en la API | `EjemplarDTO.fechaInicio` (contrato v1.12, aditivo, sin migración). Releer (LEIDO → LEYENDO) pone el inicio en hoy, salvo si se terminó hace < 1 día (deshacer un «Leído» sin querer) |
| Meta (anillo de 132 px partido en dos filas en el móvil), racha y 30 días en tarjetas sueltas; «Tu año hasta hoy» repetía tres cifras; «Con más tiempo», tarjeta para una línea | Arriba lo de ahora: meta compacta (96 px, texto al lado) y racha en la misma tarjeta. Debajo, segmentos `Este mes · Este año · <años con libros> · Todo` y una tarjeta por rango: titular («4 libros en 2026»), tiempo, días con lectura, la racha más larga del rango, mejor día o mes más lector y el libro que más acompañó, barras (días, meses o años) y «Con más tiempo» plegado |
| «Lo que has leído»: solo el fin y una cabecera «octubre de 2026 · 1» por libro | Cada libro «3 sep → 21 oct · 48 días» (sin inicio, solo «21 oct»); sin cabeceras en «Este mes», filete con el mes en un año, con el año en «Todo». Rango vacío: «Ningún libro terminado este mes. El último fue «X», el 21 oct.» |
| Ficha de un leído: «Vas por el 100 %» y «Seguir leyendo» | «Empezado el 3 sep · terminado el 21 oct 2026» y «Releer» (vuelve a LEYENDO y abre en el primer capítulo de la historia) |

- Tiempo: `/sesiones/resumen` por rango, pedido al elegirlo y guardado; «Todo» pide un año cada vez (C4: ≤ 366 días).
  El título de los libros con más tiempo viene del servidor; solo se pide a la ficha si falta.
- Fuera: `TuAnio.tsx`, `agruparPorMes`, `periodo`/`DIAS_PERIODO` (sin uso). Lógica pura en `logica/rangoLecturas.ts`.
- Pruebas: `Mejoras060Test` y `Mejoras060UnitariaTest` (back), `rangoLecturas.test.ts`, `Estadisticas.test.tsx`
  (reescrita por rangos) y `TusLecturas060.test.tsx` (ficha).

## 2026-12-12 — 0.6.0 (parte F): la entrada y el reproductor, más limpios (rama `feat/060-f`)

Pedido del dueño: «limpiar… como hicimos en Oh Churus», sin quitar funciones; su modo más usado es escuchar. Base:
la auditoría de UX (entrada y reproductor) y los informes de QA móvil (M6–M8) y de PC (M4).

| Antes | Ahora |
| --- | --- |
| «Baldas por · Colecciones · Géneros · Autores» + embudo encima del atril (~70 px antes del primer libro) | Una pastilla pequeña («Colecciones ▾», o «Géneros · 2 filtros ▾») justo antes de las baldas, que es lo que gobierna; agrupar, ordenar y filtrar, en su hoja |
| Lámpara del teléfono de 132 px | 112 px (de día, 100): la misma lámpara, un poco más baja |
| Bajo cada libro del atril: «34 % ⋯», «quedan…» y «Descargando 0 %» en tres líneas a alturas distintas (de día, tres cajitas blancas) | Una línea «34 % · quedan 3 min» + «⋯», pie de alto fijo (pies y bases a la par), una sola placa de papel de día; la copia sin conexión, una marca «✓ / ↓ 30 %» en la esquina de la portada |
| Tocar un libro del atril abría la ficha (y de ahí, «Seguir») | Lo retoma: al reproductor si lo último fue la voz (o si es el que suena), al lector si fue leer; la ficha, en el «⋯» («Ver la ficha») |
| En el PC el atril quedaba a la izquierda con dos tercios vacíos | Centrado bajo la lámpara. Se borra la tarjeta «Sigue donde lo dejaste» y su reparto, sin uso desde que el dueño la quitó (6d7807c) |
| «Recién llegados» repetía los libros del atril y de «Por leer», dos baldas seguidas | `sinRepetir`: quita los que ya se ven arriba (si no quedara ninguno, la deja como estaba) |
| Reproductor: 7 botones de transporte, tres tarjetas fijas (velocidad con 7 muescas, temporizador con 7 chips, voces) y la ayuda «Se resalta la frase y la palabra» | 5 botones (capítulo, −15, ▶, +15, capítulo; la frase anterior/siguiente sigue en «Ver texto» y el modo cine) y una fila «1x · Temporizador · Voz» que abre su hoja (`HojasDeVoz`); solo se avisa si a esa velocidad deja de resaltarse la palabra |
| «Escuchar este libro» + el ▶ de la barra; cabecera «Escuchando» + título truncado; «—:—» antes de empezar | Un solo ▶; la cabecera es el título; sin audio no se pintan tiempos (el hueco se guarda) |
| Velocidad y temporizador quedaban bajo la barra fija (1366×768, apaisado) | En hojas: siempre a la vista al abrirlas; en un teléfono bajo, la portada cede ~40 px para que la fila de ajustes no quede bajo la barra |

Pruebas: `logica/__tests__/entrada060.test.ts` (retomar, pie del atril, sin repetir), «0.6.0» en `Leyendo050`
(retomar por modo, la ficha en el «⋯», la marca en la esquina) y en `Pantallas` (reproductor limpio); ajustadas las
que abrían la agrupación o la velocidad sin hoja. Se quitan las del reparto de la tarjeta retirada.

### 0.6.0 — revisión de código (antes de desplegar)
| Hallazgo | Arreglo |
| --- | --- |
| «Releer» como botón principal de un leído lo pasaba a «Leyendo» (y lo sacaba de «Tus lecturas») con solo querer consultar un pasaje | La acción principal es «Abrir» (no cambia nada); «Releer desde el principio» va aparte y se confirma en la hoja de la casa |
| Releer dejaba el punto al final: tocar la portada luego reanudaba al final y la red de seguridad lo volvía a dar por leído | Antes de abrir se guarda el punto al principio de la historia (servidor y dispositivo); si no se pudo volver a «Leyendo», no abre |
| `esRelectura` medía el día de margen con `fechaFin` (la red de seguridad y los registros ponen fines antiguos) | Se mide con `estado_cambiado_en` (cuándo se marcó); sin él (datos de antes de la 0.5.4), lectura cerrada |
| Un leído que volvía a «por leer» guardaba su inicio viejo («ene 2024 → dic 2026») | Pasado el margen, salir de `LEIDO` a un estado sin empezar pone `fechaInicio` = null (contrato v1.12) |
| Tocar la portada sin conexión mandaba al lector a quien escucha | `decidirRetomar`: progreso del dispositivo + el del servidor si llega en 1,5 s; gana el más reciente |
| Dos toques seguidos podían navegar al primero, que llegaba tarde; sin aviso en la espera; un libro en conversión abría el lector vacío | Turno que invalida lo anterior (y al salir de la entrada), «Abriendo…» discreto, y a la ficha si no se puede abrir |
| Buscando sin filtros no se decía cuántos coinciden; «Todo» pedía un año de sesiones desde el primer registro (2005 → ~20 peticiones); «Ver la ficha» escondida bajo «Quitar de «Leyendo»» | Cuenta también al buscar; «Todo» pide desde 2026 (no hay sesiones antes); la hoja del «⋯» se llama «Opciones del libro», con la ficha primero |

### 0.6.1 — la sala de clase (lámpara, lomos, cinta, lacre y hojas)
| Antes | Ahora |
| --- | --- |
| La lámpara solo se apagaba desde los ajustes; su cadenita era dibujo | La cadenita se tira (toque o arrastre, 44 px): alterna noche ↔ día con el fundido de siempre, un rebote y un clic; mantenerla pulsada vuelve a «como el dispositivo» |
| El haz de luz respiraba también de día | Solo cuando la lámpara está encendida (noche), opacidad 0,92–1 cada 6 s |
| 10 cueros, todos con la misma encuadernación | 16 cueros oscuros y tres encuadernaciones por hash estable del libro: cuero, tela con tejuelo de cuero (del largo del título) y medio cuero (puntas más oscuras); las colecciones con color propio, siempre cuero. Dorado ≥ 4,5:1 sobre todos los cueros y tejuelos |
| El lomo solo se movía con el ratón | Al pulsarlo con el dedo asoma ~6 px |
| La cinta del atril cambiaba de alto de golpe | Crece con `scaleY` desde su punta, medio segundo, a la altura del progreso |
| La ficha de un leído solo decía sus fechas | Un sello de lacre burdeos «Leído · oct 2026» junto a las fechas; se estampa (animado) solo la primera vez en ese dispositivo; oculto al lector de pantalla (las fechas ya lo dicen) |
| Las hojas solo se cerraban con la X o tocando fuera | En el teléfono se bajan con el dedo desde el asa o la cabecera (≥ 80 px o un cuarto del alto, o un tirón rápido); si no, vuelven a su sitio |

Descartado: mapear el color de la portada al cuero más cercano (los lomos cambiarían de color al cargar la portada).
Pruebas: `__tests__/BibliotecaDeClase061.test.tsx` (cadenita, encuadernaciones, contraste, cinta, sello, arrastre de
la hoja) y «0.6.1» en `TusLecturas060` (sello solo en `LEIDO`). Verificado en la demo a 320, 390 y 1366, día y
noche, y con movimiento reducido.

## 2026-12-12 — 0.6.2: citas mientras se escucha (rama `feat/06x-h`)

Escuchar es el modo principal, y hasta ahora una frase que gustaba solo se podía guardar abriendo el lector.

| Antes | Ahora |
| --- | --- |
| Para guardar lo que se oía había que abrir el lector, buscar la frase y seleccionarla | «Guardar frase» (cinta) en el reproductor, el mini reproductor y el modo cine: guarda como RESALTADO la frase que se acaba de oír (`motor.fraseOida`; si la que suena empezó hace < 1,5 s, la anterior). Usa los campos de siempre (`fraseInicio = fraseFin`, `textoCitado`, prefijo/sufijo, `cfi` null): sin migración. La voz no se pausa |
| — | Tira de papel «Frase guardada · Nota · Deshacer» (8 s): «Deshacer» la borra; «Nota» abre una hoja para escribirla sin salir. Sin red no hay cola de notas: aviso claro y la voz sigue donde iba |
| — | Sin el texto del capítulo (frases), se guarda un MARCADOR en esa frase; si el capítulo no tiene frases alineadas, el botón no aparece |
| «Ver texto»: tocar una frase solo llevaba la voz a ella | Mantenerla pulsada (550 ms, eventos de puntero; el Text web no tiene `onLongPress`) la guarda; y un botón de cinta en el pie para la que suena |
| Ficha → Notas: «Ir al lugar» y borrar | Además «Escuchar desde aquí» (si la nota tiene su frase) y «Copiar todas» (`cuadernoDelLibro`; `compartirCita` pasa a `utils/compartirCita`, común con «Mis notas») |
| Demo: «Ver texto» sin frases; guardar sin conexión pedía los tiempos a `localhost:9920` | `frases/cap-00N.json` del libro de la demo; `rutaDeDemo` sirve `/v1/archivos/…/audio/…` de `/demo/libros/…/audio/` |

**Media Session: no se fuerza.** iOS y Android solo muestran en la pantalla de bloqueo play/pausa, saltos y
pista; no hay una acción propia que se pueda nombrar «Guardar frase» (`setActionHandler` solo admite las acciones
del estándar), y reutilizar «pista siguiente» para guardar confundiría. Queda como estaba.

Pruebas: `logica/__tests__/guardarFrase062.test.ts` (frase oída por margen, resaltado/marcador y su contexto,
copiar todas, mantener pulsado, rutas de la demo) y `screens/__tests__/GuardarFrase062.test.tsx` (guardar sin
pausar, deshacer borra, nota sin salir, marcador sin texto, sin frases no hay botón, ficha: escuchar desde aquí y
copiar todas).

### 0.6.1 — revisión de código (antes de desplegar)

| Hallazgo | Arreglo |
| --- | --- |
| Pasar de 10 a 16 cueros cambiaba el color de casi todos los lomos | Decisión: los 10 cueros de siempre quedan en su sitio y con `h % 10`; solo los libros que caen en las 6 posiciones nuevas de 16 estrenan cuero (~62 % conserva su color). Prueba en `BibliotecaDeClase061` |
| «Guardar frase» al empezar un capítulo guardaba el título | `fraseGuardable`: un título no es cita; vale la frase que ya suena, o nada. El capítulo sale de la propia frase (`capituloDeFrase`) |
| El botón no hacía nada mientras cargaba el capítulo | Aviso «Aún no suena ninguna frase que guardar» |
| Dos toques seguidos guardaban la misma frase dos veces | Se recuerda la última guardada (se olvida al deshacer) |
| La pulsación larga seguía viva al cerrar «Ver texto» con el dedo apoyado | Se cancela al cerrar o desmontar el panel |
| La hoja volvía arriba de golpe al cerrarla arrastrando | Termina de bajar y se cierra al acabar; al reabrir empieza en su sitio |
| «Escuchar desde aquí» en libros sin voz | Exige `tieneVoz` |
| `Cannot destructure property 'style' of 'el'` al abrir `/leer/…?frase=` (ya en 0.5.6) | Carrera de foliate: `render`/`relocate` llegan mientras el iframe de la sección aún navega (body null). Parches `BAH 0.6.1` en `View.render` y `#afterScroll` (ver `public/foliate/VERSION.txt`). La mejora de ir directo a la sección sin `init` + `irAFrase` queda anotada, no hecha |

## 2026-12-12 — 0.6.3: pasar página como un cuaderno argollado (rama `feat/063-hoja`)

Pedido del dueño: al leer, pasar páginas «como en un libro, a una página, como si siempre leyera la de la derecha, como
un cuaderno argollado». Opción 1 del análisis (hoja de papel que gira sobre las argollas; sin copiar el texto, sin
librerías, sin tocar el paginador de foliate).

| Qué | Cómo |
| --- | --- |
| La hoja | Una capa del color del papel encima del libro gira con `rotateY` desde el borde izquierdo (perspectiva, `backface-visibility: hidden`, sombra solo por opacidad), ~320 ms. Delante: cubre la página que se deja, la página cambia DEBAJO sin el deslizamiento de foliate y la hoja se va girando y revela la nueva. Atrás: vuelve desde la izquierda, cubre, cambia y se desvanece |
| Argollas | Tira fija y discreta en el borde izquierdo mientras la hoja está activa |
| Nunca bloquea | Un pase nuevo corta el giro en curso (su página cambia ya) y se encadena: 5 toques seguidos = 5 páginas; la hoja no se queda pegada (tope de espera 1,2 s si foliate no responde). Los cambios de foliate van en fila porque foliate ignora un `next()` mientras pasa |
| Cruzar de capítulo | La hoja espera a una página de verdad (foliate pasa antes por su página de relleno, en blanco) |
| Ajuste | «Pasar página: Hoja · Deslizar · Sin efecto» en «Leer a tu manera» (solo a una página), guardado como las demás preferencias. Por defecto, Hoja |
| Se apaga solo | Con «reducir movimiento» (nada), en Hojas y a dos columnas (desliza como siempre) y cuando la que pasa la página es la VOZ (no pasa por aquí) |
| Final y principio del libro | En la última página (o la primera, hacia atrás) no hay hoja que pasar: antes de girar se mira `atEnd`/`atStart` de foliate (tras el pase anterior) y no se anima nada |
| Cortar | Cerrar el lector, cambiar de libro o dejar de usar la hoja (preferencia en caliente, pasar a dos columnas) corta el giro: la página cambia igual y lo que quedara en la fila ya no enseña la hoja |
| Lo que no cambia | El arrastre con el dedo sigue deslizando (seguirlo con la hoja exigiría tocar el paginador; fase 2 si se quiere). El motivo `page` de foliate llega igual: pasar a los anexos sigue marcando leído. La selección (0.5.6) y el sonido de página (uno por pase) siguen igual |

Pruebas: `paseDeHoja.test.ts` (cuándo gira, la preferencia, cambio una sola vez a mitad del giro, atrás, ráfaga de 5,
corte y encadenado, foliate que no responde, sin capa). Demo en Chromium (390, 768, 1366; claro y oscuro): giro medido
~330–350 ms, ráfaga 0→5 en 390 y 1366, sin hoja con «reducir movimiento» ni con la voz pasando páginas, selección con
menú intacta. Los 6 fallos de la primera verificación (ráfaga 0→3 a 768 y el pase siguiente parado a 768 y 1366)
eran el FINAL DEL LIBRO, comprobado registrando cada recolocación (`qa-063/diag.js`): el libro de la demo tiene 3
capítulos y, con la página ancha, solo 4 (768) o 6 (1366) páginas de verdad. La verificación ajusta la ráfaga a ese
largo y comprueba además que en la última y en la primera página la hoja no gira.

## 2026-12-12 — 0.6.4: el libro se ve en Safari, lomos sin tejuelo y la barra de baldas de antes (rama `fix/lomos-y-barra`)

Observaciones del dueño tras la 0.6.3.

| Qué | Cómo |
| --- | --- |
| «Leer» no enseñaba el texto en el iPhone (Safari) | La CSP llevaba `frame-ancestors 'none'` (desde noviembre). Safari/WebKit hereda la política del documento a los capítulos `blob:` que foliate mete en su iframe y se niega a pintarlos («Refused to load blob:… frame-ancestors»): el lector quedaba en blanco. Chrome no aplica `frame-ancestors` a `blob:`, por eso no se veía en el PC. Ahora `frame-ancestors 'self'` y `X-Frame-Options: SAMEORIGIN` (en `public/serve.json` y en `scripts/csp.mjs`): ningún otro sitio puede enmarcar la biblioteca y el lector sí puede enmarcar sus capítulos. Reproducido y comprobado con WebKit de Playwright contra QA con libros EPUB, PDF, TXT y DOCX convertidos |
| Tejuelo rojo en los lomos de tela | Fuera (el dueño lo vio feo). Los lomos de tela conservan su textura y llevan el título en dorado, como el cuero |
| Barra de las baldas | Vuelve la de la 0.5.6, encima del atril: «Colecciones · Géneros · Autores» y el botón de filtro (la pastilla «Colecciones ▾» de la 0.6.0 no gustó) |

## 2026-12-14 — 0.7.0: completar datos de los libros y sagas (rama `feat/070-datos-sagas`)

Contratos v1.13, Flyway V11 (aditiva, sin relleno: ningún libro cambia al desplegar).

| Qué | Cómo |
| --- | --- |
| «Buscar datos» en la ficha | Botón en «Datos». biblioteca-service pregunta a Open Library por el ISBN y, si no da nada, por título + primer autor (solo viajan esos datos, User-Agent genérico, 3 s / 8 s). Hasta 3 candidatos, con géneros ya clasificados y la miniatura en `data:` (la web no carga nada de fuera: CSP) |
| Antes y después | Por cada dato que cambiaría algo, lo de ahora tachado y lo nuevo. Vienen marcados los que rellenan un hueco; los que reemplazarían algo escrito, sin marcar. «Aplicar N datos» envía SOLO lo elegido (`logica/datosLibro.ts`) |
| Portada | Se descarga en el servidor al aplicar (JPEG validado, ≤ 5 MB) y se guarda por OBRA en `/datos/portadas/{obraId}.jpg`, no en el archivo (que se comparte entre usuarios por sha256). Si no llega, no se guarda nada. Se sirve en `GET /v1/portadas/{ejemplarId}.jpg` y manda sobre la del archivo en estantería, ficha y pantalla bloqueada (`fuentePortada`) |
| Errores y freno | Open Library caída → 503 claro, nunca 500. 60 búsquedas por usuario y hora (429). Sin título ni ISBN → 120 |
| Sagas | `saga` + `numeroSaga` (decimal: 1,5) en la obra. Se escriben a mano en «Datos» (con el ISBN), llegan de un candidato de Open Library (su `series`) o del EPUB (taller: `belongs-to-collection`/`group-position` o `calibre:series`/`series_index`) |
| La saga en la ficha | «Libro 2 · Episodios nacionales» bajo el autor; al tocarlo, la saga en orden con el estado de cada libro. Si el libro está LEÍDO y tienes el siguiente sin leer, una línea discreta «Sigue: «…» · Libro 3» lleva a él. No se toca el reproductor |
| Catálogo | Orden «Saga (en su orden)» en «Por el libro» y sección «Saga» plegada en la hoja de filtros, solo si tienes alguna saga. Chip «Saga: …» y se recuerda como el resto |
| Aislamiento | La obra es una por ejemplar: aplicar datos o portada no cambia el libro de otro usuario aunque compartan archivo (probado con dos usuarios) |
| Demo | Candidatos ficticios de dominio público con tapas SVG; las portadas elegidas se recuerdan en `localStorage`. Galdós con dos sagas de ejemplo |

Pruebas: backend `DatosYSagas070Test` (12, Open Library falso en un `HttpServer`; sin internet) y
`DatosLibro070UnitariaTest` (5); taller `test_sagas.py` (5) y `test_c10`; web `datosYSagas070.test.ts` (antes/después,
lo que viaja, orden y siguiente de la saga, validación, filtro y facetas de la demo). Spec OpenAPI regenerada.

Pendiente o anotado: la lámpara del reproductor sigue tomando el color de la portada del archivo (no se tocó el
reproductor); la caché sin conexión guarda la portada del archivo; no hay botón para quitar una portada propia (se
reemplaza aplicando otra). Sin relleno masivo: «Buscar datos» es libro a libro y lo decide el usuario.

## 2026-12-14 — 0.7.1: repasar y exportar citas, y guardar la frase desde los audífonos (rama `feat/071-citas`)

Sección 2 de la propuesta de mejoras (referentes: Readwise, Kindle, Snipd), aprobada por el dueño.

| Qué | Cómo |
| --- | --- |
| Cita del día | Bajo el atril, una tira de papel con una de TUS citas (subrayados o notas con ≥ 25 letras de texto citado), el título y «Ir al lugar ›» (abre el lector en su frase o su CFI, como Mis notas: `lugarDeLaCita`). Determinista por día: se miran las notas de 8 libros barajados con la fecha (`librosDelDia`) y se elige con una semilla FNV del día (`elegirCitaDelDia`), saltando las 30 últimas que salieron. La de hoy y las recientes se guardan en el dispositivo por usuario (`@biblioteca_ah_cita_del_dia_<id>`): el resto del día la entrada no pide nada. Sin citas no se pinta nada. Se oculta en Ajustes → Tus citas. La barra de baldas de la 0.6.4 no se toca |
| Descargar | «Descargar» junto a «Copiar todas» en la ficha, en la cabecera de Mis notas (todo lo que se ve, con los filtros) y en cada cuaderno de Mis notas. Un `.md` (`cuadernoMarkdown`): título y autor, «Capítulo N» en orden de lectura, citas en `>`, «**Mi nota:**» y la fecha; los marcadores sin texto se omiten y se escapa lo que Markdown leería como formato. Nombre seguro sin tildes ni signos: `notas-<titulo>-AAAA-MM-DD.md` o `mis-notas-AAAA-MM-DD.md`. En el teléfono, la hoja de compartir con el ARCHIVO si el navegador sabe compartir archivos (cancelarla no es error); si no, y en el PC, descarga con `<a download>` y un blob (`descargarTexto` en `utils/compartirCita.ts`) |
| «Siguiente» de los audífonos guarda la frase | Ajuste opcional, apagado de fábrica: «Botón siguiente de los audífonos y la pantalla bloqueada: Capítulo siguiente · Guardar la frase». El motor registra `nexttrack` SIEMPRE como antes (la pantalla bloqueada enseña los mismos botones; no se toca qué controles ve iOS), y solo cambia lo que hace: `motor.ponerAccionSiguiente(fn)`. La acción usa la misma función que el botón de la 0.6.2 (`guardarFraseOida`, extraída del hook: frase oída o la anterior por el margen, sin títulos, sin duplicar la última), sin pausar ni cambiar de capítulo |
| Confirmación | Muda a propósito: el título de la pista en la pantalla bloqueada dice «✓ Frase guardada» 4 s y vuelve al capítulo (`motor.avisoEnPantallaBloqueada`); en Android, además, una vibración corta. Un sonido se descartó: otro audio corta la sesión de la voz en el iPhone y Web Audio la calla en segundo plano (decisión del contrato C7) |
| Sin conexión | Las anotaciones no tienen cola sin red (igual que el botón de la 0.6.2): el título dice «No se pudo guardar la frase» y la voz sigue donde iba |

Pruebas: `logica/__tests__/citas071.test.ts` (Markdown: orden, capítulos, escapes, marcadores fuera; nombre de archivo;
cita del día determinista, rotación sin repetir, sin citas; ajustes de fábrica), `screens/__tests__/Citas071.test.tsx`
(descargar desde la ficha y Mis notas leyendo el archivo, compartir el archivo en el teléfono y cancelar, cita del día
guardada para el día, oculta en Ajustes, Ajustes → Tus citas), `screens/__tests__/Audifonos071.test.tsx` (el ajuste pone
y quita la acción; guardar, repetida, título, error) y 4 casos nuevos en `utils/__tests__/motorAudio050.test.ts` (con el
ajuste apagado `nexttrack` pasa de capítulo y los botones registrados son los mismos; encendido llama a la acción sin
cambiar de capítulo ni pausar; el aviso del título vuelve solo). Demo con Playwright en Chromium y WebKit, 390 y 1366,
claro y oscuro: cita del día → lector en la frase, la misma al volver; descarga (PC) y hoja de compartir (iPhone) con
el .md correcto; Ajustes → «Guardar la frase» y `nexttrack` simulado guarda la frase (3.ª nota en la ficha), título
«✓ Frase guardada» y vuelta, sin pausar ni cambiar de capítulo (Chromium; el WebKit de Playwright en Windows no trae
Media Session). Por confirmar en el iPhone real: que «siguiente» de los AirPods/pantalla bloqueada llegue como
`nexttrack` (iOS puede mostrar ±15 s en su lugar: hoy ya se registran ambos y no cambia), el título temporal en la
pantalla bloqueada y la hoja de compartir con el `.md`.

### Revisión de la 0.7.1

Revisión independiente del diff `main..release/0.7.1` (sin fallos graves de seguridad: aislamiento, SSRF y rutas bien).
Arreglado:

| Qué | Cómo |
| --- | --- |
| Con un ISBN antiguo «raro» (de un deseo de texto libre) no se podía guardar nada en «Datos» | La ficha solo envía (y valida) el ISBN si cambió (`validarDatosLibro`); el servidor no lo valida si es el mismo que ya tenía (`mismoIsbn`). El deseo valida y normaliza el ISBN como `/save` (web y servidor); los deseos que ya existen no se tocan |
| Los audífonos decían «Esa frase ya estaba guardada» en otro libro | La última frase guardada desde los audífonos se recuerda con su libro (`ejemplarId` + `fraseId`) |
| Una portada nueva no se veía hasta recargar | `EjemplarDTO.portadaVersion` (ms de escritura del fichero) y la web pide `/portadas/{id}.jpg?v=…`; la regla del token mira la ruta (sin la consulta) y la caché del SW guarda la URL nueva |
| `/datos/aplicar` con portada no tenía freno | Gasta del mismo freno que las búsquedas (429) |
| La portada se leía entera en memoria y se seguían redirecciones a cualquier sitio | Se lee con tope de 5 MB (y se mira `Content-Length`); las redirecciones se siguen a mano, como mucho 3 y solo hacia Open Library y archive.org |
| Una búsqueda podía rozar el tiempo del gateway (~110 s) | Plazo total de 20 s: pasado, sin datos extra de obra o edición, sin búsqueda por título y sin miniaturas |
| Rollback con la portada ya escrita o ya movida | Aplicar escribe un temporal y lo pone en su sitio tras confirmar la base (si el disco falla ahí, se deshace `portadaPropia`); cumplir un deseo mueve el fichero con `despuesDelCommit` |
| La cita de otra cuenta podía quedarse a la vista y su texto quedaba en el dispositivo | La cita se quita al cambiar de cuenta o de día antes de cargar la nueva, y cerrar sesión borra las claves `@biblioteca_ah_cita_del_dia_*` |
| Markdown: `===`/`---` volvían título la línea anterior y 4 espacios eran código | Se escapan y se quita esa sangría |

Pruebas: backend `DatosLibro070UnitariaTest` (freno al aplicar, plazo, mismo ISBN) y `DatosYSagas070Test` → «Revisión
0.7.1» (redirecciones y tope de la portada contra el Open Library falso, `portadaVersion`, portada del deseo al libro,
ISBN del deseo); web `logica/__tests__/revision071.test.ts` (ISBN de la ficha y del deseo, `?v=`, borrar la cita al
cerrar sesión, Markdown) y un caso nuevo en `Audifonos071.test.tsx` (la misma frase en otro libro). Contratos v1.13
anotados.

## 2026-12-15 — 0.7.2: pausas y sesión (rama `fix/072-voz-sesion`)

Dos quejas del dueño: «hoy en la mañana se me pausó sin razón aparente» y «se pierde la sesión de forma extraña y
sale un botón de recargar». Diagnóstico con el diario del reproductor y la auditoría de auth (solo lectura).

**Diagnóstico.**
- *La pausa de las 07:36 (y la de ayer a las 07:40).* El diario dice lo mismo los dos días: `pausa-sistema` (el
  `<audio>` se paró solo, `paused=true`, página oculta, PWA instalada) y, en el mismo segundo, un ⏸ del sistema que
  arma la guardia («arma (pausa con la página oculta)» solo lo pone `pausar()`, y con la pantalla bloqueada solo lo
  llama el ⏸ de la Media Session). Ese par —el audio se para y enseguida llega un ⏸ que nadie tocó— es la firma de un
  **cambio de ruta de audio**: se desconectaron los audífonos o el Bluetooth (las dos a la misma hora, ~fin de un
  trayecto). iOS hace bien en pausar (si no, sonaría por el altavoz). No es la cinta (t=3475 y t=6075, sin límite
  común) ni un atasco (rs=4, con datos). Certeza: media-alta (el diario no traía el estado de la sesión de audio).
- *06:18–06:19 del 12-15.* Los ⏸ de la pantalla bloqueada/audífonos llegaban DOBLES (dos `arma` o `arma` + «⏸ con la
  guardia» en el mismo segundo). Con la regla de la 0.5.3 («con la guardia sonando, ⏸ = ▶»), el segundo ⏸ del mismo
  toque **deshacía la pausa** (06:19:22: `pausa-usuario` y al instante «se toma como ▶» → `reanuda`). Fallo real.
- *La «sesión perdida».* En auth_db solo hay 2 entradas del dueño en 6 días (12-09 y 12-11): nunca se le pidió la
  clave, la sesión seguía viva. Lo que se veía era la entrada sin datos: al despertar el iPhone (Tailscale
  reconectando) o durante un despliegue la primera petición no llega y la estantería pintaba «No se pudo cargar ·
  Error al cargar datos. Intenta de nuevo» con un ESCUDO rojo y «Reintentar» (parece un problema de la cuenta), sin
  reintentar sola (la QA lo confirmó: no se recupera ni con `online` ni al volver; el 11-dic Docker estuvo caído
  de madrugada). Tercero: el token de 24 h sin renovar (QA W-03, abajo). Segundo candidato: la tarjeta «Algo salió mal… Reintentar» del ErrorBoundary, cuyos fallos solo
  iban a la consola; el conocido es la carrera de foliate al abrir `/leer?frase=` (la cita del día lo usa).

| Qué | Cómo |
| --- | --- |
| ⏸ repetido | Un ⏸ que llega < 2 s (`PAUSA_REPETIDA_MS`) después de otra pausa es el mismo toque: se ignora («⏸ repetido: se ignora») y el libro sigue en pausa. Pasado ese margen, la regla de la 0.5.3 sigue igual |
| Audífonos/Bluetooth fuera | `pausa-sistema` seguida (< 3 s) de un ⏸ del sistema → `causa-pausa` «audífonos o Bluetooth desconectados». Se queda en pausa, el título de la pantalla bloqueada dice «⏸ Audífonos desconectados» 2 min y, al volver a la app, el reproductor dice «Se pausó porque se desconectaron los audífonos o el Bluetooth. Toca ▶ para seguir.» |
| Interrupción (llamada, Siri) | `pausa-sistema` lleva ahora `sesion=<estado de navigator.audioSession> oculta=<s>`. Si la sesión está `interrupted`: `causa-pausa` y aviso; al pasar a `active`/`inactive` (evento `statechange`, Safari 16.4+) antes de 2 min, se sigue SOLA aunque la pantalla siga bloqueada. Si el usuario pausó entre tanto o pasó más rato, no |
| Sin red al abrir | `useCarga` distingue el fallo de RED (sin respuesta, tiempo agotado, 502/503/504): «Sin conexión con la biblioteca. Reintentando…», nube tachada en vez del escudo, «Reintentar ahora», y reintenta sola (2, 4, 8, 15 y 30 s, hasta 40 veces) sin el spinner de pantalla completa, y YA al volver la red (`online`) o la app (`visibilitychange`). Vale para todas las pantallas con `useCarga` |
| Fallos al diario | `utils/fallos.ts`: lo que captura un ErrorBoundary va como `fallo-pantalla` (con el nombre de la pantalla) y window `error`/`unhandledrejection` como `fallo-global`; sin tokens, correos ni servidores, sin ruido conocido (ResizeObserver, AbortError, Network Error), sin repetir y con tope de 15 por página. El servidor ya acepta tipos nuevos (`^[a-z0-9-]+$`) |
| Ficha: guardar «Datos» sin géneros (QA W-02) | El guardado optimista metía `generos: null` (la validación convierte la lista vacía en null = «vaciar») y la ficha reventaba en `libro.generos.length`. `conListas()` pinta las listas null como vacías, antes y después de la respuesta |
| Sesión de 24 h (QA W-03) | El token dura 24 h y `/auth/renovar` exigía uno vigente: quien no abría la app un día volvía a la entrada. auth-service acepta en `POST /v1/auth/renovar` (y solo ahí) un token caducado hace menos de `RENOVAR_GRACIA_DIAS` (30; 0 = sin gracia) con la cuenta activa y la misma versión de sesión. La web, ante un 401 que `/auth/sesion` confirma, renueva una vez antes de cerrar y repite la petición con el token nuevo; renueva también al volver a la app (los temporizadores del iPhone se congelan); y un 401 que auth no pudo confirmar (sin red) ya no cierra la sesión al arrancar |
| Carrera de foliate al abrir en una frase | Raíz: abrir con `?frase=` abría el principio del libro y enseguida saltaba al capítulo (dos cargas seguidas del iframe). Ahora va directo a la sección de la frase (`init({ lastLocation: índice })`) y `irAFrase` solo desplaza. Y dos parches `BAH 0.7.2` en `paginator.js`: `View.load` espera al `load` que trae body (nunca `getComputedStyle(null)`), y `View.destroy` no hace `unobserve(null)` ni deja pintar a una vista destruida a mitad de carga |
| Revisión de la 0.7.2: cerrar sesión | Con 30 días de gracia, un token robado o de un móvil perdido se podía renovar aunque se hubiera cerrado sesión. Ahora cada login lleva un `sid` (claim JWT; renovar conserva el suyo) y «Salir» llama a `POST /v1/auth/cerrar-sesion`, que anota ese `sid` en `bah_auth_sesion_cerrada` (Flyway V7) hasta que ya no podría renovarse; el filtro rechaza sus tokens con 401 «Cerraste esta sesión…». Es **por dispositivo** (se eligió frente a subir la versión de sesión, que echaría también al PC y parecería otra «sesión perdida»); los tokens de antes, sin `sid`, no se pueden anular uno a uno y caducan solos. La gracia también se limita por `iat`: un token emitido hace más de 24 h + `RENOVAR_GRACIA_DIAS` no se renueva (no se encadena para siempre) y sin `iat` no hay gracia |
| Revisión de la 0.7.2: token renovado tarde | `renovarAntesDeCerrar` guarda el token con que pidió; si al volver hay otro en memoria o AuthContext dice que ya no es su sesión (logout, otra cuenta), el nuevo no se aplica ni se cierra nada |
| Revisión de la 0.7.2: audífonos y Siri | Una pausa ya explicada (audífonos fuera) ya no pasa a «interrupción» si luego llega un `interrupted`, ni se reanuda al acabar (sonaría por el altavoz). Una pausa del sistema solo cuenta como interrupción si el `interrupted` llega a ≤ 1 s (`INTERRUPCION_A_LA_VEZ_MS`) |
| Revisión de la 0.7.2: diario de fallos | `limpiarTextoDeFallo` también tapa JWT sueltos (`eyJ….….…` sin «Bearer» delante) |

Pruebas: `motorAudio050.test.ts` (6 nuevas: ⏸ repetido, audífonos fuera con aviso y sin reanudar al volver, pausa
normal sin explicación, interrupción breve que sigue sola, larga o pausada que no, sesión que cambia sin pausa del
sistema), `useCarga.test.tsx` (5: qué es fallo de red, reintentos con espera creciente sin spinner, otro error no
reintenta, al volver la red, al desmontar), `fallos072.test.ts` (5), `SinRedYFallos072.test.tsx` (3: tarjeta sin
red, otro fallo igual que antes, ErrorBoundary al diario), `BibliotecaDeLujo.test.tsx` (W-02), `sesion401.test.ts`
(3 de renovar antes de cerrar), `AuthContextVoz.test.tsx` (2: 401 sin confirmar, renovar al volver) y backend
`JWTAuthorizationFilterTest` (6 de la gracia: pasa en renovar, no en otra ruta, fuera de plazo, versión nueva,
gracia 0, otra firma). Demo con Playwright: 24 aperturas seguidas de
`/leer/…?frase=` (390 y 1366) en Chromium y en WebKit sin ningún `pageerror` y con la frase en pantalla.

Por confirmar en el iPhone: que el ⏸ de los AirPods ya no se «rebote»; que `navigator.audioSession` dé `interrupted`
en una llamada (si no, la pausa queda como «el sistema la pausó» y se sigue al volver a la app, como antes); y, la
próxima vez que salga una tarjeta de fallo, mirar en el diario `fallo-pantalla`/`fallo-global`.

## 2026-12-15 — 0.7.2: datos automáticos (rama `feat/072-auto-datos`)

Pedido del dueño: que completar datos y sagas sea lo más automático posible, y aplicarlo a lo que ya hay. Contratos
v1.14, Flyway V12 (aditiva, sin relleno: al desplegar ningún libro cambia). La versión no sube en esta rama.

| Qué | Cómo |
| --- | --- |
| Al subir | Los libros subidos desde ahora llevan `datos_pendientes`. `TareaCompletarDatos` (cada minuto, 5 por vuelta) espera a que el taller los convierta y a sus metadatos, y busca lo que falta: saga del título o del archivo, y Open Library (por ISBN; si no, título sin subtítulo + primer autor). Con confianza ALTA rellena SOLO huecos (`CompletadorDeDatos`); con MEDIA deja una sugerencia. Open Library caído: sigue pendiente para la siguiente vuelta |
| Confianza | `CoincidenciaDeLibro`: Levenshtein normalizado (sin tildes, signos ni artículo inicial; lo mejor entre título entero y sin subtítulo) y autores por palabras en común. ALTA: ISBN con título ≥ 0,5, o mismo autor y ≥ 0,9. MEDIA: mismo autor y 0,7–0,9, o ISBN con otro título. Autor distinto: nada |
| Sagas | `DetectorDeSagas`: «Saga X 2 - Título», «Título (Saga X, #3)», «Libro 2 de la saga X», «Tomo II», romanos solo en mayúscula, «Vol. 1» y ediciones no cuentan. Agrupa los libros del mismo autor que comparten nombre con números distintos (ALTA) o el mismo «Prefijo:» (MEDIA, sin número). Probado con 20 títulos de verdad y de mentira |
| Portadas | Si la portada era automática (página 1 de un PDF o tapa genérica) y la coincidencia es ALTA, la de Open Library pasa a portada propia; la de un EPUB con portada o una propia no se tocan |
| Sugerencia en la ficha | «Encontramos datos para este libro · Revisar» bajo la saga: abre la hoja de «Buscar datos» con lo encontrado (sin volver a buscar) y «Descartar». Aplicar o descartar la quitan |
| Ajuste | Ajustes → «Datos de los libros» → «Completar datos solos: sí/no», guardado en el servidor por usuario (sí de fábrica). Apagado: la tarea quita la marca sin buscar |
| Completar biblioteca | Para lo que ya existe: `ops/completar-biblioteca.sh ensayar <usuarios>` → informe por libro (qué rellenaría, confianza, fuente, portada, sugerencia, autores «Apellido, Nombre», duplicados) sin cambiar nada; `aplicar <lote>` aplica exactamente ese informe (o algunos libros); `deshacer <lote>` devuelve cada campo si sigue con el valor puesto. Usuarios siempre explícitos. Ver `despliegue.md` |
| Entrada de mantenimiento | `MantenimientoLocalFilter`: `/v1/admin/**` acepta, solo desde loopback dentro del contenedor, `X-Mantenimiento` = `SECRET` (comparación en tiempo constante). Así el script no necesita la contraseña de admin |
| Respeto a Open Library | `OpenLibraryAutomatico`: ~1 petición/s entre todos los hilos, caché de 24 h (un ensayo y su aplicación no preguntan dos veces), User-Agent genérico. «Buscar datos» a mano sigue con su freno por usuario |
| Revisión de la 0.7.2: deshacer y la fuente | `deshacer` devuelve `fuenteMetadatos` a su antes solo si sigue siendo la que puso el lote: si el usuario editó después (MANUAL), se queda MANUAL (si no, el taller podía volver a pisar su título) |
| Revisión de la 0.7.2: guardados a la vez | `CompletadorDeDatos.guardar` y `deshacer` releen la obra con `SELECT … FOR UPDATE` (`PESSIMISTIC_WRITE`) dentro de su transacción: un guardado de la ficha a la vez espera o se ve, no se pierde. La tarea de subida usa el mismo `guardar` |
| Revisión de la 0.7.2: sagas del nombre del archivo (ensayo en QA) | En QA, 44 de 52 libros de prueba (`qa-datos-D01.docx`, `D02`…, sin autor) salían como la saga «qa-datos-D». Ahora: sin autor no se deduce saga; el número tiene que ir separado del nombre (un código pegado como «D01» no es tomo); un «slug» con guiones, un nombre que acaba en letra suelta o con palabras de relleno (qa, test, documento, copia, scan…) no es saga; y «Nombre 2 - Título» sin palabra clave queda en sugerencia (MEDIA) salvo que haya dos o más del MISMO autor con ese nombre y números distintos (ALTA). Siguen seguros `#n`, «libro/tomo/vol. n», «(Saga X, #3)», «Libro n de la saga X» y romanos tras un nombre de dos palabras |

Pruebas: backend `util/DatosAutomaticos072Test` (30: umbrales, 20 títulos con y sin saga, grupos) e
`integracion/DatosAutomaticos072Test` (11, Open Library falso: solo huecos, portada fea sí y EPUB no, sugerencia que
se aplica o descarta, saga del nombre, ajuste apagado sin peticiones, Open Library caído, ensayo que no toca nada y
solo de los usuarios pedidos, aplicar un subconjunto, idempotencia, deshacer sin pisar lo editado después, avisos y
duplicados, seguridad: 403 sin ADMIN, 401 desde fuera de loopback, con otra clave o fuera de `/v1/admin`). Web
`DatosAutomaticos072.test.tsx` (5: aviso, revisar sin buscar, aplicar, descartar, ajuste y su vuelta atrás si falla).
Spec OpenAPI regenerada.

Pendiente o anotado: los libros de antes NO se completan solos (solo con el lote, con ensayo y el sí del dueño); el
umbral de 0,9 es conservador a propósito (más sugerencias que errores); los duplicados y los autores «Apellido,
Nombre» solo se avisan.

## 2026-12-15 — 0.7.2: taller y operación (rama `fix/072-taller-ops`)

Hallazgos de la QA de backend de la 0.7.2 (QA-01, 02, 03, 08 y 10). Lo que crecía sin control era el disco, no los
datos.

| Qué | Cómo |
| --- | --- |
| QA-01 Caché de frases de voz sin poda (3,0 GB y 226.000 archivos en producción) | Hilo `mantenimiento` del taller (`cola/mantenimiento.py`), 10 min después de arrancar y cada 24 h: borra de `cache-voz` las frases (`<sha1>.mp3/json`) sin usar en `TALLER_DIAS_CACHE_VOZ` (60) días y los `.tmp` de más de un día. Reutilizar una frase le pone la hora de ahora (`_marcar_uso`), así que lo que se sigue usando no se va. La caché va por texto, no por capítulo: no se puede saber de qué capítulo es una frase, y la edad sin uso es la regla segura (un capítulo ensamblado no vuelve a pedir sus frases; si se regenera, se sintetizan otra vez). Tope de 2 min por pasada; el log dice frases y MB borrados y lo que queda. Nunca `volumen.json`, audio, libros ni portadas |
| QA-02 Audio generado que nunca se borra (4,45 GB, 603 capítulos) | **Decisión: no se borra.** El dueño vuelve a escuchar y E: tiene más de 500 GB libres; borrar obligaría a regenerar con edge-tts. La misma pasada lo mide y lo deja en el log («audio generado N archivos, X MB») para vigilar el crecimiento |
| QA-03 Traceback al limpiar partes con dos hilos de voz a la vez | `limpiar_partes_viejas` ignora `FileNotFoundError` (otro hilo ya lo borró: es el estado buscado); los demás `OSError` siguen avisando |
| QA-08 Trabajos HECHO para siempre en la cola (755 filas) | La pasada purga los HECHO de más de `TALLER_DIAS_TRABAJOS_HECHOS` (90) días (`SQL_PURGAR_HECHOS`). Nunca PENDIENTE, EN_CURSO ni ERROR |
| QA-10 `vigia.log` y `respaldo.log` sin rotar | `RotarLog` en los dos scripts (copiados sueltos a `C:\srv\biblioteca-ah`, por eso no comparten fichero): a los 5 MB pasa a `.1`/`.2`/`.3`, se conservan 3. El vigía ya rotaba a 2 MB con una sola generación |

Pruebas: `tests/test_mantenimiento.py` (12): poda por edad, intocables (calibración, otros nombres, audio y libros),
temporales, tope de tiempo, marcar uso al reutilizar, medir sin borrar, pasada completa y sin base de datos, hilo con
retraso y repetición, SQL de la purga solo con HECHO, y limpieza concurrente sin aviso. `RotarLog` probado a mano en
PowerShell (3 generaciones). Taller en Windows: 520 pasan, los 4 fallos de plataforma de siempre; ruff y formato
limpios; mypy solo con los errores de `resource` conocidos.


## 2026-12-15 — 0.7.2: diseño, velocidad y limpieza (rama `release/0.7.2`)

Mejoras de la QA web de la 0.7.2 (secciones Diseño y Limpieza, W-01 resto, W-04 a W-07). Estilo de siempre: biblioteca
clásica, sin colores nuevos; la barra de baldas 0.5.6 no se toca.

| Qué | Cómo |
| --- | --- |
| W-01 (resto) La entrada vacía sin red | `logica/copiaEstanteria.ts`: la última estantería (colecciones, sin filtros) se guarda por usuario; sin red se enseña con la píldora «Sin conexión · mostrando lo último» (`AvisoSinRed`, tocar = reintentar) mientras `useCarga` reintenta. Se borra al cerrar sesión (`olvidarCopiasDeLaCuenta`) |
| W-04 Ficha larga en el teléfono | Por debajo de 600 px la portada baja a 120 px y título, autor, saga y progreso van a su lado; tablet y PC como antes. Sello, cinta y vuelo FLIP intactos |
| Píldoras del atril partidas | El pie va en dos renglones fijos («34 %» / «quedan 3 min»); desde 2 h, en horas redondas («quedan 33 h») |
| Catálogo en el teléfono | `columnasCatalogo`: 3 columnas a 390 px (antes 2), hasta 8 en el PC |
| W-05 y una sola voz en los errores | `mensajeConPista`: si el mensaje repite el título, se dice qué hacer; pista propia del lector. Mensaje genérico de `useCarga` reescrito |
| W-06 La demo no conocía las carpetas | Rutas `/carpetas/all`, `/carpetas/contenido` y las de escritura en el adaptador de la demo (carpeta «Casa») |
| W-07 Ruido de WebKit | `colorPortada` ya no deja una promesa rechazada al cortar la petición; `sonidos` rehace un `AudioContext` cerrado; `fallos.ts` trata como ruido «due to access control checks» y «Context is stopped». Los fallos de verdad siguen llegando al diario |
| Fuentes | Todo en WOFF2 desde `public/fuentes` (sin `@expo-google-fonts`): las de la interfaz recortadas a alfabetos latinos (`fuentes/ui`), Literata un solo archivo para interfaz y lector. El SW precarga solo interfaz + Literata; EB Garamond, Lora, Atkinson y OpenDyslexic se guardan al elegirlas (`FUENTES_A_DEMANDA`) |
| Carga diferida | Admin (4 pantallas), hoja de cálculo y estadísticas con `React.lazy`, en su propio trozo. `scripts/precarga.mjs` (Dockerfile y CI) escribe `precarga-app.json` y el SW guarda esos trozos al instalarse, para que abran sin red. CSP sin cambios (mismo origen) |
| Limpieza | Borrado lo que solo usaban las pruebas: `olvidarTodoSinConexion` (y `olvidarTodo`), `usarGestorSinConexion`, `confirmarBorrado`, `carpetaVacia`, `COLORES_DE_FAMILIA`, `esIdDeFrase`, `inicioFraseAnterior`, `pasoVecino`, `textoPieAtril` |

Medidas (export web, antes en `d981bdb` → después):

| | Antes | Después |
| --- | --- | --- |
| JS de arranque (`index`) | 2.020.354 B | 1.937.608 B (+ 71 KB en 6 trozos diferidos) |
| Fuentes en `dist` | 5,0 MB (TTF) | 1,29 MB (WOFF2) |
| Fuentes que el SW baja al instalar | ~2,0 MB (lector) + ~3,0 MB TTF de la interfaz al usar | 637 KB (interfaz + Literata) |
| `/libros/all` al recargar la entrada | 3 (4 al entrar, con la sincronización) | 3: sin cambio, ver pendiente |

Pruebas: `DisenoYLimpieza072.test.tsx` (copia por usuario y validación de forma, entrada sin red con la última
estantería y reintento al tocar, columnas, `mensajeConPista`, carpetas de la demo, ruido de WebKit), ficha compacta en
`FichaIndice040`, pie en horas en `entrada060`, precarga de fuentes en `swAuditoria`. Playwright (demo con la CSP del
export) en WebKit y Chromium a 390 y 1366, claro y oscuro: sin errores de página ni de CSP (antes 3 en WebKit), sin
desbordes nuevos; sin red → «mostrando lo último» → se recupera solo en los dos motores.

Pendiente o anotado: `/libros/all` sigue siendo 3 peticiones distintas (Leyendo, Por leer, Recientes) que no se pueden
juntar en el cliente sin cambiar lo que se ve; lo honesto es una ruta `/libros/entrada` en el backend (0.7.3). mp4box
no se difiere: lo usa el reproductor al primer toque y hacerlo asíncrono toca el motor de audio en una rama de release.

## 2026-12-15 — 0.7.3: sagas con Wikidata (rama `feat/073-sagas`)

El ensayo de la 0.7.2 en producción salió pobre: menos de la mitad de los libros con datos, casi todo ISBN de
ediciones cualquiera (algunas en otro idioma), muy pocas sagas, una de ellas falsa (la colección «Histórica» de una
editorial), y sagas a medias (un tomo con saga y sus hermanos del mismo autor sin nada). Contratos v1.15, Flyway V13
(aditiva). Nada se aplicó en producción.

| Qué | Cómo |
| --- | --- |
| Wikidata | `WikidataClient`, sin clave. Revisión en la QA de casa: la búsqueda por etiqueta en SPARQL se cortaba siempre por tiempo, así que va por la API de entidades: `wbsearchentities` del título (es/en; si no, el autor y sus obras con `haswbstatement:P50`, que encuentra «La Élite» por «The Elite»), `wbgetentities` de los candidatos (P31 obra escrita, nunca película o álbum; P50 por la etiqueta del autor; P179 y P1545 en la entidad de la obra) y de la serie (P527, o un SPARQL rápido por objeto con 6 s). ~1 petición/s, caché de 24 h (sin guardar fallos), User-Agent genérico. Caído: sin saga, el resto sigue |
| Límite de Wikimedia | Desde 2026 Wikimedia deja 10 peticiones/min a un User-Agent sin contacto y 200 con él. Sin `WIKIDATA_CONTACTO` se pregunta una vez cada 6,5 s; con él (URL o correo del dueño del servidor), una por segundo. 429/503 con `Retry-After`: se espera y se reintenta una vez. Se pregunta lo justo: español, luego inglés, luego por el autor |
| Orden | Saga: Wikidata → título/archivo/grupo (0.7.2) → Open Library. Si ya tenía saga y Wikidata dice la misma, solo el total |
| Total | `total_saga` (V13) y `EjemplarDTO.totalSaga`: «Libro 2 de 5 · Saga» en la ficha (`textoSaga`). Renombrar la saga a mano lo vacía |
| Colecciones | `ColeccionesEditoriales`: lista de nombres y prefijos («Colección…», «Biblioteca…», «Novela…»…) que nunca son saga, en Wikidata y en Open Library (también en «Buscar datos»). Una serie de Wikidata de autores distintos sin numerar tampoco |
| ISBN por idioma | `Idiomas.isbnSirve`: el idioma de la edición de Open Library (`languages`) tiene que ser el del libro, o español si el libro no lo dice; sin idioma en la edición, no hay ISBN (aviso en el informe). El ISBN del candidato es el de su edición |
| Coherencia | `CompletadorDeDatos.coherencia` (en el ensayo y al subir): las series encontradas se llevan a los libros del mismo usuario que son obras de ellas; los que ya son de esa saga reciben el total |
| Informe | Columnas «Saga (fuente)» y «Total» en `ops/informe-lote.py`; resumen con sagas por fuente |

Pruebas: backend `client/Sagas073ClientesTest` (6), `util/Sagas073Test` (37) e `integracion/DatosAutomaticos073Test`
(8, contra `WikidataFalso` y `OpenLibraryFalso`, sin internet: saga con número y total al subir, colección y serie de
autores distintos rechazadas, Wikidata caído, renombrar quita el total, ISBN por idioma, «Histórica» de Open Library,
coherencia entre hermanos con aplicar y deshacer, total que no se pone si la saga cambió entre ensayo y aplicar).
Web: `textoSaga` con total.

Pendiente o anotado: Wikidata solo conoce las obras con etiqueta o alias en español o inglés (muchos títulos en
español no están: entonces no hay saga, nunca una inventada). Hay que repetir el ensayo en producción y revisarlo
antes de aplicar.

## 2026-12-16 — 0.7.4 (texto perdido al convertir)

- **Causa**: `partir_capitulos_largos` troceaba el cuerpo original de un capítulo de más de 6.000 palabras. Si no se
  podía partir (todo el texto en un solo `<section>`, típico de ePubLibre) y ningún otro capítulo del libro se partía,
  el libro se quedaba con el cuerpo ya vaciado: capítulos enteros solo con su título (sin frases, sin voz, en blanco
  en el lector). Ahora se trocea una copia y, si no se puede partir, el capítulo queda intacto.
- **Láminas en SVG**: `<svg><image xlink:href/></svg>` se descartaba entero; ahora la imagen se conserva como `<img>`.
- **Libros ya convertidos**: reconvertir entero NO es seguro (el convertidor cambió desde noviembre: en 20 libros
  cambiaría el número de capítulos y en otros las frases, moviendo avance y citas). Se repararon solo los libros
  cuyo resultado nuevo coincide capítulo a capítulo y frase a frase con el anterior en todo lo que ya tenía texto,
  y que no tenían avance, notas ni audio. Los de otro usuario quedan pendientes de su visto bueno.

## 2026-12-16 — 0.7.4: repaso de datos en horas sin uso (rama `feat/074-repaso-datos`)

Pedido del dueño: que todo sea lo más automático posible y que, mientras no se use la app, los libros a los que les
falten datos se vayan completando solos, con ciclos de consulta controlados. Contratos v1.16, Flyway V14 (aditiva).
La versión no sube en esta rama.

| Qué | Cómo |
| --- | --- |
| Tarea | `TareaRepasoDatos` (cada 10 min, en su propio hilo para no frenar las demás tareas): libros que ya estaban, sin `datos_pendientes`, a los que les falta año, editorial, ISBN, sinopsis, géneros, autores, saga, total de la saga o portada automática. Mismo `CompletadorDeDatos` que al subir (planear → coherencia → aplicar) y mismas reglas: ALTA solo huecos, MEDIA sugerencia, lo escrito nunca se pisa, `MANUAL` se queda |
| Quién | Solo los ids de `DATOS_REPASO_USUARIOS` (vacío = apagado; hay un usuario cuyos datos no se tocan) y con «Completar datos solos» encendido |
| Cuándo | Dentro de `DATOS_REPASO_VENTANA` (01:00-06:00, America/Bogota) y si nadie usó la app en `DATOS_REPASO_SIN_USO_MINUTOS` (30). Señal de uso: `bah_lib_sesion.last_update` (latido cada minuto mientras se lee o se escucha), `bah_lib_progreso.last_update` y `bah_lib_diario.creado_en`, de cualquier usuario y con la hora del servidor. No se usa `bah_lib_cambio` ni `bah_lib_obra.last_update` porque el propio repaso los toca. Se vuelve a mirar antes de cada libro |
| Ciclos | `DATOS_REPASO_POR_VUELTA` (3) libros por vuelta, nunca repasados primero; cada obra como mucho una vez cada `DATOS_REPASO_DIAS` (30), haya encontrado algo o no (`datos_repasados_en`). Frenos de Open Library y Wikidata los de siempre (sin contacto en el User-Agent) |
| Fuente caída | Open Library (503) o Wikidata (nuevo contador `WikidataClient.fallos()`, porque lo público de Wikidata nunca lanza): el libro no se toca ni se marca y la vuelta para |
| Lo vaciado no vuelve | Un campo (o la portada) que un cambio automático ya puso alguna vez y hoy está vacío no se vuelve a poner: alguien lo vació a mano o lo deshizo. La sugerencia solo en el primer repaso (si se descartó, no vuelve cada mes) |
| Registro | `bah_lib_cambio_datos` con origen `REPASO` y un lote `APLICADO` por noche (`informe.origen = REPASO`): `ops/completar-biblioteca.sh lote <lote>` y `deshacer <lote>` como con el lote del admin |

Pruebas: `integracion/RepasoDeDatos074Test` (10, contra `OpenLibraryFalso` y `WikidataFalso`): rellena con origen
REPASO y su lote; fuera de la ventana (y ventana que cruza la medianoche); uso reciente de otro usuario lo frena;
solo la lista y con el ajuste encendido; límite por vuelta y no repetir antes de 30 días; Open Library caído y
Wikidata caído dejan el libro pendiente; lo escrito a mano no se pisa; lo vaciado no vuelve; deshacer el lote.

Pendiente o anotado: la lista de usuarios va por `.env` (sin pantalla); el lote de cada noche se encuentra en los logs
o con SQL (no hay listado de lotes). Las sugerencias descartadas antes del primer repaso pueden volver una vez.

## 2026-12-16 — 0.7.4 (audios de libros leídos)

Pedido del dueño: «debería eliminar los audios cuando marque el libro como leído, pero una regla de control por si
quedan rezagos me parece súper bien». El audio ocupa ~4,5 GB (`/datos/audio/<archivo>/<voz>/cap-NNN…`). La versión no
sube en esta rama; sin migraciones.

| Qué | Cómo |
| --- | --- |
| Dónde | En biblioteca-service (`TareaAudiosLeidos`, junto a `TareaLimpieza`), no en el taller: el audio va por ARCHIVO (compartido por sha256 entre los ejemplares de varios usuarios) y solo el back conoce ejemplares, estados, progreso y sesiones. El mantenimiento del taller sigue podando `cache-voz` y solo mide el audio |
| Cuándo se libera | Todos los ejemplares del archivo en LEIDO o ABANDONADO (los retirados ya no apuntan al archivo) y nada movido en `BIBLIOTECA_AUDIOS_LEIDOS_DIAS` (7, mínimo 1): cambio de estado, apertura, ejemplar, progreso, sesión ni audio generado; y sin voz PENDIENTE/EN_CURSO. «Programar» es eso: el cambio a Leído deja su fecha y la pasada diaria actúa al vencer la gracia; relectura (LEYENDO), «Para después», volver a escuchar el final u otro ejemplar escuchando lo anulan o aplazan, sin tabla de pendientes |
| Cómo | Transacción que bloquea los ejemplares del archivo, vuelve a comprobar y borra sus filas de `bah_lib_audio`; luego borra de `audio/<archivo>/` solo los ficheros anteriores a la pasada. Sin fila, `/audio/estado` encola el capítulo como en un libro nuevo y el taller lo regenera (un `regenerar` sin audio hace generación normal). `bah_lib_capitulo_voz` (preferencias) no se toca |
| Regla de control | En la misma pasada: carpetas `audio/<archivo>/<voz>/` de un archivo vivo sin filas de esa voz ni voz en cola, con más de 6 h (`biblioteca.limpieza.edad-minima-horas`); y un borrado a medias (filas fuera, ficheros dentro) se termina en la siguiente. Las de archivos inexistentes siguen siendo de `TareaLimpieza`. Idempotente; log por libro y total en MB |
| Seguridad | Nunca toca originales, normalizados, portadas ni otras tablas. Si la base no responde, la consulta falla antes de tocar el disco; si `/datos` no está montado, no hace nada |
| Interruptor | `BIBLIOTECA_AUDIOS_LEIDOS` = `activo` (por defecto) \| `ensayo` (solo log) \| `apagado`; `BIBLIOTECA_AUDIOS_LEIDOS_MS` (86400000). Ver `despliegue.md` |

Pruebas: `integracion/AudiosLeidos074Test` (14: un solo dueño tras la gracia y nada más; ABANDONADO sí y sin
empezar/por leer no; idempotencia; borrado a medias; lo escrito durante la pasada se queda; archivo compartido con
otro en LEYENDO o PARA_DESPUES no y retirado sí; relectura antes de la gracia; volver a escuchar aplaza; audio
reciente o voz en cola aplazan; relectura después: PENDIENTE, encola y vuelve a LISTO; voces huérfanas; ensayo,
apagado, gracia mínima, /datos sin montar) y `service/impl/AudiosLeidos074UnitariaTest` (4: base caída no borra nada,
apagado, modo, borrado por fecha).

## 2026-12-16 — 0.7.4 (optimización web)

Los dos pendientes de la QA web de la 0.7.2 y lo que se midió al buscar más. Contratos v1.16 (aditivo: una ruta
nueva). La versión de la app no cambia en esta rama. Nada de diseño visual.

| Qué | Cómo |
| --- | --- |
| Entrada en una petición | Medido con jest (demo, contando `api.post`): las «3 × `/libros/all`» no eran repetidas sino tres consultas distintas (Leyendo, Por leer, Recién llegados), más `/estantes/all` y, **en cascada**, un `/estantes/{id}/libros` por estante. Deduplicar en el cliente no ganaba nada. `POST /v1/libros/entrada` (`EntradaDTO`) devuelve exactamente esas páginas y los estantes con sus libros; la estantería (colecciones sin filtros) la usa. Con filtros o agrupando por género/autor, como antes. Servidor sin la ruta (404/405): se vuelve a lo de antes y se recuerda en la sesión; otro fallo (sin red) sigue a `useCarga` y a la última estantería guardada. La marca `deCopia` del service worker vale para «Leyendo» (no se borran copias con una lista vieja) y el SW guarda `/libros/entrada` como lectura |
| mp4box diferido | `utils/cinta.ts` ya no lo importa: `cargarMp4box()` hace `import('mp4box')` (aislado en `utils/importarMp4box.ts`, que Jest sustituye por un `require` en `jest.setup.js`). `crearCinta` lo adelanta en cuanto sabe que habrá cinta (solo iPhone/iPad, o `bah.cinta=1`), y cada descarga lo pide a la vez que el audio. Si el trozo no se puede bajar, es fallo de RED (se reintenta; la cinta no se apaga) y se vuelve a pedir. El resto de navegadores no lo baja nunca |
| Demo diferida | El adaptador y los libros de la demostración (~31 KB) iban en el JS de producción: ahora `api.ts` los importa solo con `EXPO_PUBLIC_MOCK=1` |
| Otras pantallas | Catálogo (`/libros/all` + `/libros/facetas`) y ficha (`/libros/get` + sugerencia) sin peticiones repetidas. La cita del día pide `/libros/all` con notas una vez al día (guardada): se deja |

Medidas (export web de producción; antes = `origin/main` en `10e189c`):

| | Antes | Después |
| --- | --- | --- |
| JS de arranque (`index`) | 1.938.330 B (540.092 B gzip) | 1.707.967 B (484.391 B gzip): −230 KB, −11,9 % |
| JS total en `dist` | 2.024.467 B (9 trozos) | 2.026.310 B (11 trozos: + `mp4box` 200.892 B, + `adaptador` 31.314 B) |
| Peticiones al abrir la estantería | 3 × `/libros/all` + `/estantes/all` + N × `/estantes/{id}/libros` (en cascada) | 1 (`/libros/entrada`) |

`scripts/precarga.mjs` ya lista todos los `.js` del export: `precarga-app.json` trae los 11 trozos (el SW guarda
`mp4box` y `adaptador` al instalarse; sin red, la cinta y la demo abren igual).

Pruebas: web `OptimizacionWeb074.test.tsx` (5: una sola petición con una colección, servidor sin la ruta y que no se
vuelve a preguntar, sin red no es «servidor viejo», `deCopia` no sincroniza, estrategia del SW); la batería de la cinta
(`cintaAdversarial`) pasa con mp4box cargado por `cargarMp4box`. Backend `integracion/Entrada074Test` (3: lo mismo
que `/libros/all` y `/estantes/*` campo a campo, cada usuario lo suyo y FAVORITOS creado, 401 sin token); spec
OpenAPI regenerada. Chromium (Playwright, build de demo con la CSP de `serve.json`): `adaptador` se baja al primer
uso de la API y la estantería se pinta; `mp4box` solo con la cinta forzada al abrir el reproductor; sin errores de
página ni de CSP. Totales: jest 1365 de 1367 (las 2 que fallan, `api.test` y `servicios.test`, esperan la URL por
defecto `localhost:9920` y fallan igual en `main` con `EXPO_PUBLIC_API_URL=http://localhost:1`); `mvn -B verify` 542.

Pendiente o anotado: falta ver en el iPhone (Safari) que el primer ▶ con la cinta suena como antes (en WebKit no se
pudo probar aquí; el mecanismo de carga es el mismo de las pantallas diferidas de la 0.7.2, que ya van en producción).
Desplegar backend y web juntos; si la web llega antes, funciona con las peticiones de antes.
