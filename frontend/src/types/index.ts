// ============================================================================
// Respuesta genérica (convención heredada de Oh Churus)
// ============================================================================
export interface ResultDTO<T> {
  correct: boolean
  message: string
  errorCode: number
  object: T
  /**
   * La pone el service worker (public/sw.js) cuando la respuesta NO vino de la red sino de su copia (sin red, o
   * red lenta): vale para pintar, pero no es la verdad de ahora (p. ej. no se borran copias de libros con ella).
   */
  deCopia?: boolean
}

export interface PageDTO<T> {
  page: number
  size: number
  totalPage: number
  totalElements?: number
  list: T[]
}

// ============================================================================
// Auth y administración (copia propia del módulo de Oh Churus, decisión D1)
// ============================================================================
export interface AuthResponse {
  token: string
  userId: string
  name: string
  email: string
  /** Nombre de usuario con el que también se entra (auth V3). */
  alias?: string
  roles?: string[]
}

/** `usuario` es el correo O el alias; el backend acepta aún `email` como sinónimo. */
export interface LoginRequest {
  usuario: string
  password: string
}

export interface RegisterRequest {
  name: string
  email: string
  alias: string
  password: string
}

export interface ResultUserDTO {
  id: string
  name: string
  email: string
  alias?: string
  active?: boolean
}

export interface UserFilter {
  name?: string
  email?: string
  page?: number
  size?: number
}

export interface AdminUser {
  id: number
  name: string
  email: string
  alias?: string
  active: boolean
  roles: string[]
  createdAt?: string
  updatedAt?: string
}

export interface Rol {
  id: number
  name: string
  description?: string
  active: boolean
  usuarios: number
}

export interface PaginaDeModulo {
  id: number
  code: string
  name: string
  route: string
  icon?: string
  inMenu: boolean
  sortOrder: number
  active: boolean
}

export interface ModuloAdmin {
  id: number
  code: string
  name: string
  icon?: string
  sortOrder: number
  active: boolean
  pages: PaginaDeModulo[]
}

export interface PermisoDeRol {
  pageId: number
  moduleCode: string
  pageCode: string
  pageName: string
  canRead: boolean
  canCreate: boolean
  canUpdate: boolean
  canDelete: boolean
}

export interface LineaDeAuditoria {
  id: number
  actorUserId?: number
  actorEmail?: string
  entityType: string
  entityId?: number
  action: string
  details?: string
  occurredAt: string
}

// ============================================================================
// Biblioteca (contratos.md §9)
// ============================================================================
export type TipoEjemplar = 'LIBRO' | 'DOCUMENTO' | 'DESEO'
/**
 * 0.5.4: SIN_ESTADO es lo que tiene un libro recién llegado; «Por leer» (POR_LEER) es una elección.
 * 0.5.5: «Para después» (PARA_DESPUES), pendientes de menor interés; como «Por leer», sin copia en el dispositivo.
 */
export type EstadoLectura = 'POR_LEER' | 'PARA_DESPUES' | 'LEYENDO' | 'LEIDO' | 'ABANDONADO' | 'SIN_ESTADO'
/** Formato del original (contrato v1.6: documentos de texto, ofimática y hojas de cálculo). */
export type Formato =
  | 'EPUB'
  | 'PDF'
  | 'DOCX'
  | 'DOC'
  | 'TXT'
  | 'MD'
  | 'HTML'
  | 'RTF'
  | 'ODT'
  | 'PPTX'
  | 'XLSX'
  | 'XLS'
  | 'ODS'
  | 'CSV'
  | 'JSON'
  | 'YAML'
  | 'LOG'
export type EstadoConversion = 'PENDIENTE' | 'PROCESANDO' | 'LISTO' | 'ERROR'
export type FuenteMetadatos = 'NOMBRE_ARCHIVO' | 'ARCHIVO' | 'MANUAL' | 'OPEN_LIBRARY' | 'IA'

