import type { EjemplarDTO, FacetasDTO, FiltroLibrosDTO, PageDTO } from '@tipos'

/*
 * Lo que hace biblioteca-service con FiltroLibrosDTO, reproducido en memoria
 * para el modo demostración. También sirve de especificación ejecutable de lo
 * que la pantalla espera del servidor (ver consulta.test.ts).
 */

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export function cumplePestana(l: EjemplarDTO, p: FiltroLibrosDTO['pestana']): boolean {
  switch (p) {
    case 'LEYENDO':
      return l.tipo === 'LIBRO' && l.estado === 'LEYENDO'
    case 'POR_LEER':
      return l.tipo === 'LIBRO' && l.estado === 'POR_LEER'
    case 'LEIDOS':
      return l.tipo === 'LIBRO' && l.estado === 'LEIDO'
    // 0.5.5: una pestaña por estado, como el servidor (solo libros).
    case 'PARA_DESPUES':
      return l.tipo === 'LIBRO' && l.estado === 'PARA_DESPUES'
    case 'ABANDONADOS':
      return l.tipo === 'LIBRO' && l.estado === 'ABANDONADO'
    case 'SIN_ESTADO':
      return l.tipo === 'LIBRO' && l.estado === 'SIN_ESTADO'
    case 'FAVORITOS':
      return l.favorito
    case 'DESEOS':
      return l.tipo === 'DESEO'
    case 'DOCUMENTOS':
      return l.tipo === 'DOCUMENTO'
    case 'TODO':
    default:
      // Como el servidor (QA BI-12): «Todo» son los libros; deseos y documentos tienen su pestaña.
      return l.tipo === 'LIBRO'
  }
}

export function cumpleFiltro(l: EjemplarDTO, f: FiltroLibrosDTO): boolean {
  if (!cumplePestana(l, f.pestana)) return false
  if (f.texto) {
    const t = norm(f.texto)
    const enTexto = [l.titulo, l.subtitulo ?? '', ...l.autores, l.sinopsis ?? '', ...l.etiquetas, ...l.generos].some(
      (x) => norm(x).includes(t),
    )
    if (!enTexto) return false
  }
  if (f.autores?.length && !l.autores.some((a) => f.autores!.includes(a))) return false
  if (f.generos?.length && !l.generos.some((g) => f.generos!.includes(g))) return false
  if (f.etiquetas?.length && !l.etiquetas.some((g) => f.etiquetas!.includes(g))) return false
  // 0.7.0: sagas sin distinguir mayúsculas, como el servidor.
  if (f.sagas?.length && !(l.saga && f.sagas.some((s) => s.toLowerCase() === l.saga!.toLowerCase()))) return false
  if (f.formatos?.length && (!l.formatoOriginal || !f.formatos.includes(l.formatoOriginal))) return false
  if (f.anioDesde != null && (l.anio == null || l.anio < f.anioDesde)) return false
  if (f.anioHasta != null && (l.anio == null || l.anio > f.anioHasta)) return false
  if (f.calificacionMin != null && (l.calificacion == null || l.calificacion < f.calificacionMin)) return false
  if (f.conNotas && !(l.nNotas > 0)) return false
  return true
}

const fecha = (s: string | null) => (s ? Date.parse(s) : 0)
const textoOrden = (a: string, b: string) => a.localeCompare(b, 'es', { sensitivity: 'base' })

