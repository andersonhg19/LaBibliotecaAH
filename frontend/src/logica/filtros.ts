import type { Faceta, FiltroLibrosDTO, Orden, Pestana } from '@tipos'

/*
 * LOS FILTROS DEL CATÁLOGO.
 *
 * El estado de la pantalla es uno solo (EstadoFiltros) y de él salen tres
 * cosas: el cuerpo que se manda a /v1/libros/all, los chips que se pintan
 * (cada uno sabe quitarse a sí mismo) y lo que se guarda por usuario para que
 * al volver la biblioteca esté como la dejó.
 */

export interface EstadoFiltros {
  pestana: Pestana
  texto: string
  autores: string[]
  generos: string[]
  formatos: string[]
  etiquetas: string[]
  /** 0.7.0: sagas (sin distinguir mayúsculas, como el servidor). */
  sagas: string[]
  anioDesde: number | null
  anioHasta: number | null
  calificacionMin: number | null
  conNotas: boolean
  orden: Orden
}

export const FILTROS_INICIALES: EstadoFiltros = {
  pestana: 'TODO',
  texto: '',
  autores: [],
  generos: [],
  formatos: [],
  etiquetas: [],
  sagas: [],
  anioDesde: null,
  anioHasta: null,
  calificacionMin: null,
  conNotas: false,
  orden: 'RECIENTES',
}

/*
 * 0.6.0 · Ya sin rótulos: UNA fila, el estado de tus libros y, tras un filete de latón, las otras listas (los grupos
 * siguen aquí: deciden de qué lado del filete va cada pestaña).
 *
 * 0.5.4 · LA BARRA DEL CATÁLOGO, ORDENADA. Dos grupos de pestañas, cada uno en su fila y con su rótulo:
 *  · «Tu lectura» (el estado de los libros): Todo, Leyendo, Por leer, Para después, Leídos, Abandonados, Sin estado;
 *  · «Más» (otras listas, no estados): Favoritos, Deseos, Documentos.
 * Cada pestaña lleva su cuenta. Debajo, una sola fila de herramientas (Filtros, Orden, Seleccionar, vista).
 * "Todo" sigue PRIMERO (UX-01): es la pestaña por defecto.
 *
 * 0.5.5 · UNA PESTAÑA POR ESTADO, en la misma fila «Tu lectura» (no hay un segundo sistema de filtros: el estado es
 * la pestaña). Las tres nuevas (Para después, Abandonados, Sin estado) son `ocasional`: solo salen si tienen algún
 * libro (o si es la que está abierta), para que la fila no se llene de ceros.
 */
export type GrupoPestana = 'lectura' | 'listas'

export const PESTANAS: { clave: Pestana; nombre: string; grupo: GrupoPestana; ocasional?: boolean }[] = [
  { clave: 'TODO', nombre: 'Todo', grupo: 'lectura' },
  { clave: 'LEYENDO', nombre: 'Leyendo', grupo: 'lectura' },
  { clave: 'POR_LEER', nombre: 'Por leer', grupo: 'lectura' },
  { clave: 'PARA_DESPUES', nombre: 'Para después', grupo: 'lectura', ocasional: true },
  { clave: 'LEIDOS', nombre: 'Leídos', grupo: 'lectura' },
  { clave: 'ABANDONADOS', nombre: 'Abandonados', grupo: 'lectura', ocasional: true },
  { clave: 'SIN_ESTADO', nombre: 'Sin estado', grupo: 'lectura', ocasional: true },
  { clave: 'FAVORITOS', nombre: 'Favoritos', grupo: 'listas' },
  { clave: 'DESEOS', nombre: 'Deseos', grupo: 'listas' },
  { clave: 'DOCUMENTOS', nombre: 'Documentos', grupo: 'listas' },
]

/** Los órdenes, agrupados en la hoja «Ordenar por» (0.5.4): por fecha, por los datos del libro y por tu lectura. */
export type GrupoOrden = 'fecha' | 'datos' | 'lectura'