export interface EjemplarDTO {
  id: string
  archivoId: string | null
  tipo: TipoEjemplar
  estado: EstadoLectura
  titulo: string
  subtitulo: string | null
  autores: string[]
  anio: number | null
  editorial: string | null
  idioma: string | null
  isbn: string | null
  sinopsis: string | null
  generos: string[]
  etiquetas: string[]
  calificacion: number | null
  favorito: boolean
  formatoOriginal: Formato | null
  estadoConversion: EstadoConversion | null
  tienePortada: boolean
  minutosEstimados: number | null
  porcentaje: number
  fechaLlegada: string
  ultimaApertura: string | null
  /** v1.12 (0.6.0): cuándo se empezó (primera vez en LEYENDO, o al releer). Ausente en servidores anteriores. */
  fechaInicio?: string | null
  fechaFin: string | null
  nNotas: number
  fuenteMetadatos: FuenteMetadatos
  /** Nota de un deseo ("regalo de cumpleaños"); contrato v1.2 (BI-15). */
  nota?: string | null
  /** v1.2, solo en la respuesta de /subir: ese archivo ya estaba en tu biblioteca (BI-16). */
  yaLoTenias?: boolean
  /** v1.6: carpeta del archivador donde está el documento (null = raíz; los libros siempre null). */
  carpetaId?: string | null
  /**
   * 0.5.0 (contrato C11): libro «solo registro», apuntado sin archivo (para la lista de lo leído).
   * No se lee, no se escucha ni se prepara voz. Ausente en servidores anteriores = false.
   */
  sinArchivo?: boolean
  /** v1.13 (0.7.0): portada propia (elegida en «Buscar datos»); manda sobre la del archivo. */
  portadaPropia?: boolean
  /** Revisión 0.7.1: versión de la portada propia (cambia al aplicar otra) para la URL `?v=`. */
  portadaVersion?: number | null
  /** v1.13 (0.7.0): saga o serie (null = suelto) y su lugar en ella (admite 1.5; null = sin número). */
  saga?: string | null
  numeroSaga?: number | null
  /** v1.15 (0.7.3): cuántos libros tiene la saga (Wikidata) para «Libro 2 de 5»; null o ausente = no se sabe. */
  totalSaga?: number | null
}

/** v1.13 (0.7.0): un candidato de «Buscar datos» (Open Library). Nada se guarda al buscar. */
export interface CandidatoDatosDTO {
  clave: string | null
  titulo: string | null
  subtitulo: string | null
  autores: string[]
  anio: number | null
  editorial: string | null
  isbn: string | null
  sinopsis: string | null
  generos: string[]
  saga: string | null
  numeroSaga: number | null
  portadaId: number | null
  /** `data:image/jpeg;base64,…` pequeña (la web no carga imágenes de fuera). */
  portadaMiniatura: string | null
}

/**
 * v1.14 (0.7.2): datos encontrados solos para un libro (al subirlo o en «completar biblioteca») sin la seguridad de
 * aplicarlos (`POST /libros/datos/sugerencia/{id}`; null si no hay). La ficha los ofrece para revisar.
 */
export interface SugerenciaDatosDTO {
  motivo: string
  confianza: 'MEDIA'
  candidato: CandidatoDatosDTO
}

/** v1.14 (0.7.2): ¿completar solos los datos de los libros nuevos? (`/libros/datos/ajuste`, por defecto sí). */
export interface AjusteDatosDTO {
  completarDatos: boolean
}

/** v1.13 (0.7.0): lo elegido de un candidato (`POST /libros/datos/aplicar`). */
export interface AplicarDatosDTO {
  datos: GuardarEjemplarDTO
  portadaId?: number
}

/** 0.5.0 (C11): `POST /v1/libros/registro`, apuntar un libro que ya leíste sin subir el archivo. */
export interface RegistroLibroDTO {
  titulo: string
  autores: string[]
  /** Por defecto LEIDO; también POR_LEER, PARA_DESPUES, LEYENDO o ABANDONADO. */
  estado: EstadoLectura
  /** Cuándo lo terminaste (instante ISO, 00:00 UTC del día elegido); solo con LEIDO; null = no se sabe. */
  fechaFin: string | null
  calificacion: number | null
  nota: string | null
}

