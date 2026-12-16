# Contratos entre componentes — La Biblioteca AH

> Fuente de verdad técnica compartida por `backend/`, `taller/` y `frontend/`.
> Cualquier cambio aquí se anota en `seguimiento/bitacora.md`. **Versión 1.16 — 2026-12-16 (La Biblioteca AH 0.7.4).**

## Cambios

<<<<<<< HEAD
### v1.16 — 2026-12-16 (0.7.4: repaso de datos en horas sin uso; aditivo)
Flyway **V14** (aditiva, sin relleno): `bah_lib_obra.datos_repasados_en` (timestamptz, null = nunca repasada). Sin
endpoints nuevos ni cambios en los DTO.
- **`TareaRepasoDatos`**: completa poco a poco los libros que YA estaban (tipo LIBRO, convertidos, sin
  `datos_pendientes`) a los que les falta algo que el completado sabe buscar (año, editorial, ISBN, sinopsis,
  géneros, autores, saga, total de la saga, o portada automática), con el MISMO `CompletadorDeDatos` que al subir
  (planear → coherencia → aplicar; ALTA rellena solo huecos, MEDIA deja sugerencia; lo escrito nunca se pisa; la
  fuente `MANUAL` se queda).
- **Solo si**: el usuario está en `DATOS_REPASO_USUARIOS` (ids separados por comas; **vacío = apagado**) y tiene
  «Completar datos solos» encendido; la hora de `America/Bogota` está en `DATOS_REPASO_VENTANA` (`01:00-06:00`; puede
  cruzar la medianoche; iguales = todo el día); y **nadie usó la app** en `DATOS_REPASO_SIN_USO_MINUTOS` (30): ni
  latidos de lectura o escucha (`bah_lib_sesion.last_update`), ni progreso (`bah_lib_progreso.last_update`), ni
  eventos del reproductor (`bah_lib_diario.creado_en`), de cualquier usuario y con la hora del servidor. Se vuelve a
  mirar antes de cada libro.
- **Ciclos**: una vuelta cada 10 min en su propio hilo, `DATOS_REPASO_POR_VUELTA` (3) libros por vuelta, primero los
  nunca repasados; cada obra como mucho una vez cada `DATOS_REPASO_DIAS` (30) aunque no se encuentre nada. Los
  frenos de Open Library (~1/s) y Wikidata (una cada 6,5 s sin contacto) son los de siempre. Si Open Library o
  Wikidata no responden (`WikidataClient.fallos()` sube), el libro no se toca ni se marca y la vuelta para.
- **Además del resto de reglas**: un campo (o la portada) que algún cambio automático ya puso y hoy está vacío no se
  vuelve a poner (alguien lo vació o lo deshizo); la sugerencia solo se deja en el primer repaso de cada libro.
- **Registro y deshacer**: `bah_lib_cambio_datos.origen = 'REPASO'` y un lote por noche en `bah_lib_lote_datos`
  (`pedido_por` 0, estado `APLICADO`, `informe {origen: 'REPASO', noche: 'AAAA-MM-DD', ventana}`; `total` = libros con
  algo, `hechos` = con cambios). `ops/completar-biblioteca.sh lote|deshacer <lote>` funcionan igual que con un lote
  del admin.
=======
### v1.16 — 2026-12-16 (0.7.4: la entrada en una petición; aditivo)
- **`POST /v1/libros/entrada`** (sin cuerpo) → `EntradaDTO` `{leyendo, porLeer, recientes, estantes}`: lo que pinta la
  entrada de la web (estantería por colecciones, sin filtros) en UNA respuesta. Cada página es exactamente la de
  `/libros/all` con `LEYENDO`+`ULTIMO_ABIERTO` (0, 20), `POR_LEER`+`RECIENTES` (0, 24) y `TODO`+`RECIENTES` (0, 48);
  `estantes` es `/estantes/all` (FAVORITOS primero; se crea la primera vez, como allí) con
  `[{estante: EstanteDTO, libros: EjemplarDTO[]}]` (los de `/estantes/{id}/libros`, en su orden). Solo lo del token.
  Las rutas de siempre no cambian. La web la usa al abrir la estantería y, si el servidor responde 404/405 (anterior
  a la 0.7.4), vuelve a las peticiones de antes. El service worker la guarda como lectura (copia sin red, `deCopia`).
>>>>>>> origin/perf/074-web

### v1.15 — 2026-12-15 (0.7.3: sagas con Wikidata; aditivo)
Flyway **V13** (aditiva, sin relleno): `bah_lib_obra.total_saga` (integer, null = no se sabe).
- **`EjemplarDTO.totalSaga`** (number | null): cuántos libros numerados tiene la saga según Wikidata (las precuelas
  «0,5» no cuentan). La ficha dice «Libro 2 de 5 · Saga». Guardar la ficha con OTRO nombre de saga (o sin saga) lo
  vacía; no se edita a mano.
- **Sagas desde Wikidata** (API de entidades de `www.wikidata.org`, sin clave; `WIKIDATA_URL`,
  `WIKIDATA_SPARQL_URL`, `WIKIDATA_HABILITADO`): `wbsearchentities` del título (es y en; si no sale, el autor y sus
  obras con `haswbstatement:P50`) y `wbgetentities` de los candidatos. Tiene que ser una obra escrita (P31: obra
  literaria, novela, libro…; nunca película, álbum ni edición), del MISMO autor (P50) y con título casi igual
  (≥ 0,9, etiquetas y alias es/en). Las partes de la serie salen de P527 o, si no las dice, de un SPARQL rápido por
  objeto (6 s). Freno: Wikimedia deja 10 peticiones/min a un User-Agent sin contacto (una cada 6,5 s) y 200 con
  `WIKIDATA_CONTACTO` (una por segundo); 429/503 con `Retry-After` se respeta y se reintenta una vez. De ahí salen la saga («parte de la serie», P179; nombre en español si existe, si no en
  inglés), el número («número en la serie», P1545) y el total. Wikidata manda sobre el título y Open Library. Si ya
  tenía saga y Wikidata dice la misma, solo se añade el total. ~1 petición/s, caché de 24 h (los fallos no se
  guardan), User-Agent genérico; solo viaja el título del libro o el nombre de la saga. Caído: no hay saga, nada falla.
- **No son saga**: una colección editorial («Histórica», «Booket», «Bestseller», «Debolsillo», «Planeta»,
  «Colección…», «Biblioteca…», «Serie negra», «Novela…»…), ni en Wikidata ni en la «serie» de una edición de Open
  Library (tampoco en «Buscar datos»); ni una serie de Wikidata con obras de autores distintos sin numerar.
- **ISBN solo de la edición en el idioma del libro**: en el completado automático el ISBN de Open Library se pone solo
  si la edición elegida dice su idioma y es el del libro (en español si el libro no lo dice). Si no, aviso en el
  informe. El ISBN de un candidato es ahora el de SU edición (antes, el de cualquier edición de la búsqueda).
- **Coherencia (lote)**: tras el ensayo, las series de Wikidata que salen de los planes (por su id, o buscando por
  nombre la saga del título, de Open Library o del archivo) se llevan a los libros del MISMO usuario que sean obras
  de esa serie (título casi igual y mismo autor) y aún no tengan saga; los que ya son de esa saga reciben el total.
- **Informe del ensayo**: cada plan trae `sagaFuente` (WIKIDATA · OPEN_LIBRARY · TITULO, u OPF · MANUAL si ya la
  tenía), `sagaNombre`, `totalSaga` y `sagaId` (Q de Wikidata); `rellenar` puede llevar `totalSaga`; el resumen trae
  `sagas: {FUENTE: n}`. Al aplicar, el total solo se pone si el libro sigue en esa saga; deshacer también lo devuelve.

### v1.14 — 2026-12-15 (0.7.2: datos automáticos; aditivo)
Flyway **V12** (aditiva, sin relleno: al desplegar ningún libro cambia). `bah_lib_obra.datos_pendientes` (boolean,
false; solo lo ponen a true los libros que se SUBEN desde ahora) y cuatro tablas de apoyo: `bah_lib_ajuste`
(`completar_datos` por usuario), `bah_lib_sugerencia_datos` (una por ejemplar, borra en cascada), `bah_lib_lote_datos`
(lotes del admin con su informe JSON) y `bah_lib_cambio_datos` (cada cambio automático con su `antes` y `despues`,
para deshacer).
- **Al subir un libro** (tipo LIBRO, ya convertido y con los metadatos del archivo aplicados) `TareaCompletarDatos`
  (cada minuto, 5 libros por vuelta) busca lo que le falta. Solo **rellena huecos**: año, editorial, ISBN, sinopsis,
  géneros, autores, subtítulo, saga y número; lo escrito (a mano o del archivo) nunca se pisa. Fuente `OPEN_LIBRARY`
  salvo que fuera `MANUAL`. Confianza **ALTA** (se aplica sola): por ISBN con título parecido (≥ 0,5), o mismo autor
  (apellidos y nombres en común) y título sin subtítulo casi igual (≥ 0,9, Levenshtein normalizado sin tildes ni
  artículo inicial). **MEDIA** (0,7–0,9 con el mismo autor, o ISBN con otro título): no toca nada y deja una
  **sugerencia**. Autor distinto: nada. Open Library caído: el libro sigue pendiente.