export const ORDENES: { clave: Orden; nombre: string; grupo: GrupoOrden }[] = [
  { clave: 'RECIENTES', nombre: 'Recién llegados', grupo: 'fecha' },
  { clave: 'ANTIGUOS', nombre: 'Llegados hace más tiempo', grupo: 'fecha' },
  { clave: 'ULTIMO_ABIERTO', nombre: 'Último abierto', grupo: 'fecha' },
  { clave: 'TERMINADO', nombre: 'Terminados (lo último primero)', grupo: 'fecha' },
  { clave: 'TITULO', nombre: 'Título', grupo: 'datos' },
  { clave: 'AUTOR', nombre: 'Autor', grupo: 'datos' },
  { clave: 'ANIO', nombre: 'Año', grupo: 'datos' },
  { clave: 'SAGA', nombre: 'Saga (en su orden)', grupo: 'datos' },
  { clave: 'PROGRESO', nombre: 'Progreso', grupo: 'lectura' },
  { clave: 'CALIFICACION', nombre: 'Calificación', grupo: 'lectura' },
]

export const GRUPOS_ORDEN: { clave: GrupoOrden; nombre: string }[] = [
  { clave: 'fecha', nombre: 'Por fecha' },
  { clave: 'datos', nombre: 'Por el libro' },
  { clave: 'lectura', nombre: 'Por tu lectura' },
]

/** La cuenta de una pestaña (facetas `pestanas`, 0.5.4); null si el servidor aún no la da. */
export function cuentaDe(pestanas: readonly Faceta[] | null | undefined, clave: Pestana): number | null {
  const f = pestanas?.find((p) => p.nombre === clave)
  return f && Number.isFinite(f.n) ? f.n : null
}

/**
 * 0.5.5 · Las pestañas que se pintan: las de siempre, y las ocasionales solo si tienen algo (cuenta > 0) o están
 * abiertas. Sin cuentas todavía (cargando, o un servidor anterior a la 0.5.5), las ocasionales no salen.
 */
export function pestanasVisibles(pestanas: readonly Faceta[] | null | undefined, activa: Pestana): typeof PESTANAS {
  return PESTANAS.filter((p) => !p.ocasional || p.clave === activa || (cuentaDe(pestanas, p.clave) ?? 0) > 0)
}

/**
 * (0.5.2) Cambiar de pestaña. «Leídos» se abre en el orden en que los terminaste (lo último primero): es la lista de
 * tus lecturas. Al salir de «Leídos», ese orden ya no dice nada (los demás no tienen fecha de fin) y se vuelve al de
 * siempre. Los filtros no se tocan.
 */
export function cambiarPestana(e: EstadoFiltros, pestana: Pestana): EstadoFiltros {
  if (pestana === e.pestana) return e
  if (pestana === 'LEIDOS') return { ...e, pestana, orden: 'TERMINADO' }
  return { ...e, pestana, orden: e.orden === 'TERMINADO' ? FILTROS_INICIALES.orden : e.orden }
}

export const TAMANO_PAGINA = 30
/** Lo más que el servidor da en una página (LibroServiceImpl.TAMANO_MAXIMO). */
export const TAMANO_MAXIMO_SERVIDOR = 200

/**
 * PONER AL DÍA LO QUE YA SE VE (auditoría H06). Al volver de una ficha, el catálogo se refresca; antes pedía solo la
 * primera página y se perdían las demás ya cargadas (y el sitio donde ibas). Ahora se piden de una vez todas las
 * páginas cargadas (con el tope del servidor) y luego «cargar más» sigue desde ahí.
 */
export function refrescoDePaginas(paginaActual: number): { size: number } {
  return { size: Math.min(TAMANO_MAXIMO_SERVIDOR, (Math.max(0, paginaActual) + 1) * TAMANO_PAGINA) }
}

