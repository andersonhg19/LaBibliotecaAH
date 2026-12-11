import { fechaCasa } from '@logica/estadisticas'

/*
 * LA META DEL AÑO Y «TU AÑO EN LIBROS» (magia de la UI, documentación/magia-ui.md).
 *
 * Todo sale de lo que ya hay en el servidor, sin rutas nuevas:
 *   · los libros terminados este año: la pestaña «Leídos» (`/libros/all`) con su `fechaFin`;
 *   · los minutos, los días y la racha del año: `/sesiones/resumen` del 1 de enero a hoy (C4, hasta 366 días).
 * La meta (cuántos libros quieres leer este año) es tuya y vive en el dispositivo, como las demás preferencias.
 *
 * Funciones puras, en la hora de la casa (America/Bogota).
 */

export const META_POR_DEFECTO = 12
export const META_MIN = 1
export const META_MAX = 365

/** La meta, entera y dentro de 1..365 (lo que no es un número, la de por defecto). */
export function acotarMeta(n: unknown): number {
  const v = Math.round(Number(n))
  if (!Number.isFinite(v)) return META_POR_DEFECTO
  return Math.max(META_MIN, Math.min(META_MAX, v))
}

/** El año en la casa. */
export const anioCasa = (ahora: Date = new Date()): number => Number(fechaCasa(ahora).slice(0, 4))

/** Qué día del año es hoy en la casa (1..366) y cuántos tiene el año. */
export function diaDelAnio(ahora: Date = new Date()): { dia: number; total: number } {
  const hoy = fechaCasa(ahora)
  const anio = Number(hoy.slice(0, 4))
  const inicio = Date.UTC(anio, 0, 1)
  const dia = Math.round((Date.parse(`${hoy}T00:00:00Z`) - inicio) / 86_400_000) + 1
  const total = Math.round((Date.UTC(anio + 1, 0, 1) - inicio) / 86_400_000)
  return { dia, total }
}

/**
 * El día (AAAA-MM-DD) en que se terminó un libro. Un «Ya lo leí» con fecha a mano llega como las 00:00 UTC del día elegido
 * (C11): ese día vale tal cual (en Bogotá serían las 7 de la tarde del día anterior y un 1 de enero contaría en el
 * año viejo). Un fin real (la voz o el lector) va con su hora y se mira en la hora de la casa.
 */
export function fechaDeFin(iso: string | null | undefined): string | null {
  if (!iso) return null
  const t = Date.parse(iso)
  if (Number.isNaN(t)) return null
  const d = new Date(t)
  const medianocheUtc = d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0
  return medianocheUtc ? d.toISOString().slice(0, 10) : fechaCasa(d)
}

/** El año en que se terminó un libro (con el criterio de `fechaDeFin`). */
export function anioDeFin(iso: string | null | undefined): number | null {
  const f = fechaDeFin(iso)
  return f ? Number(f.slice(0, 4)) : null
}

/** Cuántos libros se terminaron en `anio`. */
export function librosDelAnio(leidos: readonly { fechaFin?: string | null }[], anio: number): number {
  return leidos.filter((l) => anioDeFin(l.fechaFin) === anio).length
}

export interface Ritmo {
  /** Los que «tocarían» a estas alturas del año para cumplirla (con decimales). */
  esperado: number
  /** Libros por delante (+) o por detrás (−) del ritmo, redondeado. */
  diferencia: number
  cumplida: boolean
  /** 0..1 de la meta. */
  fraccion: number
  texto: string
}

/** ¿Cómo vas? Al día, por delante o por detrás; con la meta cumplida, lo que venga es de regalo. */
export function ritmoMeta(hechos: number, meta: number, ahora: Date = new Date()): Ritmo {
  const m = acotarMeta(meta)
  const { dia, total } = diaDelAnio(ahora)
  const esperado = (m * dia) / total
  const diferencia = Math.round(hechos - esperado)
  const cumplida = hechos >= m
  const fraccion = Math.max(0, Math.min(1, hechos / m))
  let texto: string
  if (cumplida)
    texto = hechos > m ? `¡Meta cumplida y ${hechos - m} de regalo!` : '¡Meta cumplida! Lo que venga es de regalo.'
  else if (diferencia > 0)
    texto = diferencia === 1 ? 'Vas 1 libro por delante.' : `Vas ${diferencia} libros por delante.`
  else if (diferencia < 0)
    texto = diferencia === -1 ? 'Te falta 1 libro para ir al día.' : `Te faltan ${-diferencia} libros para ir al día.`
  else texto = 'Vas al día.'
  return { esperado, diferencia, cumplida, fraccion, texto }
}

const MESES_LARGOS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
]

/** El mes con más minutos (de los días AAAA-MM-DD del resumen), o null si no hubo lectura. */
export function mesConMasMinutos(
  dias: readonly { fecha: string; minutos: number }[],
): { mes: string; minutos: number } | null {
  const porMes = new Array<number>(12).fill(0)
  for (const d of dias) {
    const m = Number(d.fecha.slice(5, 7)) - 1
    if (m >= 0 && m < 12) porMes[m] += Math.max(0, d.minutos || 0)
  }
  let mejor = -1
  porMes.forEach((min, i) => {
    if (min > 0 && (mejor < 0 || min > porMes[mejor])) mejor = i
  })
  return mejor < 0 ? null : { mes: MESES_LARGOS[mejor], minutos: Math.round(porMes[mejor]) }
}

/** Cuántos días del resumen tuvieron lectura o escucha. */
export const diasConLectura = (dias: readonly { minutos: number }[]): number =>
  dias.filter((d) => (d.minutos || 0) > 0).length

export interface LibroLeido {
  id: string
  titulo: string
  autores: string[]
  /** AAAA-MM-DD (criterio de `fechaDeFin`) o null si no se sabe. */
  fecha: string | null
}

export interface MesLeido {
  /** AAAA-MM, o «sin-fecha». */
  clave: string
  /** «noviembre de 2026», o «Sin fecha». */
  titulo: string
  anio: number | null
  libros: LibroLeido[]
}

/**
 * Lo leído, por meses (lo último primero; dentro de cada mes, del más reciente al más antiguo) y los que no tienen
 * fecha al final, como la pestaña «Leídos» con el orden `TERMINADO`.
 */
export function agruparPorMes(
  leidos: readonly { id: string; titulo?: string; autores?: string[]; fechaFin?: string | null }[],
): MesLeido[] {
  const grupos = new Map<string, MesLeido>()
  for (const l of leidos) {
    const fecha = fechaDeFin(l.fechaFin)
    const clave = fecha ? fecha.slice(0, 7) : 'sin-fecha'
    let g = grupos.get(clave)
    if (!g) {
      g = fecha
        ? {
            clave,
            titulo: `${MESES_LARGOS[Number(fecha.slice(5, 7)) - 1]} de ${fecha.slice(0, 4)}`,
            anio: Number(fecha.slice(0, 4)),
            libros: [],
          }
        : { clave, titulo: 'Sin fecha', anio: null, libros: [] }
      grupos.set(clave, g)
    }
    g.libros.push({ id: l.id, titulo: l.titulo ?? '', autores: l.autores ?? [], fecha })
  }
  const lista = [...grupos.values()]
  for (const g of lista) g.libros.sort((a, b) => (b.fecha ?? '').localeCompare(a.fecha ?? ''))
  return lista.sort((a, b) => {
    if (a.anio == null) return 1
    if (b.anio == null) return -1
    return b.clave.localeCompare(a.clave)
  })
}