export interface CapituloResumen {
  indice: number
  titulo: string
  minutos: number
  /*
   * 0.4.0 (contrato C3): lo que sabe el taller de cada sección. Todo opcional:
   * los libros v1 sin reclasificar no lo traen y la web numera por los títulos.
   */
  /** «capitulo», «parte», «prologo», «notas»… */
  tipo?: string | null
  region?: 'antes' | 'cuerpo' | 'despues' | null
  /** Número visible («01»); null = sin número. Ausente = libro v1. */
  numero?: number | null
  /** Si entra en el audiolibro (preferencia del usuario, o el defecto). Ausente = sí. */
  enVoz?: boolean
  enVozPorDefecto?: boolean
  /** Minutos que de verdad lee la voz (sin notas ni tablas). */
  minutosVoz?: number | null
}

export interface EjemplarDetalleDTO extends EjemplarDTO {
  capitulos: CapituloResumen[]
  progreso: ProgresoDTO | null
}

/** 0.5.5: PARA_DESPUES, ABANDONADOS y SIN_ESTADO: una pestaña por cada estado de lectura. */
export type Pestana =
  | 'TODO'
  | 'LEYENDO'
  | 'POR_LEER'
  | 'PARA_DESPUES'
  | 'LEIDOS'
  | 'ABANDONADOS'
  | 'SIN_ESTADO'
  | 'FAVORITOS'
  | 'DESEOS'
  | 'DOCUMENTOS'
export type Orden =
  | 'RECIENTES'
  | 'ANTIGUOS'
  | 'ULTIMO_ABIERTO'
  | 'TITULO'
  | 'AUTOR'
  | 'ANIO'
  | 'PROGRESO'
  | 'CALIFICACION'
  /** 0.5.2: lo leído por la fecha en que se terminó (lo último primero; sin fecha, al final). */
  | 'TERMINADO'
  /** 0.7.0: por saga y, dentro de cada una, por su número (los sueltos al final). */
  | 'SAGA'

export interface FiltroLibrosDTO {
  pestana?: Pestana
  texto?: string
  autores?: string[]
  generos?: string[]
  formatos?: string[]
  etiquetas?: string[]
  /** 0.7.0 (v1.13): sagas, sin distinguir mayúsculas. */
  sagas?: string[]
  anioDesde?: number
  anioHasta?: number
  calificacionMin?: number
  conNotas?: boolean
  orden?: Orden
  page?: number
  size?: number
}

export interface GuardarEjemplarDTO {
  id: string
  titulo?: string
  /** v1.2: ausente = no se toca; null = se vacía. */
  autores?: string[] | null
  anio?: number | null
  editorial?: string | null
  sinopsis?: string | null
  generos?: string[] | null
  etiquetas?: string[] | null
  estado?: EstadoLectura
  calificacion?: number | null
  favorito?: boolean
  tipo?: TipoEjemplar
  /** v1.13 (0.7.0): null = vaciar (el número se va con la saga). */
  saga?: string | null
  numeroSaga?: number | null
  /** v1.13 (0.7.0): ISBN-10 o 13; guiones y espacios se quitan. */
  isbn?: string | null
}

export interface Faceta {
  nombre: string
  n: number
}

export interface FacetasDTO {
  autores: Faceta[]
  generos: Faceta[]
  anios: Faceta[]
  formatos: Faceta[]
  etiquetas: Faceta[]
  /** 0.7.0 (v1.13): sagas con cuántos libros tienes de cada una. Ausente en servidores anteriores. */
  sagas?: Faceta[]
  /** 0.5.4: cuántos hay en CADA pestaña (nombre = la pestaña), sea cual sea la pedida. */
  pestanas?: Faceta[]
}