/** Tras un refresco de `recibidos` libros (de `size` pedidos), en qué página va el catálogo y cuántas hay. */
export function paginasTrasRefresco(
  recibidos: number,
  size: number,
  totalElementos: number | null | undefined,
): { pagina: number; totalPaginas: number } {
  const pagina = Math.max(0, Math.ceil(recibidos / TAMANO_PAGINA) - 1)
  if (totalElementos != null) return { pagina, totalPaginas: Math.max(1, Math.ceil(totalElementos / TAMANO_PAGINA)) }
  // Sin el total: si llegó la página entera puede haber más.
  return { pagina, totalPaginas: recibidos < size ? pagina + 1 : pagina + 2 }
}

/** El cuerpo de /v1/libros/all: solo lo que filtra de verdad (sin listas vacías ni nulos). */
export function aFiltroDTO(e: EstadoFiltros, page = 0, size = TAMANO_PAGINA): FiltroLibrosDTO {
  const f: FiltroLibrosDTO = { pestana: e.pestana, orden: e.orden, page, size }
  const texto = e.texto.trim()
  if (texto) f.texto = texto
  if (e.autores.length) f.autores = [...e.autores]
  if (e.generos.length) f.generos = [...e.generos]
  if (e.formatos.length) f.formatos = [...e.formatos]
  if (e.etiquetas.length) f.etiquetas = [...e.etiquetas]
  if (e.sagas.length) f.sagas = [...e.sagas]
  if (e.anioDesde != null) f.anioDesde = e.anioDesde
  if (e.anioHasta != null) f.anioHasta = e.anioHasta
  if (e.calificacionMin != null) f.calificacionMin = e.calificacionMin
  if (e.conNotas) f.conNotas = true
  return f
}

/** Pone o quita un valor de una lista (chip de selección múltiple). */
export function alternar(lista: string[], valor: string): string[] {
  return lista.includes(valor) ? lista.filter((v) => v !== valor) : [...lista, valor]
}

export interface Chip {
  clave: string
  etiqueta: string
  quitar: (e: EstadoFiltros) => EstadoFiltros
}

/** Los filtros activos como chips (la pestaña, el orden y el texto no cuentan: tienen su propio control). */
export function chipsActivos(e: EstadoFiltros): Chip[] {
  const chips: Chip[] = []
  const lista = (campo: 'autores' | 'generos' | 'formatos' | 'etiquetas' | 'sagas', prefijo: string) =>
    e[campo].forEach((v) =>
      chips.push({
        clave: `${campo}:${v}`,
        etiqueta: `${prefijo}${v}`,
        quitar: (x) => ({ ...x, [campo]: x[campo].filter((y) => y !== v) }),
      }),
    )
  lista('autores', '')
  lista('generos', '')
  lista('formatos', '')
  lista('etiquetas', '#')
  lista('sagas', 'Saga: ')
  if (e.anioDesde != null || e.anioHasta != null) {
    const desde = e.anioDesde ?? '…'
    const hasta = e.anioHasta ?? '…'
    chips.push({
      clave: 'anio',
      etiqueta:
        e.anioDesde != null && e.anioHasta != null && e.anioDesde === e.anioHasta
          ? `Año ${desde}`
          : `Años ${desde}–${hasta}`,
      quitar: (x) => ({ ...x, anioDesde: null, anioHasta: null }),
    })
  }
  if (e.calificacionMin != null) {
    chips.push({
      clave: 'calificacion',
      etiqueta: `${e.calificacionMin}★ o más`,
      quitar: (x) => ({ ...x, calificacionMin: null }),
    })
  }
  if (e.conNotas) chips.push({ clave: 'notas', etiqueta: 'Con notas', quitar: (x) => ({ ...x, conNotas: false }) })
  return chips
}

export const contarFiltros = (e: EstadoFiltros) => chipsActivos(e).length

/** Quita los filtros (no la pestaña ni el orden: esos son "dónde estoy", no "qué busco"). */
export const limpiarFiltros = (e: EstadoFiltros): EstadoFiltros => ({
  ...FILTROS_INICIALES,
  pestana: e.pestana,
  orden: e.orden,
})