export function comparador(orden: FiltroLibrosDTO['orden']): (a: EjemplarDTO, b: EjemplarDTO) => number {
  switch (orden) {
    case 'ANTIGUOS':
      return (a, b) => fecha(a.fechaLlegada) - fecha(b.fechaLlegada)
    case 'ULTIMO_ABIERTO':
      return (a, b) =>
        fecha(b.ultimaApertura) - fecha(a.ultimaApertura) || fecha(b.fechaLlegada) - fecha(a.fechaLlegada)
    case 'TITULO':
      return (a, b) => textoOrden(a.titulo, b.titulo)
    case 'AUTOR':
      return (a, b) => textoOrden(a.autores[0] ?? '￿', b.autores[0] ?? '￿') || textoOrden(a.titulo, b.titulo)
    case 'ANIO':
      return (a, b) => (a.anio ?? 99999) - (b.anio ?? 99999)
    case 'PROGRESO':
      return (a, b) => b.porcentaje - a.porcentaje
    case 'CALIFICACION':
      return (a, b) => (b.calificacion ?? -1) - (a.calificacion ?? -1)
    case 'TERMINADO':
      // Como el servidor (0.5.2): fecha de fin, lo último primero; sin fecha, al final.
      return (a, b) =>
        (b.fechaFin ? 1 : 0) - (a.fechaFin ? 1 : 0) ||
        fecha(b.fechaFin) - fecha(a.fechaFin) ||
        fecha(b.fechaLlegada) - fecha(a.fechaLlegada)
    case 'SAGA':
      // 0.7.0: cada saga junta y en su orden (sin número, al final de la suya); los sueltos al final.
      return (a, b) =>
        (a.saga ? 0 : 1) - (b.saga ? 0 : 1) ||
        textoOrden(a.saga ?? '', b.saga ?? '') ||
        (a.numeroSaga ?? Infinity) - (b.numeroSaga ?? Infinity) ||
        textoOrden(a.titulo, b.titulo)
    case 'RECIENTES':
    default:
      return (a, b) => fecha(b.fechaLlegada) - fecha(a.fechaLlegada)
  }
}

export function consultar(libros: EjemplarDTO[], f: FiltroLibrosDTO): PageDTO<EjemplarDTO> {
  const size = Math.max(1, f.size ?? 30)
  const page = Math.max(0, f.page ?? 0)
  const todos = libros.filter((l) => cumpleFiltro(l, f)).sort(comparador(f.orden))
  return {
    page,
    size,
    totalElements: todos.length,
    totalPage: Math.max(1, Math.ceil(todos.length / size)),
    list: todos.slice(page * size, page * size + size),
  }
}

/** 0.7.0: como el servidor, una saga escrita con otras mayúsculas es la misma (se nombra con la primera vista). */
function sagasDe(libros: EjemplarDTO[]) {
  const m = new Map<string, { nombre: string; n: number }>()
  libros.forEach((l) => {
    if (!l.saga) return
    const k = l.saga.toLowerCase()
    const ya = m.get(k)
    if (ya) ya.n++
    else m.set(k, { nombre: l.saga, n: 1 })
  })
  return [...m.values()].sort((a, b) => textoOrden(a.nombre, b.nombre))
}

export function facetas(libros: EjemplarDTO[]): FacetasDTO {
  const contar = (valores: (string | number | null | undefined)[]) => {
    const m = new Map<string, number>()
    valores.forEach((v) => {
      if (v == null || v === '') return
      const k = String(v)
      m.set(k, (m.get(k) ?? 0) + 1)
    })
    return [...m.entries()]
      .map(([nombre, n]) => ({ nombre, n }))
      .sort((a, b) => b.n - a.n || textoOrden(a.nombre, b.nombre))
  }
  return {
    autores: contar(libros.flatMap((l) => l.autores)),
    generos: contar(libros.flatMap((l) => l.generos)),
    anios: contar(libros.map((l) => l.anio)).sort((a, b) => Number(a.nombre) - Number(b.nombre)),
    formatos: contar(libros.map((l) => l.formatoOriginal)),
    etiquetas: contar(libros.flatMap((l) => l.etiquetas)),
    sagas: sagasDe(libros),
    pestanas: PESTANAS_CUENTA.map((p) => ({
      nombre: p,
      n: libros.filter((l) => cumplePestana(l, p)).length,
    })),
  }
}

/** 0.5.4: las pestañas que llevan cuenta en el catálogo (como el servidor; 0.5.5: una por estado). */
const PESTANAS_CUENTA = [
  'TODO',
  'LEYENDO',
  'POR_LEER',
  'LEIDOS',
  'FAVORITOS',
  'DESEOS',
  'DOCUMENTOS',
  'PARA_DESPUES',
  'ABANDONADOS',
  'SIN_ESTADO',
] as const