/** 0.5.4: el mismo cambio para varios libros (POST /libros/lote). Etiquetas y colecciones se añaden. */
export interface LoteLibrosDTO {
  ids: string[]
  estado?: EstadoLectura
  etiquetas?: string[]
  estantes?: string[]
}

export type ModoProgreso = 'VISTA' | 'VOZ'

export interface ProgresoDTO {
  ejemplarId: string
  capitulo: number
  fraseId: string | null
  cfi: string | null
  posicionAudioSeg: number | null
  vozId: string | null
  velocidad: number | null
  porcentaje: number
  modo: ModoProgreso
  dispositivo: string | null
  actualizadoEn: string
}

export type TipoAnotacion = 'RESALTADO' | 'NOTA' | 'MARCADOR'

export interface AnotacionDTO {
  id?: string
  ejemplarId: string
  tipo: TipoAnotacion
  color: string | null
  cfi: string | null
  fraseInicio: string | null
  offsetInicio: number | null
  fraseFin: string | null
  offsetFin: number | null
  versionTexto: number | null
  textoCitado: string | null
  prefijo: string | null
  sufijo: string | null
  nota: string | null
  capitulo: number | null
  creado?: string
  editado?: string
}

export interface ComentarioDTO {
  id?: string
  ejemplarId: string
  texto: string
  creado?: string
}

export type TipoEstante = 'FAVORITOS' | 'COLECCION'

export interface EstanteDTO {
  id: string
  nombre: string
  tipo: TipoEstante
  colorMadera: string | null
  nLibros: number
}

/**
 * 0.7.4 (contrato v1.16): POST /libros/entrada. Lo que pinta la entrada (colecciones, sin filtros) en una sola
 * respuesta: las mismas páginas que /libros/all con LEYENDO (0, 20), POR_LEER (0, 24) y TODO+RECIENTES (0, 48), y
 * los estantes de /estantes/all (FAVORITOS primero) con sus libros en orden.
 */
export interface EntradaDTO {
  leyendo: PageDTO<EjemplarDTO>
  porLeer: PageDTO<EjemplarDTO>
  recientes: PageDTO<EjemplarDTO>
  estantes: { estante: EstanteDTO; libros: EjemplarDTO[] }[]
}

// ---------------------------------------------------------------- archivador (contrato v1.6)
export type OrdenCarpeta = 'NOMBRE' | 'RECIENTES' | 'ANTIGUOS'

/** Una carpeta del archivador: documentos de todo su subárbol y subcarpetas directas. */
export interface CarpetaDTO {
  id: string
  nombre: string
  padreId: string | null
  nDocumentos: number
  nSubcarpetas: number
}

/** Lo que se ve al abrir una carpeta (o la raíz), o el resultado de buscar dentro. */
export interface CarpetaContenidoDTO {
  carpeta: CarpetaDTO | null
  ruta: CarpetaDTO[]
  subcarpetas: CarpetaDTO[]
  documentos: EjemplarDTO[]
  totalDocumentos: number
  busqueda: boolean
  recortado: boolean
  /** Solo al buscar: carpetaId → "Proyectos / 2026". */
  ubicaciones: Record<string, string>
}

export interface CarpetaBorradaDTO {
  documentosMovidos: number
  carpetasMovidas: number
  documentosRetirados: number
  carpetasBorradas: number
}

export interface VozDTO {
  id: string
  nombre: string
  pais: string
  genero: string
  motor: string
  porDefecto: boolean
}

/** contratos.md v1.1: CONVIRTIENDO / ERROR_CONVERSION cuando el libro aun no esta LISTO (no se encola voz). */
export type EstadoAudio = 'PENDIENTE' | 'GENERANDO' | 'LISTO' | 'ERROR' | 'CONVIRTIENDO' | 'ERROR_CONVERSION'