/** Clave de almacenamiento: los filtros se recuerdan POR USUARIO (Anderson y Samy comparten PC). */
export const claveFiltros = (userId: string | number | undefined | null) =>
  `@biblioteca_ah_filtros_${userId ?? 'anonimo'}`

const esListaDeTexto = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string')
const esNumeroONulo = (v: unknown) => v === null || (typeof v === 'number' && Number.isFinite(v))

/**
 * Lee lo guardado sin fiarse: un valor viejo o corrupto no puede romper la
 * biblioteca. Lo que no se reconoce cae al valor inicial.
 */
export function leerFiltrosGuardados(json: string | null | undefined): EstadoFiltros {
  if (!json) return FILTROS_INICIALES
  try {
    const g = JSON.parse(json)
    if (!g || typeof g !== 'object') return FILTROS_INICIALES
    const r: EstadoFiltros = { ...FILTROS_INICIALES }
    if (PESTANAS.some((p) => p.clave === g.pestana)) r.pestana = g.pestana
    if (ORDENES.some((o) => o.clave === g.orden)) r.orden = g.orden
    if (typeof g.texto === 'string') r.texto = g.texto
    ;(['autores', 'generos', 'formatos', 'etiquetas', 'sagas'] as const).forEach((c) => {
      if (esListaDeTexto(g[c])) r[c] = g[c]
    })
    ;(['anioDesde', 'anioHasta', 'calificacionMin'] as const).forEach((c) => {
      if (esNumeroONulo(g[c])) r[c] = g[c]
    })
    if (typeof g.conNotas === 'boolean') r.conNotas = g.conNotas
    return r
  } catch {
    return FILTROS_INICIALES
  }
}

/*
 * 0.6.0 · LA HOJA DE FILTROS, PLEGADA. Cada sección enseña pocos valores (los de más libros, que ya vienen primero)
 * y «Ver los N» despliega el resto; lo elegido se ve SIEMPRE aunque esté más abajo. Con texto en el buscador de la
 * sección salen todos los que coinciden (sin tildes ni mayúsculas).
 */
const sinTildes = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export function valoresALaVista(
  valores: readonly string[],
  activos: readonly string[],
  { limite, todos = false, busca = '' }: { limite: number; todos?: boolean; busca?: string },
): { valores: string[]; ocultos: number } {
  const q = sinTildes(busca.trim())
  if (q) return { valores: valores.filter((v) => sinTildes(v).includes(q)), ocultos: 0 }
  if (todos || valores.length <= limite) return { valores: [...valores], ocultos: 0 }
  const primeros = new Set(valores.slice(0, limite))
  const vista = valores.filter((v) => primeros.has(v) || activos.includes(v))
  return { valores: vista, ocultos: valores.length - vista.length }
}

/** Lo elegido en «Año», para la cabecera de su sección (vacío si nada). */
export function resumenAnios(e: Pick<EstadoFiltros, 'anioDesde' | 'anioHasta'>): string {
  if (e.anioDesde == null && e.anioHasta == null) return ''
  if (e.anioDesde != null && e.anioDesde === e.anioHasta) return String(e.anioDesde)
  return `${e.anioDesde ?? '…'}–${e.anioHasta ?? '…'}`
}

/** Lo elegido en «Calificación y notas». */
export function resumenValoracion(e: Pick<EstadoFiltros, 'calificacionMin' | 'conNotas'>): string {
  const partes: string[] = []
  if (e.calificacionMin != null) partes.push(`${String(e.calificacionMin).replace('.', ',')}★ o más`)
  if (e.conNotas) partes.push('con notas')
  return partes.join(' · ')
}

/**
 * El botón del pie de la hoja de filtros: cuántos libros vas a ver. La lista de detrás ya se filtra en vivo, así que
 * la cuenta es la suya (mientras llega la nueva se queda la anterior: no parpadea).
 */
export function textoVerLibros(total: number | null): string {
  if (total == null) return 'Ver libros'
  if (total === 0) return 'Ningún libro coincide'
  return total === 1 ? 'Ver 1 libro' : `Ver ${total} libros`
}