- **Saga sin Open Library**: del título o del nombre del archivo («Saga X 2 - Título», «Título (Saga X, #3)»,
  «Libro 2 de la saga X», romanos en mayúscula) y de los libros del mismo autor con el mismo nombre y números
  distintos. ALTA se aplica; MEDIA va a la sugerencia.
- **Portada automática** (la primera página de un PDF, o la tapa genérica de un libro sin portada; nunca la de un
  EPUB con portada ni una portada propia): con confianza ALTA y portada en Open Library, pasa a portada propia.
- **Freno**: lo automático hace como mucho ~1 petición por segundo a Open Library entre todos
  (`biblioteca.open-library.pausa-automatica-ms`), con caché de 24 h; User-Agent genérico, solo viaja ISBN o título y
  autor. Se apaga entero con `BIBLIOTECA_DATOS_AUTO=false`.
- **Nuevos**: `POST /v1/libros/datos/sugerencia/{ejemplarId}` → `SugerenciaDatosDTO {motivo, confianza: 'MEDIA',
  candidato: CandidatoDatosDTO}` o `null`; `/datos/descartar/{ejemplarId}` (sin sugerencia → 102
  `sugerenciaNoEncontrada`); `/datos/ajuste` y `/datos/ajuste/save {completarDatos}` → `{completarDatos}` (por
  defecto true). Aplicar con `/datos/aplicar` quita la sugerencia.
- **«Completar biblioteca» (ADMIN)**: `POST /v1/admin/datos/ensayar {usuarios: long[] (1–20, obligatorios),
  ejemplares?: uuid[]}` → `LoteDatosDTO {id, estado, usuarios, total, hechos, informe, error, creado, actualizado}`;
  en segundo plano, estado ENSAYANDO → ENSAYO; **no cambia nada**: el informe trae por libro lo que rellenaría, la
  confianza, la fuente, si cambiaría la portada, la sugerencia y avisos (autores «Apellido, Nombre»), y la lista de
  posibles duplicados. `/admin/datos/lote/{id}` lo consulta. `/admin/datos/aplicar {lote, ejemplares?}` aplica
  EXACTAMENTE ese informe (o los libros dados), solo en los huecos que sigan vacíos (APLICANDO → APLICADO).
  `/admin/datos/deshacer/{id}` devuelve cada campo a su antes SI sigue con el valor puesto (lo cambiado después se
  queda) y quita la portada si sigue siendo la puesta (DESHECHO). Estado equivocado → 120 `loteDeDatosEstado`; otro
  lote en marcha → 101 `loteDeDatosEnCurso`; no existe → 102. Un lote cortado por un reinicio pasa a ERROR (y se
  puede deshacer lo que llegó a aplicar).
- **Mantenimiento local**: `/v1/admin/**` también acepta, SOLO desde 127.0.0.1/::1 (dentro del contenedor), la
  cabecera `X-Mantenimiento` igual al `SECRET` del servicio (usuario 0). Desde fuera la dirección nunca es loopback.

### v1.13 — 2026-12-14 (0.7.0: completar datos de los libros y sagas; aditivo)
Flyway **V11** (aditiva, sin relleno de datos): `bah_lib_obra.saga` (varchar 300), `numero_saga` (numeric 6,2) y
`portada_propia` (boolean, por defecto false). La obra es UNA POR EJEMPLAR: nada de esto toca el libro de otro usuario.
- **`EjemplarDTO.saga`, `numeroSaga`** (decimal: 1.5 vale) y **`portadaPropia`**. `/libros/save` acepta además
  `saga`, `numeroSaga` (0–9999.99, dos decimales) e `isbn` (10 o 13 cifras, se guarda sin guiones; otro → 120
  `isbnInvalido`), con la semántica de siempre (ausente = no tocar, `null` = vaciar). Vaciar la saga vacía el número.
- **`FiltroLibrosDTO.sagas`** (≤ 50, sin distinguir mayúsculas), **orden `SAGA`** (saga, número, título; lo que no es
  de una saga al final) y **`FacetasDTO.sagas`** (`[{nombre, n}]`, agrupadas sin mayúsculas, por nombre).
- **POST `/v1/libros/datos/buscar/{ejemplarId}`** → `[CandidatoDatosDTO]` (0–3). Pregunta a Open Library por el ISBN
  y, si no da nada, por título + primer autor. SOLO viajan esos datos. No guarda nada. 503
  `datosExternosNoDisponibles` si Open Library no responde (3 s conexión, 8 s lectura); 429
  `demasiadasBusquedasDeDatos` pasado el freno por usuario (`OPEN_LIBRARY_BUSQUEDAS_POR_HORA`, 60); 120
  `busquedaSinDatos` sin título ni ISBN; 102 si el libro no es tuyo.
- **`CandidatoDatosDTO`** `{clave, titulo, subtitulo, autores, anio, editorial, isbn, sinopsis, generos, saga,
  numeroSaga, portadaId, portadaMiniatura}`: `generos` ya pasados por el clasificador de materias; `portadaMiniatura`
  = `data:image/jpeg;base64,…` (la web nunca carga imágenes de fuera, CSP).
- **POST `/v1/libros/datos/aplicar`** `{datos: {id, …solo lo elegido, como /save}, portadaId?}` → `EjemplarDTO`. Con
  `portadaId` el servidor descarga la portada ANTES de guardar (si no llega o no es JPEG → 503 `portadaNoDisponible` y
  no se guarda nada) y la deja en `/datos/portadas/{obraId}.jpg`. `fuenteMetadatos` = `OPEN_LIBRARY`. Nada elegido →
  120 `aplicarSinCambios`. Retirar un deseo o registro borra su portada; cumplir un deseo se la pasa al libro.
- **GET `/v1/portadas/{ejemplarId}.jpg`** (`?t=`): la portada propia; 404 si no tiene o no es tuyo. Manda sobre
  `/archivos/{archivoId}/portada.jpg` cuando `portadaPropia` es true.
- **Revisión de la 0.7.1** (aditivo): `EjemplarDTO.portadaVersion` (ms de escritura de la portada propia, `null` si no
  tiene); la web la añade como `?v=` a `/portadas/{ejemplarId}.jpg` para que una portada nueva no salga de caché.
  `/libros/save` no valida el `isbn` si es el mismo que ya tenía la obra (uno antiguo de un deseo de texto libre no
  impide guardar); `/libros/deseo` valida y normaliza el `isbn` como `/save` (otro → 120 `isbnInvalido`). Aplicar
  con `portadaId` también gasta del freno (429). Una búsqueda tiene un plazo total de 20 s: pasado, los candidatos
  van sin los datos extra de su obra o edición y sin miniatura. La portada se lee con tope de 5 MB y las
  redirecciones solo se siguen hacia Open Library y archive.org (como mucho 3). El fichero de la portada se pone en
  su sitio después de confirmar la base (cumplir un deseo también).
- **Taller**: `estructura.json` lleva `saga` y `numeroSaga` (texto: "2", "1.5") si el OPF los trae
  (`belongs-to-collection` de EPUB 3 con `group-position`, o `calibre:series` / `calibre:series_index`). Al leer los
  metadatos, biblioteca-service los copia a la obra solo si la fuente no es `MANUAL` (como el resto de datos).

### v1.12 — 2026-12-12 (0.6.0: «Tus lecturas» de inicio a fin; aditivo)
Sin Flyway nuevo: la columna `fecha_inicio` existe desde V1.
- **`EjemplarDTO.fechaInicio`** (ISO|null): cuándo se empezó el libro (la primera vez que pasó a `LEYENDO`). Sale en
  la ficha y en todas las listas (`/libros/all`, estantes, carpetas). `null` = no se sabe (apuntado como leído sin
  pasar por `LEYENDO`, o un `/registro`). La web cuenta cada leído de su inicio a su fin y lo agrupa por rangos
  (este mes, este año, años anteriores, todo) con `/libros/all` `LEIDOS`/`TERMINADO` y `/sesiones/resumen`.
- **Releer**: pasar de `LEIDO` a `LEYENDO` pone `fechaInicio` = ahora (la lectura nueva empieza hoy), salvo si se
  MARCÓ leído hace menos de 1 día (`estado_cambiado_en`, no `fechaFin`: la red de seguridad y los `/registro` ponen
  fines antiguos): es deshacer un «Leído» puesto sin querer y el inicio de verdad se queda. Pasado ese día, sacarlo de
  `LEIDO` a un estado sin empezar (`POR_LEER`, `PARA_DESPUES`, sin estado) pone `fechaInicio` = null: la próxima
  lectura apunta su propio inicio. El resto de BI-27 (limpia `fechaFin`) no cambia.

### v1.11 — 2026-12-11 (0.5.5: «Para después» y una pestaña por cada estado; todo aditivo)
Sin Flyway nuevo (sin DDL ni cambio de datos): el valor nuevo cabe en el `varchar(20)` de `estado`, que no tiene CHECK.
- **`PARA_DESPUES`** (nuevo valor de `estado`): pendientes de menor interés, aparte de `POR_LEER` (lo que sí se va a
  leer pronto). Se elige en `/save` (la ficha), `/lote` (elección múltiple y «para todo el lote» al subir) y
  `/registro`. Cuenta como **sin empezar**, igual que `POR_LEER` y `SIN_ESTADO`: C10.1 (el primer avance de verdad
  lo pasa a `LEYENDO`, sin mover `estado_cambiado_en`), BI-27 (de `LEIDO` a `PARA_DESPUES` limpia `fechaFin`) y la
  red de seguridad de `/terminados`. Nunca se predescarga y **no** tiene balda en la entrada (solo `POR_LEER` la
  tiene): se ve con su pestaña. La web, como con «Por leer», lo quita (vuelve a `SIN_ESTADO`) al tocarlo otra vez
  en la ficha. Los `POR_LEER` existentes no se tocan: pasarlos a `PARA_DESPUES` es una tarea aparte del dueño.
- **`FiltroLibrosDTO.pestana`** suma `PARA_DESPUES`, `ABANDONADOS` (estado `ABANDONADO`) y `SIN_ESTADO`: como
  `LEYENDO`/`POR_LEER`/`LEIDOS`, **solo `tipo LIBRO`** (un documento o un deseo sin estado no sale en `SIN_ESTADO`).
  Con ellas, cada estado de lectura tiene su pestaña. Se combinan con el resto de filtros y con `/facetas` igual que
  las demás.
- **`FacetasDTO.pestanas`** trae también la cuenta de las tres nuevas (10 entradas, en el orden del enum: las de
  antes primero). En la web, las tres nuevas solo se pintan si tienen algún libro o están abiertas.

### v1.10 — 2026-12-11 (0.5.4: «Por leer» de verdad, cambios en lote y red de seguridad de los terminados; todo aditivo)
Flyway **V10** (una columna nueva, nula): `bah_lib_ejemplar.estado_cambiado_en timestamptz` = cuándo se cambió el
estado **a mano** por última vez (null en los datos viejos). Sin RLS nueva (misma tabla, aislada por `usuario_id`).
- **`SIN_ESTADO`** (nuevo valor de `estado`, cabe en el `varchar(20)`): es el estado con el que llega todo libro
  subido y todo deseo. Hasta la 0.5.3 llegaban como `POR_LEER`, así que «Por leer» era «todo lo no empezado».
  Ahora `POR_LEER` es **una elección** de la persona (su balda en la entrada, su pestaña, sin copia sin conexión) y
  `SIN_ESTADO` es «recién llegado». Los `POR_LEER` existentes **no se tocan** (no hay forma de distinguir los elegidos
  de los que llegaron así); se limpian a mano con la elección múltiple. La pestaña `POR_LEER` muestra solo `POR_LEER`;
  `TODO` incluye todo. En `/save` y `/lote` se puede volver a `SIN_ESTADO` («quitar de Por leer»).
- **C10.1 actualizado**: el auto-paso a `LEYENDO` vale desde `SIN_ESTADO` o `POR_LEER` (igual regla de «avanza») y
  **no** cuenta como cambio a mano (`estado_cambiado_en` no se mueve). `LEIDO` y `ABANDONADO` siguen sin cambiar nunca
  por progreso: un progreso tardío (otro dispositivo, reintento) no devuelve un leído a «Leyendo».
- **`POST /v1/libros/lote`** `LoteLibrosDTO {ids: uuid[] (1..200, repetidos se ignoran), estado?, etiquetas?: string[]
  (≤ 50, cada una ≤ 50; se **añaden** a las del libro sin repetir sin distinguir mayúsculas, tope 50 por libro),
  estantes?: uuid[] (≤ 20, colecciones propias)}` → `[EjemplarDTO]`. Al menos uno de los tres (si no, 120
  `loteSinCambios`). **Todo o nada**: un id ajeno o inexistente, o una colección ajena → 102 y no se cambia nada. El
  estado solo se aplica a `LIBRO` (documentos y deseos lo conservan); con `LEIDO` cuenta una lectura y pone
  `fechaFin` como `/save`.
- **`POST /v1/libros/terminados`** (sin cuerpo) → `[EjemplarDTO]` marcados. Red de seguridad idempotente: pasa a
  `LEIDO` los `LIBRO` del usuario en `LEYENDO`/`POR_LEER`/`SIN_ESTADO` cuyo progreso es ≥ **98,5 %** y se guardó
  **después** del último cambio de estado a mano (si lo pasaste a «Leyendo» para releer, no se vuelve a marcar con el
  progreso viejo). `fechaFin` = `actualizadoEn` de ese progreso. La web la llama al abrir la app y al volver a ella
  (como mucho cada 10 min) y reintenta lo pendiente de «fin del libro» guardado en el dispositivo.
- **`FacetasDTO.pestanas: [{nombre: Pestana, n}]`**: cuántos hay en cada pestaña (una sola consulta), para los chips
  del catálogo.
### Nota 2026-12-11 (rama `magia-ui`; sin cambios de API ni de base de datos)
La web empieza a depender de dos cosas que ya existían (ver `documentación/magia-ui.md`):
- **C4 `GET /v1/sesiones/resumen`** con `desde` = 1 de enero del año en curso (hora de la casa) y `hasta` = hoy, para
  «Tu año hasta hoy»: cuenta con el tope de **366 días** (`SesionServiceImpl.DIAS_MAXIMOS`). No bajarlo sin avisar.
- **`POST /v1/libros/all` con `pestana: LEIDOS` y `orden: TERMINADO`** y su `fechaFin` para contar los libros terminados en el año (la meta
  anual). La meta vive en el dispositivo (`@biblioteca_ah_meta_anual`), no en el servidor.

### v1.9 — 2026-11-25 (0.5.0: diario del reproductor, «Leyendo» manda, libros solo registro; todo aditivo)
Contratos C9, C10.1, C10.2 y C11 de `contratos-0.5.0.md`. Flyway **V8** (solo una tabla nueva y sus índices):
`bah_lib_diario(id uuid, usuario_id bigint, ejemplar_id uuid null, cuando timestamptz, tipo varchar(40), capitulo int
null, posicion double null, detalle varchar(500) null, contexto jsonb null, creado_en timestamptz default now())` con
índices `(usuario_id, cuando)` y `(creado_en)`. Como el resto de tablas del usuario, **sin RLS**: el aislamiento es la
columna `usuario_id`, que pone el servicio con el usuario del token. `ejemplar_id` sin clave foránea a propósito
(telemetría: un libro borrado no arrastra ni bloquea su diario, que se va solo a los 30 días).
- **C9 `POST /v1/diario`** (autenticado, cualquier rol; el gateway lo enruta por el localizador de Eureka como el resto
  de `/BIBLIOTECA-SERVICE/biblioteca/**`, sin cambios en gateway-service). Cuerpo
  `{"eventos": [{cuando, tipo, ejemplarId?, capitulo?, posicion?, detalle?, contexto?}]}` → `{guardados: n}`.
  Límites (fuera de ellos **120** y no se guarda **nada** del lote): 1..50 eventos (`datosInvalidos` «eventos debe traer
  entre 1 y 50 elementos»); `cuando` y `tipo` obligatorios; `tipo` ≤ 40 de `[a-z0-9-]`; `capitulo` 0..99 999;
  `posicion` 0..10 000 000; `detalle` ≤ 500; `contexto` objeto **plano** (valores texto, número, booleano o null) de
  ≤ 2048 bytes en JSON con `ua` ≤ 200 (`diarioContextoInvalido`, con la posición del evento en el lote). Un
  `ejemplarId` ajeno o inexistente se guarda como `null` (no es error). Tope **600 eventos por usuario y hora**
  (`biblioteca.diario.eventos-por-hora`, en memoria): lo que no cabe se descarta en silencio, respuesta `correct=true`
  con `guardados` = los guardados de verdad (puede ser 0). Cada evento deja en el log
  `INFO diario usuario=… tipo=… cap=… pos=… detalle=…` (saltos de línea del detalle cambiados por espacios). Retención:
  `TareaDiario` borra cada día (`biblioteca.tareas.diario-ms`) lo **creado** (`creado_en`, hora del servidor) hace más
  de 30 días (`biblioteca.diario.dias`). Nota: «400» en `contratos-0.5.0.md` se lee con la convención de la casa:
  **HTTP 200** con `ResultDTO{correct:false, errorCode:120}`; solo la falta de sesión es HTTP 401.
- **C10.1 Auto-paso a LEYENDO** (`/v1/progreso/save`): un `POR_LEER` pasa a `LEYENDO` solo si el progreso **avanza**:
  sin progreso previo, si `capitulo > 0` o `porcentaje > 0`; con progreso previo, si el capítulo cambia o el
  `porcentaje` sube más de 0,001. Guardar el mismo punto (abrir la ficha o el lector) ya no lo mete en «Leyendo».
  `LEIDO` y `ABANDONADO` nunca cambian solos. El progreso se guarda igual en todos los casos.
- **C10.2 `PrepararLibroDTO.desdeCapitulo`** (Integer opcional, 0..99 999; negativo o no entero → 120): se encola de
  ese capítulo al final y después los anteriores (del primero en adelante); sin él, desde el `capitulo` del progreso del
  usuario (0 si no hay). Los capítulos de ese libro y voz que ya esperaban con prioridad 40 (de una preparación
  anterior) se **recolocan** en el orden nuevo; los `LISTO`/`ERROR` no cuentan y lo pedido para escuchar (prioridad
  10/20) sigue delante. **Orden en la cola** (verificado en `taller/app/cola/repositorio.py`, `SQL_TOMAR`): el taller
  toma `ORDER BY prioridad, creado`. Como `creado` era `DEFAULT now()` —la hora de **inicio de la transacción** en
  PostgreSQL— todos los trabajos encolados en una misma petición empataban y salían en un orden cualquiera. Ahora
  biblioteca-service escribe `creado = now() + orden ms` (1 ms por posición) al encolar y al recolocar: a igual
  prioridad el orden de encolado se respeta, sin tocar el taller ni el esquema. (Que `creado` quede hasta unos cientos
  de ms en el futuro no afecta a nada: el vigía de la cola urgente mira `prioridad <= 10` y minutos.)
- **C11 Libros «solo registro»**: `POST /v1/libros/registro` `{titulo, autores?, estado?, fechaFin?, calificacion?,
  nota?}` → `EjemplarDTO`. Modelo: el mismo que el deseo (ejemplar sin archivo), pero **`tipo = LIBRO`**: sale en
  TODO, LEYENDO, POR_LEER, LEIDOS y FAVORITOS, en la búsqueda, en las facetas (autores, años…; no en `formatos`, que es
  del archivo) y en sesiones/estadísticas; un filtro por `formatos` lo excluye. `estado` por defecto `LEIDO` (también
  `POR_LEER`, `LEYENDO`, `ABANDONADO`); con `LEIDO` cuenta una lectura y `fechaFin` es la enviada o **null** (no se
  inventa «hoy» para algo leído hace años); `fechaFin` solo con `LEIDO` y no más de 1 día en el futuro (120
  `fechaFinInvalida`). `calificacion` como en `/save` (0,5..5 en medias). Obra `fuenteMetadatos = MANUAL`.
  `EjemplarDTO.sinArchivo: boolean` (true en deseos y libros solo registro). Todo lo que necesita el archivo responde
  **120 `libroSoloRegistro`** («Este libro no tiene archivo: es solo registro.»), nunca 500: `/audio/estado`,
  `/voz/preparar-libro` (POST y GET), capítulos en voz (PUT ambos), pronunciación (GET y PUT) y `/traducir/capitulo`;
  un deseo sigue dando `libroSinArchivo`. Lector, portada, original, frases y audio van por `archivoId`, que no existe
  (la web no los pide: `sinArchivo`). Ficha, edición (`/save`, también `favorito`), progreso, latidos, estantes y
  borrado funcionan; borrarlo lo **borra de verdad** (no hay archivo con el que reencontrarlo, como un deseo). No
  cumple deseos (`/subir?deseoId=` de un registro → 120 `noEsUnDeseo`). **Fuera de alcance:** subir después el archivo
  a ese mismo ejemplar (habría que fusionar estado, fechas, calificación, progreso y estantes con el ejemplar que
  crea la ingesta); hoy se sube aparte y se borra el registro.

### v1.8 — 2026-11-14 (0.4.0 ronda 3: diccionario de pronunciación por libro, B17; todo aditivo)
Flyway **V7** (solo una tabla nueva): `bah_lib_pronunciacion(archivo_id, de varchar(80), a varchar(120), usuario_id,
PK(archivo_id, de))`, índice único sobre `(archivo_id, lower(de))`, `ON DELETE CASCADE` con el archivo.
- El diccionario es **del libro (archivo)**, no de la persona: el audio se comparte por archivo y voz, así que dos
  ejemplares del mismo archivo (de dos personas) ven y editan el mismo diccionario.
- `GET /v1/ejemplares/{ejemplarId}/pronunciacion` → `{entradas: [{de, a}], regenerando}` (ordenado por palabra sin
  mayúsculas; `regenerando` = trabajos de regeneración vivos de ese archivo).
- `PUT /v1/ejemplares/{ejemplarId}/pronunciacion` cuerpo = **la lista completa** `[{"de": "Hermione", "a": "Jermáyoni"}]`
  (sustituye todo; `[]` = vaciarlo) → lo mismo que el GET. Validación (120): como mucho **200** entradas
  (`demasiadasPronunciaciones`); `de` 1–80 caracteres con alguna letra o cifra, `a` 1–120, sin caracteres de control ni
  saltos de línea y, en `a`, sin `<`, `>`, `{`, `}` ni `\` (R3-1: no hay inyección, pero la voz los leería en voz
  alta) (`pronunciacionInvalida`, con la posición); palabras repetidas sin distinguir mayúsculas
  (`pronunciacionDuplicada`); sin cuerpo o cuerpo que no es una lista → `cuerpoInvalido` / `campoTipoInvalido`. Se
  recortan los espacios. Ejemplar ajeno o inexistente → 102 `libroNoEncontrado`; deseo (sin archivo) → 120
  `libroSinArchivo`. GET/PUT: excepción documentada a «todo es POST», como C3.
- **Payload de VOZ_CAPITULO**: todo trabajo de voz que encola biblioteca-service lleva `"pronunciacion": [{de, a}]` si
  el archivo tiene diccionario (sin diccionario, el payload es el de siempre). Al guardar, los trabajos PENDIENTES del
  archivo pasan a llevar el diccionario nuevo.
- **Regenerar al cambiarlo**: con las palabras que cambian (añadidas, quitadas o con otra pronunciación) se buscan, en
  el texto que lee la voz (`frases/cap-NNN.json`, campo `voz`), los capítulos con audio `LISTO` (o generándose ahora
  con el diccionario viejo) que contienen alguna; si ese texto no se puede leer, se regenera por si acaso. Para cada
  uno (y cada voz) se encola `VOZ_CAPITULO` con `"regenerar": true` y prioridad **30** (si no hay ya uno PENDIENTE de
  ese capítulo y voz). **`bah_lib_audio` sigue `LISTO`**: el audio viejo suena hasta que el taller sustituye los m4a y
  `tiempos.json` (escritura atómica) y deja `LISTO` con la duración nueva. Si el capítulo se pide mientras espera, sube
  a prioridad 10 como cualquier otro. El texto mostrado y el resaltado no cambian.

### v1.7 — 2026-11-14 (0.4.0: capítulos clasificados, voz por capítulo, sesiones de lectura, preparar el libro, estado de la casa)
Todo es **aditivo** y retrocompatible: los libros ya convertidos (estructura v1) y los clientes viejos siguen igual.
Flyway **V6** (solo tablas nuevas): `bah_lib_capitulo_voz` y `bah_lib_sesion`.
- **`estructura.json` v2** (§4, la escribe el taller): `"version": 2` y, por capítulo, `tipo`, `region`
  (`antes`|`cuerpo`|`despues`), `numero` (int|null), `enVoz` (bool), `palabrasVoz` (int) y `origenTipo` (diagnóstico).
  biblioteca-service lee v1 y v2: en un libro v1 todos los capítulos van en voz y los campos nuevos **no van en el
  JSON** (ni como `null`; arreglos 0.4.0, C12). Lo que no encaja (región desconocida, número que no es entero, tipo con
  caracteres raros) se ignora (el campo no va).
- **`CapituloDTO`** (en `EjemplarDetalleDTO.capitulos`): `{indice, titulo, minutos, tipo?, region?, numero?, enVoz,
  enVozPorDefecto, minutosVoz?}`. `minutos` = ceil(palabras/150) como siempre; `minutosVoz` = ceil(palabrasVoz/150) si
  existe. `enVozPorDefecto` = `estructura.enVoz` (v2; sin el campo: `true` si la región es `cuerpo` o no hay región) o
  `true` (v1). `enVoz` = la preferencia del usuario si la dejó; si no, `enVozPorDefecto`.
  **Presencia de los campos** (arreglos 0.4.0, C12): libro v1 → `tipo`, `region`, `numero` y `minutosVoz` **ausentes**
  (la web, al no ver `numero`, numera por los títulos como siempre); libro v2 → `numero` **siempre presente** (`null` =
  sin número), `tipo`/`region`/`minutosVoz` solo si se conocen. Para saber si un libro es v2 basta `numero !== undefined`
  (o `region != null`).
  **Nunca todo fuera de la voz** (arreglos 0.4.0, A-1): si en un libro ningún capítulo tiene `enVozPorDefecto=true`
  (libros clasificados con la primera regla del taller: un solo cuento titulado «Epígrafe», unas «Notas» sueltas…),
  todos pasan a `enVozPorDefecto=true` (como un v1); la región no cambia. Afecta a la ficha, a la precarga y a preparar
  el libro; con `{"soloHistoria": true}` un libro sin ningún capítulo en `cuerpo` deja todos en voz.
- **Preferencias de voz** por usuario y ejemplar (`bah_lib_capitulo_voz`, solo lo que el usuario cambió):
  `PUT /v1/ejemplares/{ejemplarId}/capitulos/{indice}/voz` `{"enVoz": true|false|null}` (null o sin cuerpo = volver al
  defecto) → `CapituloDTO`; `PUT /v1/ejemplares/{ejemplarId}/capitulos/voz` `{"soloHistoria": true}` → en voz solo la
  región `cuerpo` (un capítulo sin región cuenta como cuerpo); `{"soloHistoria": false}` → borra las preferencias;
  → `[CapituloDTO]`. Ejemplar ajeno, retirado o inexistente → 102 `libroNoEncontrado`; índice que no existe → 120
  `capituloFueraDeRango`; deseo → 120 `libroSinArchivo`; sin capítulos legibles → 120 `capitulosNoDisponibles`.
- `POST /v1/audio/estado`: la precarga de los 2 siguientes **salta** los capítulos con `enVoz=false` de ese usuario
  (busca los 2 siguientes que sí van, hasta 50 por delante). El capítulo pedido se genera siempre (elegido a mano suena).
- **Cola** (§7): tipo nuevo **`RECLASIFICAR_ESTRUCTURA`** (payload `{}`, prioridad 200, como `RELEER_METADATOS`): el
  taller lee el ORIGINAL y reescribe `estructura.json` a v2 **conservando** `indice`, `titulo`, `href` y `palabras`
  (empareja por `href`/orden) y añadiendo los campos nuevos; nunca cambia el número de capítulos (progreso, notas y
  audio intactos). Lo encola `POST /v1/admin/libros/reclasificar-estructura` (rol **ADMIN**; sin él 403) →
  `{archivosEncolados, yaReclasificados, yaEnCola, sinEstructura}`: archivos `LISTO` cuya `estructura.json` no es v2
  **o es v2 con un clasificador anterior al mínimo** (ver abajo), sin trabajo vivo de ese tipo (idempotente). Sin
  `/datos`: 503 `datosNoDisponibles`.
- **Versión del clasificador** (arreglos 0.4.0, A-1; **contrato para el taller**): `estructura.json` v2 lleva en la
  RAÍZ `"clasificador": <entero>`, la versión de la regla de clasificación que la escribió (sin el campo = 1, la primera
  regla de 0.4.0). biblioteca-service reencola `RECLASIFICAR_ESTRUCTURA` para toda v2 con `clasificador` menor que
  `BIBLIOTECA_CLASIFICADOR_MINIMO` (propiedad `biblioteca.reclasificar.clasificador-minimo`, **por defecto 2**; 0 o 1 =
  solo las v1). El taller, por tanto: (a) escribe `"clasificador": N` (N = su regla actual, 2 la corregida) en toda
  estructura que convierte o reclasifica; (b) al recibir `RECLASIFICAR_ESTRUCTURA` de una v2 con `clasificador` < N
  **sí** la reclasifica (con `"clasificador": N` no hace nada: sigue siendo idempotente), con las mismas garantías de
  C2 (nunca cambia índices, títulos, href ni palabras). Mientras el taller no escriba el campo, cada llamada al
  endpoint vuelve a encolar las v2 (inofensivo: el taller termina HECHO sin cambiar nada).
  Además (arreglos 0.4.0, V-NUEVO-7): al volver a subir un archivo ya convertido (mismo sha256, se reutiliza su
  conversión) cuya estructura es v1 o v2 con `clasificador` viejo, `/libros/subir` encola también su
  `RECLASIFICAR_ESTRUCTURA` (idempotente; si falla, la subida sigue y queda en el log).
- **Preparar el libro entero**: `POST /v1/voz/preparar-libro` `{ejemplarId, vozId}` encola `VOZ_CAPITULO` con
  **prioridad 40** (detrás de lo que se escucha, 10, y de las precargas, 20) para cada capítulo con `enVoz=true` sin
  audio `LISTO`, sin trabajo vivo y sin `ERROR` (un ERROR solo se reintenta desde `/audio/estado` con `reintentar`).
  Idempotente. → `{total, listos, enCola, error, encolados}`. `GET /v1/voz/preparar-libro?ejemplarId=&vozId=` →
  `{total, listos, enCola, error}` (`encolados: null`). `total` = capítulos con `enVoz=true` (sin estructura legible:
  `n_capitulos`). Ajeno → 102; libro sin convertir → 120 `capitulosNoDisponibles`; voz fuera del catálogo → 120.
- **Sesiones de lectura** (`bah_lib_sesion`): `POST /v1/sesiones/latido` `{ejemplarId, modo: 'LECTURA'|'VOZ',
  sesionId?: uuid, capitulo?, posicion?, segundos: 0..120, dispositivo? (≤ 40)}` → `{sesionId, segundosTotales}`.
  Sin `sesionId` el servidor crea uno y lo devuelve (el cliente lo repite en los siguientes). Upsert: lo que suma un
  latido (cree o alargue) no pasa del tiempo real desde el último latido de **cualquier** sesión del mismo usuario
  + 10 s, y ese margen no se acumula (arreglos 0.4.0, V-NUEVO-4): ni repetir latidos, ni abrir muchas sesiones nuevas en
  paralelo, ni dos pestañas o dispositivos a la vez suman más que el tiempo real. Los latidos de un usuario se atienden
  de uno en uno (candado de PostgreSQL por usuario). `fin` puede quedar hasta 10 s por delante del reloj. Ejemplar ajeno → 102
  `libroNoEncontrado`; `sesionId` de otra persona o de otro libro → 102 `sesionAjena` (no se toca); `segundos` fuera de
  0..120, `posicion` no finita o fuera de 0..10 000 000, `modo` desconocido → 120.
  `GET /v1/sesiones/resumen?desde=AAAA-MM-DD&hasta=AAAA-MM-DD` (opcionales: por defecto los últimos 30 días hasta hoy;
  máx. 366 días, si no 120 `rangoDeFechasInvalido`) → `{desde, hasta, minutosLectura, minutosVoz, dias: [{fecha,
  minutos}] (todos los días del periodo, también los de 0), rachaActual, rachaMaxima, libros: [{ejemplarId, titulo,
  minutos}] (de más a menos)}`. Días en zona **America/Bogota** (la sesión cuenta para el día en que empezó); un día
  cuenta para la racha con ≥ 1 minuto; la racha actual sigue viva hasta medianoche (cuenta hasta ayer si hoy aún no se
  ha leído); la máxima es de toda la historia.
- **Estado de la casa**: `GET /v1/estado-casa` (con sesión) → `{taller: OK|LENTO|CAIDO, traductor: OK|CAIDO,
  disco: OK|DESCONECTADO, colaVoz, mensaje|null}`, caché 15 s. taller = `GET /salud` del taller (2 s / 3 s): CAIDO si
  no responde; LENTO si tarda > 1,5 s, si un hilo de trabajo está muerto o si un capítulo pedido (prioridad ≤ 10)
  lleva > 2 min sin empezar. traductor = `GET /health`. `colaVoz` = trabajos de voz vivos en toda la casa. `mensaje`
  (el de más peso: disco, taller caído, taller lento, traductor) sale de `messages_es.properties`.
- **Excepción documentada a "todo es POST"**: los `PUT` de C3 y los `GET` de resumen, preparar-libro y estado-casa
  (fijados con la web); devuelven el `ResultDTO` de siempre con HTTP 200.
- **Robustez (auditoría 3-backend)**: `FiltroLibrosDTO.texto` ≤ 200 (120); `calificacionMin` no finita o fuera de
  0..5 → 120 `valorFueraDeRango` (antes `"NaN"` pasaba). El token lleva `iat`. Login: ya no hay freno global que deje
  a todos fuera; los fallos repetidos desde un dispositivo responden cada vez más despacio (250 ms → 4 s). El gateway
  responde sus propios errores (ruta inexistente, servicio caído, tiempo agotado) con `ResultDTO`
  `{correct:false, message, errorCode: <HTTP>}` y las cabeceras de seguridad; tope de espera de la respuesta 2 min
  salvo `/v1/libros/subir` (30 min).
- **Arreglos 0.4.0 (bordes)**: la 404 de las rutas internas (`actuator`, `v3/api-docs`, `swagger-ui`, `/error`) también
  lleva las cabeceras de seguridad. Una ruta con `./`, `..`, `%2e` o `;` (que rechaza el cortafuegos de Spring
  Security) responde **HTTP 400** con el ResultDTO (biblioteca: 120 `rutaInvalida`; auth: 400), no el JSON de Spring
  con `timestamp`/`path`. En biblioteca-service una ruta inexistente responde **HTTP 404** con ResultDTO 102
  `rutaNoEncontrada` y un método que la ruta no admite **HTTP 405** con ResultDTO 120 `metodoNoPermitido` (antes:
  HTTP 200 con 103 y un `ERROR ... Error no previsto` en el log).
- **Arreglos 0.4.0 (sesión, V-NUEVO-2)**: biblioteca-service guarda la respuesta de `POST /v1/auth/sesion` por
  **(usuario, versión, huella del token)** (sha256 truncado; el token no se guarda ni se registra): un token rechazado
  ya no deja fuera 10 min a los demás dispositivos de la cuenta, y una ráfaga con el mismo token hace una sola
  pregunta a auth. Un 401 de auth con «Necesitas iniciar sesión» (auth no vio el token) no cuenta como revocación (se
  deja pasar con la firma y se repregunta a los 5 s, como si auth no respondiera). auth-service ya no convierte un
  error interno en 401 (`/error` abierto: sale 5xx). `iat` no se exige «en el pasado» (un reloj corregido hacia atrás
  rechazaba tokens recién emitidos); `exp` sí. Cada 401 (firma/caducidad/formato, revocada, sin token) deja WARN con
  el tipo y la ruta. Sin cambios en los cuerpos de respuesta.

### 0.4.0 (taller) — 2026-11-14 (estructura v2, reclasificación y voz más natural; todo aditivo)
Detalle en §12. Resumen: `estructura.json` gana `"version": 2` y, por capítulo, `tipo`, `region`, `numero`, `enVoz`,
`palabrasVoz`, `origenTipo` (C1); trabajo nuevo `RECLASIFICAR_ESTRUCTURA` (C2); `tiempos.json` gana `versionAudio` y
`envolvente` (C7); el taller normaliza el texto que se lee para todas las voces sin tocar el texto mostrado (C8); payload
opcional `pronunciacion` en VOZ_CAPITULO (B17). Pausas nuevas (§5): 0,4 s al empezar, 0,35 entre frases, 0,7 al final
de párrafo, 1 s antes y después de un título.
Arreglos de la validación (rama `fix/taller`): `estructura.json` gana la clave raíz **`clasificador`** (entero; reglas de
clasificación con que se escribió; ausente en un v2 = 1) y RECLASIFICAR_ESTRUCTURA rehace los v2 con `clasificador` < 2
(§12.2); libros en otro idioma enteros con voz multilingüe; pico verdadero medido en el m4a (§12.3).

### v1.6 — 2026-11-12 (más formatos de documentos, visor de hojas de cálculo y carpetas del archivador)
Todo es **aditivo**: lo que ya existía responde igual (salvo el texto de `formatoNoSoportado`, que lista los formatos nuevos).
- **Formatos nuevos** (`formatoOriginal`, `VARCHAR(10)` sin cambio de esquema): `MD` (.md .markdown), `HTML` (.html .htm
  .xhtml), `RTF`, `ODT`, `PPTX`, `JSON`, `YAML` (.yaml .yml), `LOG` → el taller los convierte al **EPUB normalizado** (lector,
  voz, notas, subrayado, traducción); `XLSX`, `XLS`, `ODS`, `CSV` (.csv .tsv) → **hojas de cálculo**: el taller NO genera
  `libro.epub` ni `frases/`, sino `hoja.json` (§11) para el visor de hojas. Mismos topes de subida que siempre.
- **Detección por contenido** (biblioteca-service y taller): los ZIP por dentro (EPUB: `mimetype` o `META-INF/container.xml`;
  DOCX/XLSX/PPTX: el tipo de la parte principal en `[Content_Types].xml` o, si no lo declara, `word/document.xml` /
  `xl/workbook.xml` / `ppt/presentation.xml`; ODT/ODS: su `mimetype`); los OLE por sus flujos (`WordDocument` = DOC,
  `Workbook`/`Book` = XLS); RTF por `{\rtf`; los de texto, sin bytes nulos. Un .xlsx que es un Word, un .xls que es un Word o
  un .doc que es un Excel → 120 `formatoNoCoincide`. Compatibilidad: un EPUB/DOCX/DOC cuyo contenido no se puede leer o no
  se reconoce entra como antes (por su firma) y decide el taller. Las variantes con macros (xlsm/docm/pptm renombradas) se
  aceptan como su formato: las macros **nunca** se ejecutan (solo se leen los valores guardados).
- **Cómo se ve cada uno** (taller): Markdown con pandoc `gfm` (títulos, listas, **listas de tareas** →
  `li.bah-tarea[.bah-tarea-hecha]` con la casilla pintada por CSS, tablas en `div.bah-tabla` con desplazamiento horizontal,
  citas `blockquote.bah-cita`, código `pre.bah-codigo` que se ve tal cual y **no se segmenta ni se lee en voz**); HTML y el
  HTML de Markdown pasan por la lista blanca del taller (fuera script, iframe, object, form, svg, estilos, `on*`; enlaces solo
  http/https/mailto); RTF y ODT por LibreOffice a DOCX; PPTX un capítulo por diapositiva («Diapositiva N · título»; ocultas
  fuera; notas del orador visibles pero no leídas); JSON/YAML/LOG una línea por párrafo monoespaciado con su sangría
  (`p.bah-linea.bah-sangria-N`), capítulos de 800 líneas, JSON reindentado si es válido (≤ 4 MB).
- **biblioteca** `GET /v1/archivos/{archivoId}/hoja.json` (nuevo, como `libro.epub`: `?t=`, dueño, 404/503 con HTTP real).
  El **original** de MD/HTML/JSON/YAML/LOG/TXT se sirve como `text/plain` (un HTML subido nunca se pinta como página).
- **Carpetas del archivador** (solo documentos, cada una de su usuario; Flyway **V5**): tabla `bah_lib_carpeta`
  (`padre_id` NULL = raíz) y columna `bah_lib_ejemplar.carpeta_id` (NULL = raíz; libros y deseos siempre NULL).
  `EjemplarDTO.carpetaId` nuevo. Endpoints `/v1/carpetas/*` en §9. Un documento que pasa a LIBRO sale de su carpeta.
  Retirar un documento conserva su carpeta (vuelve a ella si se sube otra vez y la carpeta sigue; si no, a la raíz).
- **biblioteca** `POST /v1/libros/subir` acepta `carpetaId?` (multipart): los documentos que **llegan** (no los que ya tenías)
  entran en esa carpeta. Solo con `tipo=DOCUMENTO` y sin `deseoId` (si no, 120 `carpetaSoloDocumentos`); carpeta ajena o
  inexistente → 102 `carpetaNoEncontrada`; se valida antes de copiar nada.

### v1.5 — 2026-11-12 (la voz empieza en segundos: síntesis por partes y prioridad; texto al escuchar)
Todo es **aditivo**: una web o un taller de antes siguen funcionando (esperan al capítulo entero, como hasta ahora).
- **taller**: mientras genera un capítulo escribe **partes reproducibles** y su manifiesto (§6 bis):
  `audio/{archivoId}/{vozId}/cap-NNN.parte-KKK.m4a` y `cap-NNN.partes.json`. La primera parte (3 frases) sale a los
  2–4 s; luego una de 12 y después de 60. Las frases se piden en orden y se ensamblan **mientras** se sintetizan (el
  PCM de una frase se decodifica en cuanto llega), así el capítulo entero también tarda menos. Al final, como siempre,
  `cap-NNN.m4a`, `-2x.m4a` y `tiempos.json` (con los **mismos** tiempos que las partes) y `LISTO` en `bah_lib_audio`.
  Las partes de un capítulo cuyo manifiesto no cambia desde hace 30 min se borran solas (al empezar cada trabajo de voz).
- **taller**: un hilo de voz más, **`voz-urgente`**, que solo toma trabajos con `prioridad <= 10` (el capítulo que
  alguien está escuchando): no espera detrás de precargas ni de otros libros. Los hilos de voz sondean la cola cada
  0,5 s (`TALLER_INTERVALO_VOZ_SEG`). El capítulo pedido se sintetiza con 8 frases a la vez
  (`TALLER_CONCURRENCIA_VOZ_URGENTE`); las precargas siguen con 4 (`TALLER_CONCURRENCIA_VOZ`). Las 3 primeras
  frases no hacen cola (se piden ya) y, si una tarda más de 2 s, se pide un duplicado y gana la primera respuesta;
  mientras un capítulo pedido prepara su primera parte, las precargas no empiezan frases nuevas (máx. 15 s).
  Sin cambios en la tabla.
- **biblioteca** `POST /v1/audio/estado`: nuevo campo **`urlPartes`** (`string|null`): con `PENDIENTE`/`GENERANDO`,
  la URL de `cap-NNN.partes.json` en cuanto el taller escribió la primera parte; `null` en los demás casos.
  El capítulo pedido **pasa por delante**: si su trabajo esperaba con otra prioridad (p. ej. como precarga) sube a 10, y
  los demás capítulos **de ese libro y voz** que se pidieron antes y aún esperan bajan a 20. La precarga de los 2
  siguientes (prioridad 20) se encola cuando el pedido **ya suena** (LISTO o con su primera parte), no antes: así no le
  quita voz en los primeros segundos.
- **biblioteca** `GET /v1/archivos/{archivoId}/audio/{vozId}/cap-NNN.partes.json` y `cap-NNN.parte-KKK.m4a`
  (mismas reglas que el resto del audio: dueño, `?t=`, Range, 404 si no existe o el nombre no encaja).
- **biblioteca** `GET /v1/archivos/{archivoId}/frases/cap-NNN.json` (nuevo): el texto del capítulo por frases (§5),
  para ver lo que se lee mientras se escucha. Dueño, `?t=`, 404 (102) si no existe o el nombre no es `cap-NNN.json`.
- **web**: el motor de la voz suena por partes en el **mismo** `<audio>` (cambia el `src` al acabar cada parte, como
  entre capítulos) y pasa al archivo entero cuando está `LISTO`; la pantalla de escuchar tiene «Ver texto» (texto del
  capítulo con la frase que suena) y la lista de capítulos plegada en una pastilla.

### v1.4 — 2026-11-12 (géneros desde las materias del archivo; nada cambia para la web)
- **taller**: `metadatos` (en `bah_lib_archivo` y en `estructura.json`) trae una clave nueva **`materias: string[]`**:
  EPUB `dc:subject` (todos), PDF `keywords`, DOCX `keywords` + `category`; separadas por `;` `,` `/` `|`, sin espacios
  de más, sin repetir (sin distinguir mayúsculas), máx. 30 de 100 caracteres, **tal cual** (sin normalizar). Un OPF
  que dice ser UTF-8 (o no declara nada) pero viene en Windows-1252 se recodifica (antes «Rom�ntico», con U+FFFD), y el
  mojibake «RomÃ¡ntico» se repara.
- **biblioteca-service** normaliza con **una sola tabla** (`util/ClasificadorDeMaterias`): sinónimos es/en a una lista
  canónica (Fantasía, Ciencia ficción, Romance, Suspense, Policiaca, Terror, Histórica, Biografía, Ensayo, Autoayuda,
  Poesía, Teatro, Aventuras, Humor, Erótica, Bélica, Cómic, Clásicos, Filosofía, Mitología, Western). **Forma**
  (Novela, Relatos) y **público** (Juvenil, Infantil, Adulto) no son géneros: van a las `etiquetas` del ejemplar
  (sin repetir). Lo genérico (Ficción, Narrativa, General…) se descarta; lo desconocido se conserva con mayúscula
  inicial (como mucho 10 géneros). Se rellenan los `generos` **solo si la obra no tiene ninguno** (fuente cualquiera):
  lo editado a mano no se pisa. Pasa al ver un archivo `LISTO` (TareaMetadatos) y al subir un archivo ya `LISTO`.
- **biblioteca** `POST /v1/libros/save` con `generos`: los sinónimos conocidos pasan a su nombre canónico
  («fantástico» → «Fantasía»); lo demás (también «Novela») se guarda tal cual lo escribió el usuario.
- **biblioteca** `POST /v1/admin/libros/rellenar-generos` (nuevo, rol **ADMIN**; sin él HTTP 403 `sinPermiso`) →
  `{archivosEncolados, obrasSinGenero}`. Encola `RELEER_METADATOS` (§7) para los archivos `LISTO` con obras sin
  géneros y sin `materias` en sus metadatos (ni trabajo vivo). Idempotente. Ver `despliegue.md`.
- **Cola** (§7): tipo nuevo **`RELEER_METADATOS`** (payload `{}`, prioridad 200, hilo propio del taller
  «metadatos»). El taller lee solo las materias del original y hace
  `UPDATE bah_lib_archivo SET metadatos = COALESCE(metadatos,'{}') || {"materias": [...]}, metadatos_aplicados = FALSE`
  **solo si el archivo está `LISTO`**; sin original o ilegible → `materias: []`. Nunca cambia el estado del archivo.

### v1.3.2 — 2026-11-11 (arreglos de la QA de regresión; la web debe adoptar BI-15)
- **biblioteca** `POST /v1/libros/subir` acepta un campo multipart nuevo **`deseoId`** (UUID, opcional) — flujo
  «Ya lo tengo» (QA BI-15). Con él: **un solo archivo** (si llegan más, 120 `deseoUnSoloArchivo`); el deseo debe ser
  del usuario (si no, 102 `libroNoEncontrado`) y seguir siendo `DESEO` (si no, 120 `noEsUnDeseo`); se valida **antes**
  de copiar nada. Si el archivo se acepta, el ejemplar que llega (nuevo, el que ya tenía —`yaLoTenias: true`— o uno
  retirado que reaparece) **hereda del deseo** la nota (si ya tenía una, se unen con una línea en blanco), las
  etiquetas (sin repetir, sin distinguir mayúsculas), los estantes y el favorito (en la misma posición) y el ISBN si
  su obra no lo tenía; **el deseo se borra** en la misma transacción. La respuesta es la de siempre (`[EjemplarDTO]`
  con ese ejemplar, de **id distinto** al del deseo). La web **ya no debe borrar el deseo** después (si lo intenta,
  recibe 102). Si el archivo se rechaza, el deseo queda intacto.
- **biblioteca** `POST /v1/libros/save`: un `DESEO` **no** puede cambiar de `tipo` (ni a `LIBRO` ni a `DOCUMENTO`):
  120 `deseoSoloConArchivo` «Un deseo pasa a tu biblioteca cuando subes su archivo: usa «Ya lo tengo» y elige el
  archivo.» (QA BI-15; antes quedaba un «libro» sin archivo). `DESEO → DESEO` y `LIBRO ↔ DOCUMENTO` siguen igual.
- **biblioteca** `libros/all {orden: "AUTOR"}` ordena por **apellido** del primer autor (QA BI-24): sin tildes, en
  minúsculas, la última palabra («Gabriel García Márquez» → marquez), formato «Apellido, Nombre» («Tolkien, J. R. R.»
  → tolkien), sin las partículas «de», «del», «de la», «van», «von»… («Miguel de Cervantes» → cervantes) y con los
  artículos que forman parte del apellido («Ursula K. Le Guin» → le guin). Función SQL `bah_clave_autor` (V4).
- **biblioteca** `POST /v1/traducir/capitulo` (QA NU-02): si el idioma del libro es desconocido **o coincide con el
  destino**, ya no se confía en él: se detecta el idioma del propio capítulo (`POST /detect` del traductor, 2000
  caracteres, confianza ≥ 60) y **solo** si es el de destino responde 120 `mismoIdioma` (sin gastar cupo); si no,
  traduce con `origen=auto`. Un idioma del libro distinto del destino (`en…` → `es`) se usa tal cual. Lo ya traducido
  sale del fichero sin detectar nada. Si `/detect` falla, se traduce igual.
- **taller** (QA NU-02): `metadatos.idioma` sale de los metadatos del archivo (EPUB `dc:language`, DOCX
  `core.language`) **solo si existen**; si no, se detecta del texto (palabras vacías de es/en/pt/fr/it/de sobre
  inicio, centro y final del libro) y, si no hay certeza, queda **`null`** (antes se inventaba `"es"` y un libro en
  inglés no se podía traducir). `EjemplarDTO.idioma` puede ser `null` (ya lo era en el contrato).
- **traductor** (QA NU-01): un texto sin puntuación, o una «frase» de más de 512 tokens, ya no da 503: los segmentos
  largos se trocean por `; : ,`, luego por espacios y, en último caso, a 400 caracteres; y el motor nunca pasa al
  modelo más de 480 tokens por segmento (trocea por comas o palabras y une con un espacio). Sin cambios de API.
- **SE-16** (biblioteca y auth): una ruta que Tomcat rechaza (p. ej. `%2f`) responde **HTTP 400 con ResultDTO JSON**
  (`errorCode` 120 en biblioteca, 400 en auth; «La dirección pedida no es válida.»), sin HTML ni versión del
  servidor. Un `Range` inválido o fuera del archivo en los binarios da **416 con cuerpo vacío** y
  `Content-Range: bytes */<tamaño>` (antes llegaba el archivo entero).
- **RG-02** (biblioteca): un archivo por encima de `BIBLIOTECA_MAX_ARCHIVO` en una petición por debajo de
  `BIBLIOTECA_MAX_SUBIDA` responde el `413` del contrato **sin cortar la conexión**: Tomcat descarta el resto del
  cuerpo en streaming (`server.tomcat.max-swallow-size` = tope por petición; sin disco ni memoria) y el gateway ya
  no se queda con el cuerpo a medias. Por encima del tope por petición también llega el 413 (luego se cierra).
- **auth** (QA UX-14): textos con tildes: auditoría del login «Entró con los roles…» y errores de validación
  («petición», «parámetro», «válido», «número», «mayúsculas»…). Migración **V6** (auth): nombres visibles
  «Administración», «Módulos», «Auditoría» y descripciones del rol ADMIN y de `app.locale`; **no cambian** códigos,
  rutas ni claves, y solo se tocan las filas que conservan el texto de la semilla.
- Documentación: el «sin latido» que da por muerto un trabajo es **10 min** en biblioteca-service
  (`TrabajoRepository.MINUTOS_SIN_LATIDO`) y **5 min** en el taller (`TALLER_MINUTOS_ATASCADO`); la bitácora decía 30.

### v1.3.1 — 2026-11-11 (motor del traductor; nada cambia para la web ni para biblioteca-service)
- **`traductor` es ahora un servicio propio** (`traductor/`, imagen `bah/traductor`): Opus-MT de Helsinki-NLP
  (`opus-mt-en-es` y `opus-mt-es-en`, revisión fija) convertido a **CTranslate2 int8** en CPU, con FastAPI. Sustituye a
  LibreTranslate con la **misma API** en lo que usa `TraductorClient` (mismo puerto 5000, mismo `TRADUCTOR_URL`):
  - `POST /translate` `{q: string | string[], source: 'auto'|'en'|'es', target: 'en'|'es', format?: 'text'}` →
    `{translatedText: string | string[], detectedLanguage?}`; `detectedLanguage` solo con `source: 'auto'`
    (`{confidence: 0-100, language}` o una lista, una por texto). Orden y cantidad iguales a `q`; textos vacíos se
    devuelven vacíos; mismo idioma de origen y destino devuelve el texto tal cual.
  - `POST /detect` `{q}` → `[{confidence, language}]`; `GET /languages` → `[{code, name, targets}]`;
    `GET /health` → 200 `{status: 'ok', languages}` solo con los modelos cargados **y probados**; 503 mientras no.
  - Errores `{"error": "..."}` sin trazas: **400** petición mal formada (falta `q`/`source`/`target`, idioma no
    cargado, `format` distinto de `text`, cuerpo que no es JSON), **413** demasiado (más de `TRADUCTOR_MAX_TEXTOS`=100
    textos, de `TRADUCTOR_MAX_CARACTERES`=20 000 caracteres o de 1 MB de cuerpo), 404/405 JSON, 500 sin detalle, 503
    sin modelos. (Ya no se aceptan formularios ni `format: html`: biblioteca-service no los usa.)
- Calidad: segmenta por frases sin cortar en abreviaturas (Mr., Dr., St., Sra.…), iniciales ni citas abiertas;
  conserva espacios, sangrías, saltos de línea, rayas de diálogo, cursivas (`*así*`, `_así_`) y el estilo de
  comillas (“”, «», ‘’); coma fuera de las comillas en español; protege nombres propios («Saltmarsh Point»,
  «Thomas», «Tobias») con una segunda pasada que nunca empeora la frase. `beam_size` 4.
- Modelos **dentro de la imagen** (se convierten al construirla, sha256 verificado): arranca sin internet en ~1 s.
  Desaparece el volumen `bah-traductor-modelos`. Variables nuevas: `TRADUCTOR_LOTES_PARALELOS`, `TRADUCTOR_BEAM`;
  `TRADUCTOR_HILOS` pasa a ser hilos de CTranslate2 (por defecto 4).

### v1.3 — 2026-11-11 (traducción autoalojada inglés → español; la web debe adoptarla)
- **Componente nuevo `traductor`** (§1): LibreTranslate `v1.9.6` autoalojado con solo los modelos en↔es, sin
  interfaz web, sin claves y **sin puerto publicado** (solo lo ve biblioteca-service por la red interna). Los libros
  no salen de casa. Modelos en el volumen `bah-traductor-modelos`.
- **biblioteca** `POST /v1/traducir` `{texto, origen?, destino?}` → `{traduccion, origenDetectado}` (§9). `texto` de
  1 a 5000 caracteres; `origen` `auto` (por defecto) o `en`/`es`; `destino` `es` (por defecto) o `en`. Caché
  compartida en `bah_lib_traduccion` (V3) por sha256 de `origen|destino|texto`, sin usuario; se purga a los 180 días
  sin uso.
- **biblioteca** `POST /v1/traducir/capitulo` `{ejemplarId, capitulo, destino?, reintentar?}` →
  `{estado: LISTO|PENDIENTE|ERROR, frases: [{id, texto}], error, progreso}` (§9). Traduce el texto **visual** de
  `frases/cap-NNN.json` respetando los ids de frase (§3) y lo guarda en `normalizados/{archivoId}/traducciones/{destino}/cap-NNN.json`
  (§2), compartido por archivo. Capítulos de hasta 1500 caracteres vuelven `LISTO` en la misma llamada; los más
  largos vuelven `PENDIENTE` (la web vuelve a preguntar cada 2–3 s; `progreso` 0–99) y luego `LISTO`. Un `ERROR` trae
  `error` y se informa durante 60 s sin relanzarse; `reintentar: true` lo relanza ya. Si el taller reconvierte el
  libro y las frases cambian, la traducción vieja se descarta sola (sha256 de las frases en el fichero).
  El origen sale del idioma del libro (`en…` → `en`; desconocido → `auto`; un libro `es` hacia `es` → 120 `mismoIdioma`; v1.3.2: desconocido o igual al destino → se detecta el capítulo y el 120 solo sale si el texto ya está en el destino).
- **Errores nuevos** (`codigos-de-error.md`): **503** `traductorNoDisponible` (el traductor no responde; el resto de la
  API sigue igual), **429** `demasiadoTextoTraducido` (más de `TRADUCTOR_CARACTERES_POR_MINUTO`, 20 000, por usuario;
  lo que sale de la caché no cuenta), `demasiadosCapitulosTraducidos` (más de `TRADUCTOR_CAPITULOS_POR_HORA`, 30,
  capítulos **nuevos** por usuario) y `traductorOcupado` (cola de capítulos llena: 1 en curso + 20 esperando);
  **120** `idiomaNoSoportado`, `mismoIdioma`, `libroAunSinConvertir`; **102** `capituloSinTexto`, `libroNoEncontrado`
  (ejemplar ajeno). Sin cambios en la cola `bah_lib_trabajo` ni en el taller.
- Variables nuevas: `TRADUCTOR_URL`, `TRADUCTOR_IDIOMAS`, `TRADUCTOR_HILOS`, `TRADUCTOR_CARACTERES_POR_MINUTO`,
  `TRADUCTOR_CAPITULOS_POR_HORA` (`.env.ejemplo`).

### v1.2 — 2026-11-11 (arreglos de QA de seguridad, biblioteca y datos; la web debe adoptarlos)
- **JWT** (§1): nuevo claim `ver` (versión de sesión de la cuenta). `exp` y `userId` son obligatorios.
  Caducidad por defecto **24 h** (`EXP_TIME`). Desactivar/reactivar una cuenta, cambiarle los roles o cambiar
  su clave sube la versión y **revoca al momento** los tokens anteriores en auth-service y, como mucho
  `SESION_CACHE_SEGUNDOS` (30 s) después, en biblioteca-service: responden **HTTP 401** con
  `{"correct":false,"errorCode":401,"message":"Tu sesión ya no es válida…"}` (QA SE-02).
- **auth** nuevos: `POST /v1/auth/renovar` (token nuevo, misma respuesta que `/login`; la web lo llama al abrir y
  cada pocas horas) y `POST /v1/auth/sesion` (`object: true` si el token sigue vigente; uso interno).
  Desde 0.7.2 (QA W-03) `/renovar` acepta también un token **caducado** hace menos de `RENOVAR_GRACIA_DIAS`
  (30 por defecto; 0 = sin gracia), con firma buena, cuenta activa y la misma versión de sesión; ninguna otra ruta
  lo acepta. La web renueva al abrir, cada pocas horas, al volver la red, al volver a la app (cada 30 min como
  mucho) y, ante un 401 que `/auth/sesion` confirma, una vez antes de cerrar la sesión.
  Revisión de la 0.7.2: la gracia exige `iat` y no pasa de `expired-time` + `RENOVAR_GRACIA_DIAS` desde él. Los
  tokens llevan el claim `sid` (uno por login; `/renovar` conserva el del token). `POST /v1/auth/cerrar-sesion`
  anula los tokens de ese `sid` (este dispositivo; los demás siguen dentro): después responden **HTTP 401**
  «Cerraste esta sesión. Vuelve a iniciar sesión.», también en `/renovar`. `object: false` si el token no traía
  `sid` (anterior a la revisión; caduca solo). La web lo llama al salir, sin esperar más de 4 s.
- **auth** `POST /v1/users/save`: si cambia la propia clave, la respuesta trae `object.token` (el nuevo): la web
  debe reemplazar el suyo (el viejo ya no vale).
- **auth** `POST /v1/auth/register`: cerrado por defecto (`REGISTRO_PUBLICO=false`) → `errorCode 403`
  "El registro está cerrado…". Con `true`, como antes (QA SE-03).
- **auth** correos guardados y buscados recortados y en minúsculas; un correo ya usado (aunque la cuenta esté
  desactivada o cambien las mayúsculas) da 102 (QA SE-04, SE-10). Claves: **mínimo 10** caracteres, sin espacios
  al borde, no triviales (`claveDebil`, 400) (QA SE-09).
- **auth** sin token: HTTP 401 con ResultDTO; sin rol: HTTP 403 con ResultDTO (antes 403 vacío) (QA SE-11).
- **auth** login: frenos por cuenta+dispositivo (5/5 min), por dispositivo (20/10 min) y global (60/min) → 429 (QA SE-08).
- **biblioteca** `POST /v1/libros/delete/{id}` ahora **retira**: libros y documentos desaparecen de todas las
  vistas pero conservan progreso, notas, resaltados, diario, calificación, estantes y datos editados; si el mismo
  usuario vuelve a subir el mismo fichero, reaparece el mismo ejemplar con todo. Los deseos se borran (QA BI-01).
- **biblioteca** `POST /v1/libros/save`: campo **ausente = no se toca**; campo enviado como **`null` = se vacía**
  (`calificacion`, `anio`, `editorial`, `sinopsis`; `autores`, `generos`, `etiquetas` quedan vacías). `titulo`,
  `estado`, `tipo` y `favorito` con null no se tocan (QA BI-07, BI-08). `anio` entre -3000 y 2100 y entero (BI-18).
  Pasar de LEIDO a POR_LEER/LEYENDO limpia `fechaFin` (BI-27).
- **biblioteca** pestañas `TODO`, `POR_LEER`, `LEYENDO` y `LEIDOS` = **solo `tipo LIBRO`** (sin documentos ni
  deseos) (QA BI-12). `POST /v1/libros/facetas` acepta cuerpo opcional `{pestana}` y cuenta solo lo de esa
  pestaña (por defecto `TODO`); géneros y etiquetas sin distinguir mayúsculas en facetas y filtros (BI-13, BI-23).
- **biblioteca** `EjemplarDTO`: nuevos `nota` (la del deseo) y `yaLoTenias` (solo en la respuesta de `/subir`:
  `true` si ese archivo ya estaba en tu biblioteca; el mensaje dice "Ya tenías en tu biblioteca: …") (BI-15, BI-16).
- **biblioteca** `POST /v1/libros/subir`: topes configurables → `errorCode 413` (más de 20 archivos por petición,
  archivo > 300 MB o petición > 1 GB) y `507` (sin espacio libre en `/datos`); un archivo vacío da
  "el archivo está vacío" (QA SE-07, BI-21). Subidas simultáneas del mismo fichero ya no fallan (DA-13).
- **biblioteca** `POST /v1/audio/estado`: `vozId` debe estar en `/v1/voces/all` (120 `vozNoDisponible`) (SE-06).
  Nuevo campo de entrada `reintentar?: boolean` y de salida `error` (motivo, solo con `estado = ERROR`): un
  capítulo en ERROR **se informa y no se reencola** salvo `reintentar: true` (QA DA-02). Un `GENERANDO`/`EN_CURSO`
  sin latido en 10 min se considera muerto y se vuelve a encolar (DA-01).
- **biblioteca** `POST /v1/progreso/save`: un `actualizadoEn` más de 2 min en el futuro se sustituye por la hora del
  servidor (también al comparar con lo guardado); `porcentaje` 0–100, `velocidad` 0.25–5 (la app llega a 5x) y `posicionAudioSeg` ≥ 0
  finitos o 120 (antes el porcentaje se acotaba en silencio) (QA SE-13, BI-05).
- **biblioteca** idempotencia: agregar/quitar de un estante y marcar favorito dos veces no fallan; el mismo
  comentario o la misma anotación enviados dos veces en 10 s devuelven el ya creado; una carrera en una restricción
  única da `101 conflictoConcurrente`, nunca 103 (QA BI-09, BI-10).
- **biblioteca** límites de texto (§9, "Límites") y de colecciones por usuario (100) → 120 (QA SE-07, SE-12, BI-25).
- **biblioteca** el original se descarga como `{titulo del ejemplar}.{ext}` (QA SE-14). Cuerpo no JSON → 120 (SE-16).
- **taller** (§7, ya implementado por el taller):
  (a) latido cada 60 s en `actualizado` de todo trabajo `EN_CURSO` (todos los tipos); al arrancar, el taller reabre
  **todos** los `EN_CURSO` (hay un solo taller por base de datos) y cada minuto barre los que lleven
  `TALLER_MINUTOS_ATASCADO` (5) min sin latir; al reabrir deja `bah_lib_archivo.estado_conversion` /
  `bah_lib_audio.estado` en `PENDIENTE`. biblioteca-service, como red de seguridad, trata un `EN_CURSO` o
  `GENERANDO` sin latido en 10 min como muerto y vuelve a encolar el capítulo al pedirlo (QA DA-01).
  (b) el UPSERT de `bah_lib_audio` solo inserta si el archivo sigue existiendo, y un trabajo cuyo archivo ya no
  existe se cancela y limpia sus ficheros (DA-14, DA-28).
  (c) un capítulo sin texto hablable queda `LISTO` con 1 s de silencio (DA-11).
  (d) dos hilos de voz (`TALLER_HILOS_VOZ=2`); un capítulo de más de 6000 palabras se parte en
  "(parte k de n)": `estructura.json` puede traer más capítulos que el índice del libro (DA-18, DA-19).
  (e) variables nuevas del taller: `TALLER_HILOS_VOZ` (2) y `TALLER_MINUTOS_ATASCADO` (5). Sin estados ni campos nuevos.
- **biblioteca** subida: TXT en UTF-16 (con o sin marca BOM) se acepta como TXT; el taller lo convierte (QA DA-15).
- **taller** (§7): al retirar el último ejemplar de un archivo, biblioteca-service borra sus trabajos (PENDIENTE y
  EN_CURSO), su fila de `bah_lib_archivo` y sus filas de `bah_lib_audio`. **El taller, antes de escribir resultados
  (normalizados, audio, UPSERT), debe comprobar que el archivo sigue existiendo** y, si no, descartar. Lo que quede
  igualmente (filas de audio o carpetas `{archivoId}` sin archivo, con más de 6 h) lo borra una tarea horaria de
  biblioteca-service (QA DA-14, DA-28).
- **gateway**: `/*/*/v3/api-docs`, `swagger-ui`, `actuator` (salvo `health`) y `/error` responden 404 (SE-15);
  añade `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy: no-referrer` y `Cache-Control: no-store` en
  JSON; `X-Request-Id` ya no sale duplicado (SE-05, SE-19). La **CSP** de la web es del frontend.

### v1.1 — 2026-11-10
- Ver la bitácora: estados CONVIRTIENDO / ERROR_CONVERSION en `/audio/estado`, hilos de cola por tipo, pausas por
  `finParrafo`/`esTitulo`.

## 1. Componentes, nombres y puertos

| Componente | Carpeta | Puerto interno | Contenedor | Notas |
|---|---|---|---|---|
| discovery-service | `backend/discovery-service` | 8860 | `bah-discovery` | Eureka |
| gateway-service | `backend/gateway-service` | 8920 | `bah-gateway` | Spring Cloud Gateway, rutas por discovery (`/AUTH-SERVICE/...`, `/BIBLIOTECA-SERVICE/...`) |
| auth-service | `backend/auth-service` | 8921 | `bah-auth` | Copia adaptada de Oh Churus. context-path `/biblioteca` |
| biblioteca-service | `backend/biblioteca-service` | 8925 | `bah-biblioteca` | Dominio. context-path `/biblioteca` |
| taller | `taller/` | 8926 | `bah-taller` | Python 3.12 + FastAPI. Sin registro en Eureka; solo `/salud` y `/voces` internos |
| postgres | — | 5432 (host 127.0.0.1:5433) | `bah-postgres` | BDs `auth_db`, `biblioteca_db` |
| frontend | `frontend/` | 3100 | `bah-frontend` | Expo SDK 55, **solo web** (`expo export --platform web`) |
| traductor (v1.3.1) | `traductor/` | 5000 | `traductor` | Python 3.12 + FastAPI + CTranslate2 (Opus-MT en↔es int8). API de LibreTranslate. Solo red interna (sin puerto en el host). `POST /translate` con `q` como lista. Lo usa solo biblioteca-service |

Producción (casa): Tailscale `https://casa.<tailnet>.ts.net:7050` → 127.0.0.1:3100 (web) y `:7051` → 127.0.0.1:8920 (gateway).

- Paquete Java raíz: `com.bibliotecaah.<servicio>` (ej. `com.bibliotecaah.auth`, `com.bibliotecaah.biblioteca`).
- Maven: `groupId com.bibliotecaah`, padre `backend/pom.xml` (`la-biblioteca-ah`), Spring Boot 3.5.16, Spring Cloud 2025.0.3 (Gateway 4.3: propiedades en `spring.cloud.gateway.server.webflux.*`), Java 17. Flyway 11 necesita `flyway-database-postgresql` además de `flyway-core`.
- Prefijos de tabla: `bah_auth_` (auth), `bah_lib_` (biblioteca).
- JWT: igual que Oh Churus (HMAC256, `com.auth0:java-jwt`, claims `sub`=email, `userId`, `name`, `roles`) y, desde v1.2, `ver` (versión de sesión) y `exp` obligatorio. `SECRET` **obligatorio** (sin valor por defecto en el código).

## 2. Volumen de archivos

Raíz montada en `/datos` en **biblioteca-service y taller** (en casa: `E:\LaBibliotecaAH`; en desarrollo: `./datos-dev`).

```
/datos/
  originales/{archivoId}/{nombreOriginalSaneado}        ← lo escribe biblioteca-service al subir
  normalizados/{archivoId}/libro.epub                    ← taller (EPUB3 con ids por frase)
  normalizados/{archivoId}/estructura.json               ← taller
  normalizados/{archivoId}/portada.jpg                   ← taller (si hay; máx. 1200 px de alto)
  normalizados/{archivoId}/frases/cap-{NNN}.json         ← taller (texto por frase para la voz)
  normalizados/{archivoId}/hoja.json                     ← taller (v1.6, solo hojas de cálculo: XLSX/XLS/ODS/CSV; ver §11)
  normalizados/{archivoId}/traducciones/{destino}/cap-{NNN}.json ← biblioteca-service (v1.3, ver §9 "Traducción")
  audio/{archivoId}/{vozId}/cap-{NNN}.m4a                ← taller (1x)
  audio/{archivoId}/{vozId}/cap-{NNN}-2x.m4a             ← taller (variante 2x)
  audio/{archivoId}/{vozId}/cap-{NNN}.tiempos.json       ← taller (tiempos de la variante 1x)
  audio/{archivoId}/{vozId}/cap-{NNN}.partes.json        ← taller (v1.5, mientras se genera; ver §6 bis)
  audio/{archivoId}/{vozId}/cap-{NNN}.parte-{KKK}.m4a    ← taller (v1.5, partes reproducibles)
  buzon/{email-usuario}/...                               ← lo deja el humano; biblioteca-service lo importa
  cache-voz/{hash}.mp3                                    ← taller (frase sintetizada, reutilizable)
```
`archivoId` = UUID. `NNN` = índice de capítulo con 3 dígitos desde 000. `vozId` = id del motor+voz, ej. `edge.es-ES-AlvaroNeural`.

## 3. Ids de frase

- Formato `c{NNN}-s{NNNNN}` (capítulo 3 dígitos, frase 5 dígitos, ambos desde 0). Ej.: `c003-s00123`.
- En `libro.epub` cada frase está envuelta en `<span class="bah-f" id="c003-s00123">…</span>` dentro de su párrafo original.
- Las palabras **no** se envuelven (el resaltado de palabra se hace con offsets de caracteres dentro de la frase).

## 4. `estructura.json`
```json
{
  "versionFormato": 1,
  "versionTexto": 1,
  "titulo": "…", "autores": ["…"], "idioma": "es", "isbn": null, "editorial": null, "anio": null, "sinopsis": null,
  "saga": null, "numeroSaga": null,
  "tienePortada": true,
  "capitulos": [
    {"indice": 0, "titulo": "Capítulo 1", "href": "cap-000.xhtml", "nivel": 1,
     "frases": 214, "palabras": 3120, "primeraFrase": "c000-s00000", "ultimaFrase": "c000-s00213"}
  ],
  "toc": [{"titulo": "Parte I", "href": "cap-000.xhtml", "hijos": [ … ]}],
  "totalFrases": 5230, "totalPalabras": 81200, "minutosEstimados": 540
}
```
`minutosEstimados` = palabras / 150 a 1x.

(v1.7) **Versión 2**: además `"version": 2` en la raíz y, en cada capítulo, `"tipo"`, `"region"`, `"numero"`,
`"enVoz"`, `"palabrasVoz"` y `"origenTipo"` (ver Cambios v1.7). biblioteca-service sigue leyendo la v1.

## 5. `frases/cap-NNN.json`
```json
{"capitulo": 3, "frases": [{"id": "c003-s00000", "texto": "Texto tal como se ve.", "voz": "Texto preparado para leer en voz.",
  "finParrafo": false, "esTitulo": true}]}
```
`finParrafo` y `esTitulo` (añadidos en v1.1) controlan las pausas: 250 ms entre frases, 500 ms al final de párrafo, 700 ms tras un título.
Los tiempos de `tiempos.json` son absolutos dentro del capítulo, con 3 decimales.

## 6. `cap-NNN.tiempos.json` (de la variante 1x; para la 2x se dividen los tiempos entre 2)
```json
{"capitulo": 3, "vozId": "edge.es-ES-AlvaroNeural", "duracion": 1234.56,
 "frases": [{"id": "c003-s00000", "t0": 0.00, "t1": 3.42,
             "palabras": [[0, 5, 0.05, 0.41], [6, 11, 0.43, 0.80]]}]}
```
`palabras` = `[inicioChar, finChar, t0, t1]` relativos al **texto visual** de la frase. Puede venir vacío si el motor no da tiempos por palabra.

## 6 bis. Partes de un capítulo que se está generando (v1.5)
Mientras el taller genera un capítulo deja en `audio/{archivoId}/{vozId}/`:
- `cap-NNN.parte-KKK.m4a` (`KKK` desde 000): AAC-LC mono 48 kbps, faststart, igual que el capítulo. Cada parte lleva
  el audio de sus frases **con** las pausas entre ellas y **sin** la pausa final (el cambio de archivo hace de pausa).
  Tamaños en frases con voz: 3, 12 y luego 60.
- `cap-NNN.partes.json` (se reescribe de forma atómica tras cada parte):
```json
{"versionFormato": 1, "capitulo": 3, "vozId": "edge.es-ES-AlvaroNeural", "completo": false, "duracionEstimada": 1450.2,
 "partes": [{"n": 0, "archivo": "cap-003.parte-000.m4a", "t0": 0.0, "t1": 16.33},
            {"n": 1, "archivo": "cap-003.parte-001.m4a", "t0": 16.58, "t1": 105.59}],
 "frases": [{"id": "c003-s00000", "t0": 0.00, "t1": 3.42, "palabras": [[0, 5, 0.05, 0.41]]}]}
```
- `t0`/`t1` de partes y frases están en la línea de tiempo **1x del capítulo entero** y coinciden exactamente con los de
  `cap-NNN.tiempos.json` (posición en el capítulo = `t0` de la parte + segundo dentro de la parte). `frases` = las de
  las partes ya escritas, en el formato de §6. `duracionEstimada` = proporcional a los caracteres de voz que faltan
  (exacta cuando `completo: true`, que se escribe tras el capítulo entero).
- Las partes no sustituyen al capítulo: cuando está `LISTO` la web pasa a `cap-NNN.m4a`. Se borran (con su manifiesto)
  cuando el manifiesto lleva 30 min sin cambiar; también con el resto del audio del capítulo.

## 7. Cola de trabajos (tabla en `biblioteca_db`, la crea Flyway de biblioteca-service)

```sql
CREATE TABLE bah_lib_trabajo (
  id            UUID PRIMARY KEY,
  tipo          VARCHAR(30)  NOT NULL,   -- CONVERTIR | VOZ_CAPITULO | RELEER_METADATOS (v1.4) | RECLASIFICAR_ESTRUCTURA (v1.7)
  archivo_id    UUID         NOT NULL,
  payload       JSONB        NOT NULL DEFAULT '{}'::jsonb,
  estado        VARCHAR(20)  NOT NULL DEFAULT 'PENDIENTE', -- PENDIENTE | EN_CURSO | HECHO | ERROR
  prioridad     INT          NOT NULL DEFAULT 100,         -- menor = antes
  intentos      INT          NOT NULL DEFAULT 0,
  error         TEXT,
  creado        TIMESTAMP    NOT NULL DEFAULT now(),
  actualizado   TIMESTAMP    NOT NULL DEFAULT now()
);
CREATE INDEX ix_bah_lib_trabajo_cola ON bah_lib_trabajo (estado, prioridad, creado);
```
- (v1.9) A igual prioridad, el orden es `creado`: biblioteca-service escribe `creado = now() + n ms` en los trabajos
  de «preparar el libro» para que el orden de encolado se respete dentro de una misma transacción (ver v1.9, C10.2).
- payload CONVERTIR, RELEER_METADATOS y RECLASIFICAR_ESTRUCTURA (v1.7, prioridad 200): `{}`. (v1.7) VOZ_CAPITULO de
  «preparar el libro» va con prioridad 40. payload VOZ_CAPITULO: `{"vozId": "edge.es-ES-AlvaroNeural", "capitulo": 3}`.
- El **taller** toma trabajos con
  `UPDATE bah_lib_trabajo SET estado='EN_CURSO', intentos=intentos+1, actualizado=now() WHERE id = (SELECT id FROM bah_lib_trabajo WHERE estado='PENDIENTE' ORDER BY prioridad, creado FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING *`.
  (v1.1) La subconsulta filtra además `AND tipo = ANY(:tipos)`: hay un hilo de conversión y otro de voz, y ninguno toma trabajos del otro.
  Máx. 3 intentos; entre intentos el archivo/audio vuelve a `PENDIENTE` con el último mensaje en `error_conversion`/`error`;
  al fallar el 3.º queda `ERROR`. Errores sin arreglo posible (PDF escaneado, archivo dañado) van directo a `ERROR`.
  VOZ_CAPITULO solo se encola cuando el archivo está `LISTO` (si no, el taller lo marca ERROR). (v1.2) Latido cada 60 s; al arrancar el taller reabre todos los `EN_CURSO` y cada minuto los que lleven `TALLER_MINUTOS_ATASCADO` (5) min sin latir, dejando archivo/audio en `PENDIENTE`.
- **biblioteca-service** encola: CONVERTIR al subir un archivo nuevo; VOZ_CAPITULO cuando la web pide audio de un capítulo que no existe (y encola también los 2 siguientes con prioridad +10; v1.5: cuando el pedido ya suena, LISTO o con su primera parte).
  (v1.5) Al pedir un capítulo, su trabajo PENDIENTE sube a prioridad 10 y los PENDIENTE de prioridad 10 de otros capítulos del mismo libro y voz bajan a 20. El taller tiene un hilo `voz-urgente` que solo toma `prioridad <= 10` (`AND prioridad <= :max` en la subconsulta).

### Tablas que el taller ACTUALIZA (las crea biblioteca-service)
```sql
-- bah_lib_archivo (columnas que toca el taller)
estado_conversion VARCHAR(20)  -- PENDIENTE | PROCESANDO | LISTO | ERROR
error_conversion  TEXT
version_texto     INT
n_capitulos INT, n_palabras INT, minutos_estimados INT
metadatos         JSONB        -- {titulo, autores[], idioma, isbn, editorial, anio, sinopsis, materias[] (v1.4)}
metadatos_aplicados BOOLEAN    -- (v1.4) RELEER_METADATOS la vuelve a FALSE para que biblioteca rellene géneros
tiene_portada     BOOLEAN
actualizado       TIMESTAMP

CREATE TABLE bah_lib_audio (
  archivo_id UUID NOT NULL, voz_id VARCHAR(80) NOT NULL, capitulo INT NOT NULL,
  estado VARCHAR(20) NOT NULL,  -- PENDIENTE | GENERANDO | LISTO | ERROR
  duracion_seg NUMERIC(10,2), error TEXT, actualizado TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY (archivo_id, voz_id, capitulo)
);
```
El taller hace UPSERT en `bah_lib_audio` (GENERANDO → LISTO/ERROR).
biblioteca-service, al ver un archivo `LISTO`, copia `metadatos` a la obra si la obra aún tiene datos provisionales (fuente `NOMBRE_ARCHIVO`).
(v1.4) Además rellena los `generos` vacíos de **todas** las obras de ese archivo desde `materias` (ver Cambios v1.4).

Conexión del taller: `TALLER_DB_URL=postgresql://USER:PASS@postgres:5432/biblioteca_db`.

## 8. Voces
- Motor inicial: **edge-tts**. Voz por defecto: **`edge.es-ES-AlvaroNeural`** (decisión de Anderson).
- Catálogo inicial (el que Anderson escuchó y aprobó): Álvaro, Elvira, Ximena (es-ES), Carlos (es-HN), Gonzalo, Salomé (es-CO), Jorge (es-MX), Alonso (es-US), Tomás (es-AR).
- `GET http://taller:8926/voces` → `[{"id":"edge.es-ES-AlvaroNeural","nombre":"Álvaro","pais":"España","genero":"M","motor":"edge"}]`.
  biblioteca-service lo expone hacia la web como `POST /v1/voces/all` (con caché).
- Muestra de voz: `GET /datos/muestras/{vozId}.mp3` la genera el taller al arrancar si no existe; la sirve biblioteca-service.
- Audio: AAC-LC mono 48 kbps en `.m4a` (ffmpeg). Variante 2x con `atempo=2.0`.

## 9. API de biblioteca-service (a través del gateway: `/BIBLIOTECA-SERVICE/biblioteca/v1/...`)

Convención Oh Churus: **POST**, respuesta `ResultDTO {correct, message, errorCode, object}`, la identidad sale del token
(nunca `userId` en el cuerpo). Excepción documentada: los **archivos binarios se sirven por GET** (el `<audio>` y el lector
no pueden mandar cabeceras); aceptan `?t={jwt}` además de `Authorization`, y soportan `Range`.

| Método y ruta | Cuerpo | Respuesta (`object`) |
|---|---|---|
| POST `/v1/libros/subir` (multipart: `archivos[]`, `tipo`=LIBRO\|DOCUMENTO, v1.3.2 `deseoId?`: «Ya lo tengo», un solo archivo; el ejemplar hereda nota, etiquetas y estantes del deseo, que se borra; v1.6 `carpetaId?`: los documentos que llegan entran en esa carpeta) | — | `[EjemplarDTO]` (duplicado por sha256 → reutiliza el archivo) |
| POST `/v1/libros/deseo` | `{titulo, autor?, isbn?, nota?}` | `EjemplarDTO` (tipo DESEO, sin archivo) |
| POST `/v1/libros/lote` (v1.10) | `{ids, estado?, etiquetas?, estantes?}` | `[EjemplarDTO]` (todo o nada) |
| POST `/v1/libros/terminados` (v1.10) | — | `[EjemplarDTO]` (los que acaba de marcar leídos) |
| POST `/v1/libros/registro` (v1.9, C11) | `{titulo, autores?, estado? (LEIDO), fechaFin?, calificacion?, nota?}` | `EjemplarDTO` (tipo LIBRO, `sinArchivo: true`) |
| POST `/v1/diario` (v1.9, C9) | `{eventos: [{cuando, tipo, ejemplarId?, capitulo?, posicion?, detalle?, contexto?}]}` (1..50) | `{guardados}` (tope 600/usuario/hora; lo de más se descarta en silencio) |
| POST `/v1/libros/all` | `FiltroLibrosDTO` | `PageDTO<EjemplarDTO>` |
| POST `/v1/libros/entrada` (v1.16) | — | `EntradaDTO` `{leyendo, porLeer, recientes: PageDTO<EjemplarDTO>, estantes: [{estante, libros}]}` |
| POST `/v1/libros/get/{ejemplarId}` | — | `EjemplarDetalleDTO` (incluye estructura resumida y progreso) |
| POST `/v1/libros/save` | `{id, titulo?, autores?, anio?, editorial?, sinopsis?, generos?, etiquetas?, estado?, calificacion?, favorito?, tipo?, saga?, numeroSaga?, isbn?}` (v1.2: ausente = no tocar; `null` = vaciar; v1.13 saga/número/ISBN) | `EjemplarDTO` |
| POST `/v1/libros/datos/buscar/{ejemplarId}` (v1.13) | — | `[CandidatoDatosDTO]` (0–3; Open Library; no guarda nada) |
| POST `/v1/libros/datos/aplicar` (v1.13) | `{datos: {id, …lo elegido}, portadaId?}` | `EjemplarDTO` (`fuenteMetadatos` OPEN_LIBRARY) |
| POST `/v1/libros/delete/{ejemplarId}` | — | `true` (v1.2: RETIRA el libro o documento conservando lo escrito, que reaparece al volver a subir el mismo fichero; borra los deseos. El archivo, solo si nadie más lo usa) |
| POST `/v1/admin/libros/rellenar-generos` (v1.4, rol ADMIN) | — | `{archivosEncolados, obrasSinGenero}` (encola RELEER_METADATOS; idempotente) |
| POST `/v1/libros/datos/sugerencia/{ejemplarId}` (v1.14) | — | `SugerenciaDatosDTO` o `null` |
| POST `/v1/libros/datos/descartar/{ejemplarId}` (v1.14) | — | el id; sin sugerencia → 102 |
| POST `/v1/libros/datos/ajuste` · `/ajuste/save` (v1.14) | — · `{completarDatos}` | `{completarDatos}` |
| POST `/v1/admin/datos/ensayar` (v1.14, ADMIN) | `{usuarios, ejemplares?}` | `LoteDatosDTO` (ENSAYANDO; no cambia nada) |
| POST `/v1/admin/datos/lote/{id}` · `/aplicar` · `/deshacer/{id}` (v1.14, ADMIN) | — · `{lote, ejemplares?}` · — | `LoteDatosDTO` |
| POST `/v1/admin/libros/reclasificar-estructura` (v1.7, rol ADMIN) | — | `{archivosEncolados, yaReclasificados, yaEnCola, sinEstructura}` (encola RECLASIFICAR_ESTRUCTURA para las v1 y las v2 con `clasificador` < `BIBLIOTECA_CLASIFICADOR_MINIMO`; idempotente; 503 sin `/datos`) |
| PUT `/v1/ejemplares/{ejemplarId}/capitulos/{indice}/voz` (v1.7) | `{enVoz: true\|false\|null}` | `CapituloDTO` (null = volver al defecto) |
| PUT `/v1/ejemplares/{ejemplarId}/capitulos/voz` (v1.7) | `{soloHistoria: boolean}` | `[CapituloDTO]` |
| POST `/v1/voz/preparar-libro` (v1.7) | `{ejemplarId, vozId, desdeCapitulo?}` (v1.9: desde ese capítulo al final y luego los anteriores; por defecto el del progreso) | `{total, listos, enCola, error, encolados}` (prioridad 40; idempotente; v1.9 recoloca lo que ya esperaba) |
| GET `/v1/voz/preparar-libro?ejemplarId=&vozId=` (v1.7) | — | `{total, listos, enCola, error}` |
| GET `/v1/ejemplares/{ejemplarId}/pronunciacion` (v1.8, B17) | — | `{entradas: [{de, a}], regenerando}` |
| PUT `/v1/ejemplares/{ejemplarId}/pronunciacion` (v1.8, B17) | `[{de, a}]` (lista completa, ≤ 200) | `{entradas, regenerando}`; regenera los capítulos LISTO con alguna palabra cambiada (prioridad 30) |
| POST `/v1/sesiones/latido` (v1.7) | `{ejemplarId, modo, sesionId?, capitulo?, posicion?, segundos (0..120), dispositivo?}` | `{sesionId, segundosTotales}` |
| GET `/v1/sesiones/resumen?desde=&hasta=` (v1.7) | — | `{desde, hasta, minutosLectura, minutosVoz, dias, rachaActual, rachaMaxima, libros}` |
| GET `/v1/estado-casa` (v1.7) | — | `{taller, traductor, disco, colaVoz, mensaje}` (caché 15 s) |
| POST `/v1/libros/facetas` | `{pestana?}` (v1.2; por defecto TODO = solo libros) | `{autores:[{nombre,n}], generos:[…], anios:[…], formatos:[…], etiquetas:[…], pestanas:[…] (v1.10)}` |
| POST `/v1/progreso/get/{ejemplarId}` | — | `ProgresoDTO` |
| POST `/v1/progreso/save` | `ProgresoDTO` | `ProgresoDTO` (gana el `actualizadoEn` más reciente; v1.2: uno más de 2 min en el futuro se toma como la hora del servidor) |
| POST `/v1/anotaciones/all/{ejemplarId}` | — | `[AnotacionDTO]` |
| POST `/v1/anotaciones/save` | `AnotacionDTO` | `AnotacionDTO` |
| POST `/v1/anotaciones/delete/{id}` | — | `true` |
| POST `/v1/comentarios/all/{ejemplarId}` · `/save` · `/delete/{id}` | — / `{ejemplarId, texto}` | `[ComentarioDTO]` / `ComentarioDTO` |
| POST `/v1/estantes/all` · `/save` · `/delete/{id}` | — / `{id?, nombre, colorMadera?}` | `[EstanteDTO]` |
| POST `/v1/estantes/{id}/libros` | — | `[EjemplarDTO]` en orden |
| POST `/v1/estantes/{id}/agregar` · `/quitar` | `{ejemplarId}` | `true` |
| POST `/v1/estantes/{id}/ordenar` | `{ejemplarId, antesDe?: ejemplarId, despuesDe?: ejemplarId}` | `true` (índice fraccional) |
| POST `/v1/voces/all` | — | `[VozDTO]` |
| POST `/v1/audio/estado` | `{ejemplarId, vozId, capitulo, reintentar?}` | `{estado, duracionSeg, url1x, url2x, urlTiempos, error, urlPartes}` y encola si falta (v1.2: `vozId` del catálogo; un ERROR trae `error` y solo se reencola con `reintentar: true`). `estado`: PENDIENTE \| GENERANDO \| LISTO \| ERROR, o (v1.1) CONVIRTIENDO \| ERROR_CONVERSION si el libro aun no esta LISTO (no encola). (v1.5) `urlPartes`: con PENDIENTE/GENERANDO, el manifiesto de partes ya reproducibles (§6 bis) o `null`; el capítulo pedido pasa por delante en la cola y la precarga de los siguientes espera a que suene |
| GET `/v1/archivos/{archivoId}/libro.epub` · `/portada.jpg` · `/original` | `?t=` | binario |
| GET `/v1/portadas/{ejemplarId}.jpg` (v1.13) | `?t=` | la portada propia (JPEG); 404 si no tiene o no es tuyo |
| GET `/v1/archivos/{archivoId}/hoja.json` (v1.6) | `?t=` | `application/json` (§11). 404 si no es una hoja o aún no está convertida |
| POST `/v1/carpetas/all` (v1.6) | — | `[CarpetaDTO]`: todas, en profundidad y hermanas por nombre (para elegir destino) |
| POST `/v1/carpetas/contenido` (v1.6) | `{carpetaId?: uuid\|null (null = raíz), texto? (≤ 200), orden?: 'NOMBRE'\|'RECIENTES'\|'ANTIGUOS'}` | `CarpetaContenidoDTO`. Sin texto: subcarpetas directas y documentos de esa carpeta (máx. 500, `recortado`). Con texto: carpetas y documentos que coinciden (sin mayúsculas ni tildes; título, autores, sinopsis, etiquetas) en ella y en TODAS sus subcarpetas (máx. 200), con `ubicaciones` |
| POST `/v1/carpetas/save` (v1.6) | `{id?, nombre (1–100), padreId?}` | `CarpetaDTO`. Sin id crea dentro de `padreId` (o en la raíz); con id renombra (`padreId` se ignora). Nombre repetido entre hermanas (sin mayúsculas) → 101 `carpetaDuplicada`; más de 10 niveles → 120 `carpetaDemasiadoProfunda`; más de `BIBLIOTECA_MAX_CARPETAS` (500) → 120 `demasiadasCarpetas` |
| POST `/v1/carpetas/mover` (v1.6) | `{carpetaId, destinoId?: uuid\|null}` | `CarpetaDTO`. Dentro de sí misma o de una subcarpeta → 120 `carpetaDentroDeSiMisma`; nombre ocupado en el destino → 101; pasar de 10 niveles → 120 |
| POST `/v1/carpetas/mover-documentos` (v1.6) | `{ejemplarIds: uuid[] (1–200), carpetaId?: uuid\|null}` | nº de movidos. Todo o nada: uno ajeno o retirado → 102 `libroNoEncontrado`; un libro o deseo → 120 `soloDocumentosEnCarpetas` |
| POST `/v1/carpetas/delete/{id}` (v1.6) | `{contenido?: 'SUBIR'\|'BORRAR'}` | `CarpetaBorradaDTO`. Vacía: sin cuerpo. Con algo dentro y sin `contenido` → 120 `carpetaNoVacia`. `SUBIR`: documentos y subcarpetas pasan a la carpeta de arriba (la raíz si era de primer nivel; un nombre que choca → «Nombre (2)»). `BORRAR`: subcarpetas fuera y documentos RETIRADOS como en `/libros/delete` (lo escrito se conserva) |
| GET `/v1/archivos/{archivoId}/audio/{vozId}/cap-{NNN}.m4a` · `-2x.m4a` · `.tiempos.json` · (v1.5) `.partes.json` · `.parte-{KKK}.m4a` | `?t=` | binario con Range |
| GET `/v1/archivos/{archivoId}/frases/cap-{NNN}.json` (v1.5) | `?t=` | el texto del capítulo por frases (§5), JSON |
| GET `/v1/voces/{vozId}/muestra.mp3` | `?t=` | binario |
| POST `/v1/traducir` (v1.3) | `{texto, origen?: 'auto'\|'en'\|'es', destino?: 'es'\|'en'}` | `TraduccionDTO`. 503 si el traductor no responde, 429 por el freno |
| POST `/v1/traducir/capitulo` (v1.3) | `{ejemplarId, capitulo, destino?: 'es', reintentar?: boolean}` | `CapituloTraducidoDTO`: `LISTO` con las frases, `PENDIENTE` (volver a preguntar) o `ERROR` con `error` |

El favorito es un estante de sistema `FAVORITOS` (uno por usuario, se crea solo); `favorito` en `EjemplarDTO` = está en ese estante.

### DTOs
```ts
EjemplarDTO {
  id, archivoId|null, tipo: 'LIBRO'|'DOCUMENTO'|'DESEO',
  estado: 'POR_LEER'|'PARA_DESPUES' (v1.11)|'LEYENDO'|'LEIDO'|'ABANDONADO'|'SIN_ESTADO' (v1.10),
  titulo, subtitulo|null, autores: string[], anio|null, editorial|null, idioma|null, isbn|null,
  sinopsis|null, generos: string[], etiquetas: string[], calificacion|null (0.5..5), favorito: boolean,
  formatoOriginal|null ('EPUB'|'PDF'|'DOCX'|'DOC'|'TXT'; v1.6 'MD'|'HTML'|'RTF'|'ODT'|'PPTX'|'JSON'|'YAML'|'LOG'|
                       'XLSX'|'XLS'|'ODS'|'CSV'), estadoConversion|null, tienePortada: boolean,
  minutosEstimados|null, porcentaje: number (0..100), fechaLlegada (ISO), ultimaApertura|null, fechaInicio|null (v1.12), fechaFin|null,
  nNotas: number, fuenteMetadatos: 'NOMBRE_ARCHIVO'|'ARCHIVO'|'MANUAL'|'OPEN_LIBRARY'|'IA',
  nota|null (v1.2, la del deseo; v1.9 también la del libro solo registro), yaLoTenias?: boolean (v1.2, solo en la respuesta de /subir),
  sinArchivo: boolean (v1.9: deseo o libro solo registro; sin lector, voz, portada ni preparación)
}
EjemplarDetalleDTO extends EjemplarDTO { capitulos: CapituloDTO[], progreso: ProgresoDTO|null }
CapituloDTO { indice, titulo, minutos, tipo?, region?, numero?, enVoz, enVozPorDefecto, minutosVoz? }  // v1.7: en v1 sin tipo/region/numero/minutosVoz; en v2 numero siempre (int|null)
FiltroLibrosDTO {
  pestana?: 'TODO'|'LEYENDO'|'POR_LEER'|'LEIDOS'|'FAVORITOS'|'DESEOS'|'DOCUMENTOS'|
            'PARA_DESPUES'|'ABANDONADOS'|'SIN_ESTADO' (v1.11),
  texto?, autores?: string[], generos?: string[], formatos?: string[], etiquetas?: string[],
  anioDesde?, anioHasta?, calificacionMin?, conNotas?: boolean,
  orden?: 'RECIENTES'|'ANTIGUOS'|'ULTIMO_ABIERTO'|'TITULO'|'AUTOR'|'ANIO'|'PROGRESO'|'CALIFICACION'|'TERMINADO', // TERMINADO (0.5.2): fecha_fin desc, sin fecha al final
  page?: 0, size?: 30
}
ProgresoDTO { ejemplarId, capitulo, fraseId|null, cfi|null, posicionAudioSeg|null, vozId|null, velocidad|null,
              porcentaje, modo: 'VISTA'|'VOZ', dispositivo|null, actualizadoEn (ISO, lo pone el cliente) }
AnotacionDTO { id?, ejemplarId, tipo: 'RESALTADO'|'NOTA'|'MARCADOR', color|null, cfi|null,
               fraseInicio|null, offsetInicio|null, fraseFin|null, offsetFin|null, versionTexto|null,
               textoCitado|null, prefijo|null, sufijo|null, nota|null, capitulo|null, creado?, editado? }
ComentarioDTO { id?, ejemplarId, texto, creado? }
EstanteDTO { id, nombre, tipo: 'FAVORITOS'|'COLECCION', colorMadera|null, nLibros }
EjemplarDTO.carpetaId: uuid|null                                     // v1.6 (null = raíz; libros y deseos, siempre null)
CarpetaDTO { id, nombre, padreId|null, nDocumentos (de todo su subárbol), nSubcarpetas (directas) }   // v1.6
CarpetaContenidoDTO {                                                // v1.6
  carpeta: CarpetaDTO|null (null = raíz), ruta: CarpetaDTO[] (migas: de la primera bajo la raíz a la abierta),
  subcarpetas: CarpetaDTO[], documentos: EjemplarDTO[], totalDocumentos (de todo el archivador),
  busqueda: boolean, recortado: boolean, ubicaciones: {carpetaId: "Proyectos / 2026"} (solo al buscar)
}
CarpetaBorradaDTO { documentosMovidos, carpetasMovidas, documentosRetirados, carpetasBorradas }  // v1.6
VozDTO { id, nombre, pais, genero, motor, porDefecto }
PrepararLibroDTO { ejemplarId, vozId, desdeCapitulo?: number (v1.9, >= 0) }
RegistroDTO { titulo, autores?: string[], estado?: 'LEIDO'|'POR_LEER'|'PARA_DESPUES'|'LEYENDO'|'ABANDONADO' (LEIDO), // v1.9; v1.11
              fechaFin?: ISO (solo con LEIDO, no futura), calificacion?: 0.5..5, nota? }
DiarioDTO { eventos: EventoDiarioDTO[] (1..50) }                                                         // v1.9
EventoDiarioDTO { cuando: ISO, tipo: string ([a-z0-9-], <= 40), ejemplarId?: uuid|null, capitulo?: int|null,
                  posicion?: number|null, detalle?: string|null (<= 500),
                  contexto?: {[clave]: string|number|boolean|null} (plano, <= 2 KB, ua <= 200) }
DiarioGuardadoDTO { guardados: number }                                                                   // v1.9
PageDTO<T> { page, size, totalPage, totalElements, list: T[] }
TraduccionDTO { traduccion: string, origenDetectado: 'en'|'es'|null }            // v1.3
CapituloTraducidoDTO {                                                            // v1.3
  estado: 'LISTO'|'PENDIENTE'|'ERROR',
  frases: [{id: 'c003-s00000', texto: string}],  // solo con LISTO, todas en orden, mismos ids que el EPUB
  error: string|null,                            // solo con ERROR (mensaje para mostrar tal cual)
  progreso: number                               // 0..99 en PENDIENTE, 100 en LISTO
}
```

### Traducción (v1.3)
- Fichero `normalizados/{archivoId}/traducciones/{destino}/cap-NNN.json`:
  `{"versionFormato":1,"capitulo":3,"origen":"en","destino":"es","fuenteSha256":"…","motor":"libretranslate","frases":[{"id":"c003-s00000","texto":"…"}]}`.
  `fuenteSha256` = sha256 de `frases/cap-NNN.json`; si no coincide, se rehace. Lo borra el borrado del archivo.
- Frases vacías se devuelven vacías; frases repetidas se traducen una vez. Lotes de 40 frases / 4000 caracteres
  por llamada al traductor (timeout de lectura 60 s).
- El trabajo en segundo plano vive en biblioteca-service (1 hilo, cola de 20): si se reinicia, la siguiente
  consulta lo relanza (el estado sale de los ficheros).

### Límites de entrada (v1.2, QA SE-07 / SE-12 / BI-25) — por encima, 120 con el campo
| Campo | Máximo |
|---|---|
| `AnotacionDTO.nota` · `textoCitado` · `prefijo`/`sufijo` · `cfi` · `color` · `fraseInicio`/`fraseFin` | 10 000 · 5 000 · 1 000 · 2 000 · 30 · 20 |
| `ComentarioDTO.texto` | 10 000 |
| `DeseoDTO.titulo` · `autor` · `isbn` · `nota` | 500 · 300 · 20 · 2 000 |
| `LibroSaveDTO.titulo` · `editorial` · `sinopsis` | 500 · 300 · 10 000 |
| `LibroSaveDTO.autores` · `generos` · `etiquetas` | 20 de 300 · 20 de 100 · 50 de 50 |
| `LibroSaveDTO.anio` | entero de -3000 a 2100 |
| `ProgresoDTO.fraseId` · `vozId` · `dispositivo` · `cfi` | 20 · 80 · 100 · 2 000 |
| `ProgresoDTO.porcentaje` · `velocidad` · `posicionAudioSeg` | 0–100 · 0.25–5 · 0–10 000 000 (finitos) |
| `EstanteSaveDTO.nombre` · colecciones por usuario | 100 · `BIBLIOTECA_MAX_ESTANTES` (100) |
| `TraducirDTO.texto` · `origen`/`destino` (v1.3) | 1–5 000 · 10 (y de la lista `TRADUCTOR_IDIOMAS`) |
| `TraducirCapituloDTO.capitulo` (v1.3) | 0–999 |
| Subida: archivos por petición · por archivo · por petición · libre en `/datos` | `BIBLIOTECA_MAX_ARCHIVOS_POR_SUBIDA` (20) · `BIBLIOTECA_MAX_ARCHIVO` (300MB) · `BIBLIOTECA_MAX_SUBIDA` (1GB) · `BIBLIOTECA_ESPACIO_MINIMO_MB` (1024) → 413 / 507 |
| (v1.7) `FiltroLibrosDTO.texto` · `calificacionMin` | 200 · 0–5 (finito) |
| (v1.7) Latido: `segundos` · `posicion` · `dispositivo` · `capitulo` · periodo del resumen | 0–120 · 0–10 000 000 (finito) · 40 · 0–99 999 · 366 días |
| (v1.9) Diario: eventos por lote · `tipo` · `detalle` · `contexto` · `contexto.ua` · `capitulo` · `posicion` · por usuario y hora | 1–50 · 40 `[a-z0-9-]` · 500 · 2 048 bytes, plano · 200 · 0–99 999 · 0–10 000 000 · 600 (el resto se descarta) |
| (v1.9) `RegistroDTO.titulo` · `autores` · `nota` · `PrepararLibroDTO.desdeCapitulo` | 500 · 20 de 300 · 2 000 · 0–99 999 |
| (v1.6) Carpetas: nombre · por usuario · niveles · documentos por `mover-documentos` · texto de búsqueda | 100 · `BIBLIOTECA_MAX_CARPETAS` (500) · 10 · 200 · 200 |
| (v1.6) Hojas de cálculo (taller; se recorta con aviso, no falla) | 50 hojas · 5 000 filas y 200 columnas por hoja · 250 000 celdas con valor · 5 000 caracteres por celda; XLS ≤ 64 MB; los ZIP con los topes de siempre |

## 10. Reglas transversales
1. Ningún endpoint acepta `userId` en el cuerpo; todo se filtra por el usuario del token.
2. Un usuario nunca ve ni sirve archivos de ejemplares que no son suyos (prueba de arquitectura).
3. Las anotaciones nunca se borran al reprocesar un libro.
4. Si `/datos` no está disponible: la API sigue respondiendo (biblioteca, progreso, notas) y los binarios devuelven 503 con mensaje claro; queda en log.
5. Mensajes al usuario en español; nada de secretos en el repo (`.env` ignorado).

## 11. `hoja.json` (v1.6, hojas de cálculo)

Lo escribe el taller en `normalizados/{archivoId}/hoja.json` (UTF-8, sin sangría) para XLSX, XLS, ODS y CSV; el
`estructura.json` de una hoja trae un «capítulo» por hoja (`href: null`, 0 frases) y `minutosEstimados: 0`. La web lo
pide por `GET /v1/archivos/{archivoId}/hoja.json` y lo valida (zod) antes de pintarlo en el visor de hojas.

```json
{
 "versionFormato": 1,
 "recortado": false,
 "hojas": [{
   "nombre": "Ventas",
   "filas": 120, "columnas": 8,
   "filasOriginal": 120, "columnasOriginal": 8,
   "recortada": false,
   "fijas": {"filas": 1, "columnas": 1},
   "anchos": [96, 140],
   "altos": [[0, 32]],
   "celdas": [[0, 0, "Fecha", "t", 1], [1, 0, "12/11/2026", "f", 0], [1, 1, "$1.234.567,89", "n", 0]],
   "combinadas": [[0, 0, 0, 3]],
   "estilos": [{}, {"negrita": true, "alinear": "centro", "fondo": "#2F4A3A", "color": "#FFFFFF"}]
 }]
}
```
- `celdas`: solo las que tienen texto, `[fila, columna, texto, tipo, estilo]` (desde 0). `tipo`: `t` texto, `n` número,
  `f` fecha/hora, `b` booleano (VERDADERO/FALSO), `e` error (#N/A…). El **texto ya viene formateado** con convenciones
  es-CO (miles con punto, decimales con coma, fechas dd/mm/aaaa, meses y días en español, «a. m./p. m.») según el código
  de formato del archivo (monedas `$` y `[$€-xxx]`, %, científico, secciones pos;neg;cero, transcurrido `[h]:mm`…).
  Fórmulas: el **valor calculado guardado** (sin él, la celda va vacía); nunca se evalúa nada ni corren macros. ODS: el
  texto mostrado que guardó su programa. CSV: el texto tal cual (separador detectado: `,` `;` tabulador `|`; los números
  reconocibles son `n`).
- `fijas`: paneles inmovilizados del archivo (tope 5 filas y 3 columnas); si no tiene, 1 fila y 1 columna (0 si la hoja
  tiene una sola). `anchos` en px a zoom 1 (40–480), uno por columna; `altos` solo las filas con alto propio (18–200).
- `combinadas`: rectángulos inclusivos `[fila1, col1, fila2, col2]`. `estilos[0]` es siempre `{}`; claves opcionales
  `negrita`, `cursiva`, `subrayado`, `alinear` (izquierda|centro|derecha), `vertical` (arriba|centro|abajo), `fondo` y
  `color` (#RRGGBB; el fondo blanco y el texto negro por defecto se omiten), `ajustar`.
- Hojas ocultas fuera. Recortes (límites en §9): `recortada` por hoja y `recortado` si se omitieron hojas.

## 12. Taller 0.4.0: estructura v2, reclasificación y voz (contratos C1, C2, C7, C8 de la ola 0.4.0)

### 12.1 `estructura.json` v2 (C1)
- Raíz: `"version": 2` (lo mira biblioteca-service para no volver a encolar la reclasificación). `versionFormato` sigue
  en 1 (el formato v1 no cambia). Metadatos: `subtitulo` opcional (EPUB3 `title-type=subtitle`).
- Raíz: **`"clasificador": 2`** (entero, `VERSION_CLASIFICADOR` de `taller/app/conversion/estructura.py`): versión de las
  REGLAS con que se clasificaron los capítulos. Ausente en un `"version": 2` = **1** (taller 0.4.0 antes de los arreglos:
  cuentos/poemas cortos con nombre antes de un capítulo largo salían `preliminar`, antes y fuera de la voz, V-NUEVO-1; y
  un libro podía quedar sin ningún capítulo en voz, A-1). Sube cada vez que cambia el resultado de la clasificación. biblioteca-service reencola las v2 con `clasificador` menor
  que `BIBLIOTECA_CLASIFICADOR_MINIMO` (por defecto 2; ver «Versión del clasificador» en v1.7).
- Reglas del clasificador 2: una sección sin tipo con título propio (no genérico como «Sección 3» o «part0001», ni la
  portadilla con el título del libro) y ≥ 20 palabras es cuerpo aunque sea corta (cuentos, poesía, infantiles), y se
  numera por su título o en orden; si el índice no trae el número pero el primer encabezado del texto sí («Capítulo 7.
  Enorme»), se usa cuando esos números van en orden creciente; si tras clasificar ningún capítulo queda con
  `enVoz=true`, todos los que tienen texto (`palabrasVoz` > 0) pasan a `enVoz=true` (región y tipo no cambian).
- Cada capítulo, además de lo de §4: `tipo` (capitulo|parte|prologo|epilogo|introduccion|preliminar|dedicatoria|epigrafe|
  creditos|indice|notas|apendice|agradecimientos|autor|publicidad|colofon|otro), `region` (antes|cuerpo|despues),
  `numero` (int o null; solo capítulos del cuerpo), `enVoz` (por defecto: cuerpo con texto), `palabrasVoz` (palabras de
  `voz` de sus frases: sin notas ni tablas), `origenTipo` (epub-type|landmarks|guide|linear|titulo|posicion).
- Prioridad: epub:type/role doc-* → landmarks/`<guide>` → `linear="no"` → título (es/en) → posición. «Capítulo 7»,
  «Capítulo primero», «CAPÍTULO 01», «Chapter One», «IV» dan su número; las partes no cuentan; los trozos
  «(parte k de n)» heredan el número. Un «Capítulo 1» detrás de «Agradecimientos»/«Sobre la autora» es `publicidad`.
- Libros NUEVOS: un XHTML con varias anclas del índice se parte en varios capítulos; los documentos no lineales, con tipo
  propio o tras el último documento del índice (otro nombre de archivo) ya no se pegan al capítulo anterior. El EPUB de
  salida conserva el `epub:type` estructural y el `<body>` lleva `data-bah-tipo`.

### 12.2 Trabajo `RECLASIFICAR_ESTRUCTURA` (C2)
- payload `{}`; prioridad la decide biblioteca-service (200, como RELEER_METADATOS). Hilo propio del taller
  (`estructura`), subproceso acotado como la conversión.
- Lee el ORIGINAL (si es EPUB, reparte capítulos con el algoritmo de 0.3.3 y solo usa sus pistas si casan uno a uno por
  número y título); si no, clasifica por título y posición. Añade los campos de 12.1 y `"version": 2` **sin cambiar
  índices, títulos, href ni palabras**. Idempotente: con `"version": 2` y `"clasificador"` ≥ 2 no hace nada. Si
  `estructura.json` cambia mientras tanto (reconversión), no escribe. Sin `estructura.json` u original: termina HECHO y
  lo deja en el log.
- **Volver a clasificar con reglas nuevas**: un `"version": 2` con `clasificador` ausente (= 1) o menor que el del taller
  se vuelve a clasificar; se REESCRIBEN solo `tipo`, `region`, `numero`, `enVoz`, `palabrasVoz` y `origenTipo` (y se
  pone `"clasificador"`); índices, títulos, href, palabras, frases y audio, intactos. Si el original ya no da pistas, se
  reutilizan las guardadas (`origenTipo` epub-type/landmarks/guide/linear). La preferencia del usuario (`enVoz` por
  usuario en la base) no se toca.
- **Para biblioteca-service** (pendiente en el backend, este taller ya lo soporta): para que los libros ya clasificados
  con las reglas viejas se rehagan, `POST /v1/admin/libros/reclasificar-estructura` debe encolar RECLASIFICAR_ESTRUCTURA
  también cuando `version >= 2` **y** el entero raíz `clasificador` de `estructura.json` falta o es **< 2**
  (`raiz.path("clasificador").asInt(1) < 2`; contar esos como `archivosEncolados`, no como `yaReclasificados`). El
  taller devuelve `"ya"` (HECHO sin escribir) si ya está al día, así que encolar de más es inocuo.

### 12.3 Voz (C7, C8, B17)
- El taller aplica al SINTETIZAR una capa de lectura sobre `voz` (también en libros ya convertidos): números con
  formato español (miles, decimales, ordinales, monedas, %, horas, fracciones, 2x1) iguales para todas las voces,
  abreviaturas (art., S.A., C/, s. XIX…), URL → «enlace a dominio», correo, rutas, emojis fuera; frases en alfabeto no
  latino o enteras en inglés/francés/alemán/italiano/portugués/latín → voz multilingüe de edge del mismo género. El
  resaltado se mapea al texto visual original.
- Una frase que edge no sabe leer (o que llega truncada tras los reintentos) queda en silencio (t0 = t1) y el capítulo
  sigue LISTO; si son muchas (> 20 % y > 3) el trabajo falla como «servicio caído» y se reintenta. Un MP3 truncado
  nunca entra en la caché; uno truncado de antes se descarta al leerlo.
- Volumen −18 LUFS integrado, pico ≤ −1,5 dBTP, 1x y 2x; la 2x se hace desde el PCM. Silencios internos ≤ 0,40 s.
  (Arreglos B10/B8) El limitador trabaja sobremuestreado ×4 (techo −3 dBFS) y el pico verdadero se MIDE en cada m4a final
  (1x y 2x): la variante que pase de −1,5 dBTP se recodifica (hasta 4 candidatos: techo más bajo y, si pierde > 1 LU, algo más de ganancia) y se queda la que cumple y suena más fuerte. El silencio interno se
  mide por energía, también en las colas de las palabras que mete edge, y se deja en 0,36 s.
- (V-NUEVO-2) Un libro cuyo idioma (`estructura.json` → `idioma`, normalizado: «en-US», «English», «eng» → en) no es
  español y lo lee la voz multilingüe de edge (en, fr, de, it, pt, la, ca, gl, eu, nl, pl, ru, uk, el, ja, zh, ko, ar,
  he, hi, sv, da, no, fi, tr, cs, ro, hu) se lee ENTERO con la voz multilingüe del mismo género que la elegida y sin las
  reglas del español (horas, monedas, miles…); «spa», «es-CO», un código desconocido o ninguno: como español. En
  español, «7:30 a. m.» → «siete y media de la mañana», «5 p. m.» → «cinco de la tarde».
- `cap-NNN.tiempos.json` gana `"versionAudio": 2` y `"envolvente": {"hz": 10, "v": [0..100]}` (energía RMS en dB
  normalizada del audio 1x, un valor cada 100 ms; para la 2x se toman de dos en dos). Ausentes = audio anterior a 0.4.0.
- payload VOZ_CAPITULO opcional `"pronunciacion": [{"de": "Hermione", "a": "Jermáyoni"}, …]` (≤ 500 reglas; `de` ≤ 100
  caracteres y `a` ≤ 120; palabra entera, sin distinguir mayúsculas; las más largas primero). Solo cambia lo que se dice. El audio es
  por archivo y voz (no por usuario): biblioteca-service debe mandar el diccionario del LIBRO y, si cambia, regenerar.
- Caché: la clave sigue siendo sha1(texto que se manda + voz + versión del motor) y la versión del motor NO cambia: solo
  las frases cuyo texto cambia con la capa nueva se vuelven a pedir. El audio ya generado (m4a LISTO) no se regenera:
  sigue sonando como antes (volumen y pausas de 0.3.3) hasta que se regenere ese capítulo.
- (Ronda 3, B17) payload VOZ_CAPITULO opcional **`"regenerar": true`**: si el capítulo ya tiene audio (1x, 2x y
  tiempos), el taller NO pasa `bah_lib_audio` a GENERANDO ni escribe partes: genera el nuevo con el diccionario del
  payload, sustituye los archivos de forma atómica y deja LISTO con la duración nueva. Si falla, el audio anterior sigue
  LISTO (no se marca ERROR ni PENDIENTE). Sin audio que conservar, es una generación normal.
- (Ronda 3, R2-1) Espacio de ancho cero: se decide **por tramo**, no por párrafo. Una racha de 3 o más palabras unidas
  solo por ZWSP se separa con espacio aunque el resto de la frase tenga espacios normales o duros; un ZWSP suelto
  dentro de una palabra («Pala‹ZWSP›bras») se quita. Mismo criterio en el lector (conversión) y en la voz.
- (Ronda 3) Teléfonos sin «+» leídos por grupos: 3-3-4 («300 123 4567», «604 444 5566», también con puntos),
  3-3-2-2 y 3-2-2-2 («601 234 56 78», «912 34 56 78»); 3-3-3 («912 345 678») solo tras «teléfono», «tel.», «móvil»,
  «llama al»… (suelto puede ser una cantidad con espacios de miles). Años seguidos, páginas y cantidades no cambian.
- (Ronda 3, R2-2) **Sonoridad del m4a final**: además del pico, se mide la sonoridad de cada variante (1x y 2x) y, si
  se aparta más de 0,5 LU de −18 en un capítulo de ≥ 3 s, se recodifica corrigiendo a la vez la ganancia (lo que
  falte) y el techo del limitador (lo que sobre de pico), hasta 4 pruebas, sin pasar de +6 dB ni bajar el techo de
  −10 dBFS. Lo que entra al AAC va en s16 (en coma flotante, el AAC de la 2x subía el pico hasta +7 dB). La voz
  multilingüe con que se lee un libro en otro idioma se calibra aparte (`edge.en-US-AndrewMultilingualNeural`…).