export interface EstadoAudioDTO {
  estado: EstadoAudio
  duracionSeg: number | null
  url1x: string | null
  url2x: string | null
  urlTiempos: string | null
  /** v1.2: por qué falló el capítulo, en texto humano (cuando `estado` es ERROR). */
  error?: string | null
  /** Opcional (aún no en el contrato): segundos estimados hasta que esté LISTO. */
  estimadoSeg?: number | null
  /** v1.5: con PENDIENTE/GENERANDO, el manifiesto de partes ya reproducibles (contratos §6 bis), o null. */
  urlPartes?: string | null
}

/** v1.5: una parte reproducible del capítulo que aún se genera (tiempos en la línea 1x del capítulo). */
export interface ParteAudio {
  n: number
  archivo: string
  t0: number
  t1: number
}

/** v1.5: cap-NNN.partes.json (contratos §6 bis). `frases` = tiempos de las frases de las partes ya escritas. */
export interface PartesCapitulo {
  versionFormato: number
  capitulo: number
  vozId: string
  completo: boolean
  duracionEstimada: number
  partes: ParteAudio[]
  frases: FraseTiempo[]
}

/** cap-NNN.tiempos.json (contratos §6). Palabras: [inicioChar, finChar, t0, t1]. */
export interface FraseTiempo {
  id: string
  t0: number
  t1: number
  palabras: [number, number, number, number][]
}

export interface TiemposCapitulo {
  capitulo: number
  vozId: string
  duracion: number
  frases: FraseTiempo[]
  /** 0.4.0 (contrato C7, opcional): energía de la voz del audio 1x, `hz` muestras por segundo, 0–100. */
  envolvente?: { hz: number; v: number[] }
}

/** Traducción de un trozo de texto (POST /v1/traducir). */
export interface TraduccionDTO {
  traduccion: string
  origenDetectado: string | null
}

/** Traducción por frase de un capítulo (POST /v1/traducir/capitulo); si PENDIENTE, volver a preguntar. */
export interface TraduccionCapituloDTO {
  estado: 'LISTO' | 'PENDIENTE' | 'ERROR'
  frases: { id: string; texto: string }[]
  error?: string | null
}

/** 0.4.0 · GET /v1/voz/preparar-libro (contrato C5): cómo va la preparación del libro entero. */
export interface PreparacionLibroDTO {
  total: number
  listos: number
  enCola: number
  error: number
}

/** B17 · Una palabra del diccionario de pronunciación del libro: cómo está escrita y cómo la dice la voz. */
export interface EntradaPronunciacion {
  de: string
  a: string
}

/** B17 · GET/PUT /v1/ejemplares/{id}/pronunciacion: el diccionario del libro y cuántos capítulos se rehacen. */
export interface PronunciacionDTO {
  entradas: EntradaPronunciacion[]
  regenerando: number
}

/** 0.4.0 · GET /v1/estado-casa (contrato C6). */
export interface EstadoCasaDTO {
  taller: 'OK' | 'LENTO' | 'CAIDO'
  traductor: 'OK' | 'CAIDO'
  disco: 'OK' | 'DESCONECTADO'
  colaVoz: number
  mensaje: string | null
}

/** 0.4.0 · POST /v1/sesiones/latido (contrato C4). */
export type ModoSesion = 'LECTURA' | 'VOZ'
export interface LatidoDTO {
  ejemplarId: string
  modo: ModoSesion
  /** uuid que genera el cliente al empezar la sesión. */
  sesionId?: string
  capitulo: number
  posicion: number
  /** Segundos desde el latido anterior (0..120). */
  segundos: number
  dispositivo?: string
}
export interface LatidoRespuestaDTO {
  sesionId: string
  segundosTotales: number
}

/** 0.4.0 · GET /v1/sesiones/resumen (contrato C4). */
export interface ResumenSesionesDTO {
  minutosLectura: number
  minutosVoz: number
  dias: { fecha: string; minutos: number }[]
  rachaActual: number
  rachaMaxima: number
  /** De más a menos minutos. El título viene del servidor (C4); en servidores anteriores, ausente. */
  libros: { ejemplarId: string; titulo?: string | null; minutos: number }[]
}
