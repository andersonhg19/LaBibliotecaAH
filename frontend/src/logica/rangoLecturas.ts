import { MESES_CORTOS, diaLegible, fechaCasa, rellenarDias } from '@logica/estadisticas'
import { MESES_LARGOS, fechaDeFin } from '@logica/metaAnual'
import { idDeFrase } from '@logica/tiempos'
import type { ResumenSesionesDTO } from '@tipos'

/*
 * «TUS LECTURAS» POR RANGOS (0.6.0). Lo leído y el tiempo de «Este mes», «Este año», cada año anterior con libros
 * terminados o «Todo», y cada libro de su inicio a su fin («3 sep → 21 oct · 48 días»), como el diario de lecturas
 * de StoryGraph o los años de Goodreads, pero sin salir de casa. Funciones puras, en la hora de la casa
 * (America/Bogota).
 */

export type UnidadRango = 'dia' | 'mes' | 'anio'

export interface Rango {
  /** 'mes', 'anio', 'todo' o 'a2025' (un año anterior). */
  clave: string
  nombre: string
  /** AAAA-MM-DD; null en «Todo». */
  desde: string | null
  hasta: string
  /** En qué se cuentan las barras del tiempo: días del mes, meses del año, años de todo. */
  unidad: UnidadRango
}

/** Los rangos: este mes, este año, los años anteriores con libros terminados (de más nuevo a más viejo) y todo. */
export function rangosDisponibles(anios: Iterable<number>, ahora: Date = new Date()): Rango[] {
  const hoy = fechaCasa(ahora)
  const anio = Number(hoy.slice(0, 4))
  const anteriores = [...new Set(anios)].filter((a) => a < anio).sort((a, b) => b - a)
  return [
    { clave: 'mes', nombre: 'Este mes', desde: `${hoy.slice(0, 7)}-01`, hasta: hoy, unidad: 'dia' },
    { clave: 'anio', nombre: 'Este año', desde: `${anio}-01-01`, hasta: hoy, unidad: 'mes' },
    ...anteriores.map<Rango>((a) => ({
      clave: `a${a}`,
      nombre: String(a),
      desde: `${a}-01-01`,
      hasta: `${a}-12-31`,
      unidad: 'mes',
    })),
    { clave: 'todo', nombre: 'Todo', desde: null, hasta: hoy, unidad: 'anio' },
  ]
}

/** Los años en que se terminó algún libro. */
export function aniosConLibros(leidos: readonly { fechaFin?: string | null }[]): number[] {
  const anios = new Set<number>()
  for (const l of leidos) {
    const f = fechaDeFin(l.fechaFin)
    if (f) anios.add(Number(f.slice(0, 4)))
  }
  return [...anios]
}

/** ¿Un día (AAAA-MM-DD) cae en el rango? En «Todo» también lo que no tiene fecha. */
export function dentro(fecha: string | null, r: Rango): boolean {
  if (r.desde == null) return true
  return fecha != null && fecha >= r.desde && fecha <= r.hasta
}

/** El tiempo de lectura se apunta (sesiones, V6) desde la 0.4.0, de noviembre de 2026: antes no hay nada que pedir. */
export const PRIMER_ANIO_CON_SESIONES = 2026

/**
 * Los tramos que hay que pedirle a `/sesiones/resumen` (C4 admite hasta 366 días por petición): uno en los rangos de
 * mes o año; en «Todo», uno por año desde que hay sesiones hasta hoy (no desde el primer libro apuntado como leído:
 * un «solo registro» de 2005 haría ~20 peticiones vacías).
 */
export function tramosDelRango(r: Rango): { desde: string; hasta: string }[] {
  if (r.desde != null) return [{ desde: r.desde, hasta: r.hasta }]
  const anio = Number(r.hasta.slice(0, 4))
  const tramos: { desde: string; hasta: string }[] = []
  for (let a = Math.min(PRIMER_ANIO_CON_SESIONES, anio); a <= anio; a++) {
    tramos.push({ desde: `${a}-01-01`, hasta: a === anio ? r.hasta : `${a}-12-31` })
  }
  return tramos
}

/** Varios resúmenes (los años de «Todo») en uno: minutos y libros sumados, días juntos, la racha de siempre. */
export function juntarResumenes(rs: readonly ResumenSesionesDTO[]): ResumenSesionesDTO {
  const libros = new Map<string, { ejemplarId: string; titulo?: string | null; minutos: number }>()
  for (const r of rs) {
    for (const l of r.libros ?? []) {
      const ya = libros.get(l.ejemplarId)
      libros.set(l.ejemplarId, { ...l, titulo: l.titulo ?? ya?.titulo, minutos: (ya?.minutos ?? 0) + l.minutos })
    }
  }
  return {
    minutosLectura: rs.reduce((n, r) => n + (r.minutosLectura ?? 0), 0),
    minutosVoz: rs.reduce((n, r) => n + (r.minutosVoz ?? 0), 0),
    dias: rs.flatMap((r) => r.dias ?? []),
    rachaActual: Math.max(0, ...rs.map((r) => r.rachaActual ?? 0)),
    rachaMaxima: Math.max(0, ...rs.map((r) => r.rachaMaxima ?? 0)),
    libros: [...libros.values()].sort((a, b) => b.minutos - a.minutos),
  }
}

const DIA_MS = 86_400_000
const diaUtc = (f: string): number => Date.parse(`${f}T12:00:00Z`)

/** La racha más larga de días seguidos con lectura dentro de los días dados (la del rango, no la de siempre). */
export function rachaMasLarga(dias: readonly { fecha: string; minutos: number }[]): number {
  const conLectura = [...new Set(dias.filter((d) => (d.minutos || 0) > 0).map((d) => d.fecha))].sort((a, b) =>
    a.localeCompare(b),
  )
  let mejor = 0
  let actual = 0
  let anterior: number | null = null
  for (const f of conLectura) {
    const t = diaUtc(f)
    actual = anterior != null && Math.round((t - anterior) / DIA_MS) === 1 ? actual + 1 : 1
    mejor = Math.max(mejor, actual)
    anterior = t
  }
  return mejor
}

export interface Barra {
  clave: string
  /** «lun 3 nov», «octubre», «2025»: para el lector de pantalla y el título al pasar el ratón. */
  nombre: string
  /** Rótulo corto del eje: «3», «oct», «2025». */
  corto: string
  minutos: number
}

/**
 * Las barras del tiempo del rango: un día por barra en «Este mes», un mes por barra en un año (hasta el mes de hoy si
 * es el año en curso) y un año por barra en «Todo» (desde `primerAnio`).
 */
export function barrasDelRango(
  dias: readonly { fecha: string; minutos: number }[],
  r: Rango,
  primerAnio: number,
): Barra[] {
  if (r.unidad === 'dia') {
    return rellenarDias(dias, r.desde ?? r.hasta, r.hasta).map((d) => ({
      clave: d.fecha,
      nombre: diaLegible(d.fecha),
      corto: String(Number(d.fecha.slice(8, 10))),
      minutos: d.minutos,
    }))
  }
  const suma = new Map<string, number>()
  const largo = r.unidad === 'mes' ? 7 : 4
  for (const d of dias) {
    if (!dentro(d.fecha, r)) continue
    const k = d.fecha.slice(0, largo)
    suma.set(k, (suma.get(k) ?? 0) + Math.max(0, d.minutos || 0))
  }
  const barras: Barra[] = []
  if (r.unidad === 'mes') {
    const anio = r.hasta.slice(0, 4)
    const ultimo = Number(r.hasta.slice(5, 7))
    for (let m = 1; m <= ultimo; m++) {
      const clave = `${anio}-${String(m).padStart(2, '0')}`
      barras.push({
        clave,
        nombre: MESES_LARGOS[m - 1],
        corto: MESES_CORTOS[m - 1],
        minutos: Math.round(suma.get(clave) ?? 0),
      })
    }
    return barras
  }
  const hasta = Number(r.hasta.slice(0, 4))
  for (let a = Math.min(primerAnio, hasta); a <= hasta; a++) {
    barras.push({
      clave: String(a),
      nombre: String(a),
      corto: String(a),
      minutos: Math.round(suma.get(String(a)) ?? 0),
    })
  }
  return barras
}

export interface Lectura {
  /** AAAA-MM-DD en la hora de la casa, o null si no se sabe (o no cuadra con el fin). */
  inicio: string | null
  fin: string | null
  /** Días de inicio a fin (0 = el mismo día), o null sin las dos fechas. */
  dias: number | null
}

/** Cuándo se empezó y se terminó un libro. Un inicio posterior al fin (un «Ya lo leí» con fecha vieja) no se cuenta. */
export function lecturaDe(l: { fechaInicio?: string | null; fechaFin?: string | null }): Lectura {
  const fin = fechaDeFin(l.fechaFin)
  const t = l.fechaInicio ? Date.parse(l.fechaInicio) : Number.NaN
  let inicio = Number.isNaN(t) ? null : fechaCasa(new Date(t))
  if (inicio && fin && inicio > fin) inicio = null
  const dias = inicio && fin ? Math.round((diaUtc(fin) - diaUtc(inicio)) / DIA_MS) : null
  return { inicio, fin, dias }
}

/** «3 sep», o «3 sep 2025» si el año no es `anio`. */
export function diaCorto(fecha: string, anio?: number): string {
  const d = new Date(diaUtc(fecha))
  const base = `${d.getUTCDate()} ${MESES_CORTOS[d.getUTCMonth()]}`
  return anio != null && d.getUTCFullYear() === anio ? base : `${base} ${d.getUTCFullYear()}`
}

/**
 * «3 sep → 21 oct · 48 días», «21 oct · en un día», o solo «21 oct» sin inicio. El año se escribe solo si no es
 * `anio` (el del grupo o el de hoy).
 */
export function textoLectura(lec: Lectura, anio?: number): string {
  if (!lec.fin) return lec.inicio ? `Empezado el ${diaCorto(lec.inicio, anio)}` : 'Sin fecha'
  const fin = diaCorto(lec.fin, anio)
  if (!lec.inicio || lec.dias == null) return fin
  if (lec.dias === 0) return `${fin} · en un día`
  return `${diaCorto(lec.inicio, anio)} → ${fin} · ${lec.dias === 1 ? '1 día' : `${lec.dias} días`}`
}

export interface GrupoLeido<T> {
  clave: string
  /** «octubre», «2025», «Sin fecha»; null en «Este mes» (un solo grupo, sin cabecera). */
  titulo: string | null
  /** El año que se sobrentiende en las fechas del grupo. */
  anio: number | null
  libros: (T & { lectura: Lectura })[]
}

/**
 * Lo leído del rango, de lo último a lo primero: sin cabeceras en «Este mes», por meses en un año, por años en «Todo»
 * (y lo que no tiene fecha al final).
 */
export function agruparLeidos<T extends { fechaInicio?: string | null; fechaFin?: string | null }>(
  leidos: readonly T[],
  r: Rango,
): GrupoLeido<T>[] {
  const grupos = new Map<string, GrupoLeido<T>>()
  for (const l of leidos) {
    const lectura = lecturaDe(l)
    if (!dentro(lectura.fin, r)) continue
    let clave: string
    let titulo: string | null
    if (!lectura.fin) {
      clave = 'sin-fecha'
      titulo = 'Sin fecha'
    } else if (r.unidad === 'dia') {
      clave = r.clave
      titulo = null
    } else if (r.unidad === 'mes') {
      clave = lectura.fin.slice(0, 7)
      titulo = MESES_LARGOS[Number(lectura.fin.slice(5, 7)) - 1]
    } else {
      clave = lectura.fin.slice(0, 4)
      titulo = clave
    }
    let g = grupos.get(clave)
    if (!g) {
      g = { clave, titulo, anio: lectura.fin ? Number(lectura.fin.slice(0, 4)) : null, libros: [] }
      grupos.set(clave, g)
    }
    g.libros.push({ ...l, lectura })
  }
  const lista = [...grupos.values()]
  for (const g of lista) g.libros.sort((a, b) => (b.lectura.fin ?? '').localeCompare(a.lectura.fin ?? ''))
  return lista.sort((a, b) => {
    if (a.anio == null) return 1
    if (b.anio == null) return -1
    return b.clave.localeCompare(a.clave)
  })
}

/** «4 libros en 2026», «1 libro este mes», «Ningún libro terminado este mes», «12 libros en total». */
export function titularDelRango(n: number, r: Rango): string {
  const donde = r.clave === 'mes' ? 'este mes' : r.clave === 'todo' ? 'en total' : `en ${r.desde?.slice(0, 4)}`
  if (n === 0) return r.clave === 'todo' ? 'Aún no has terminado ningún libro' : `Ningún libro terminado ${donde}`
  return `${n} ${n === 1 ? 'libro' : 'libros'} ${donde}`
}

/** La línea de la ficha de un leído: «Empezado el 3 sep · terminado el 21 oct 2026», o solo el fin. */
export function textoFechasFicha(l: { fechaInicio?: string | null; fechaFin?: string | null }): string | null {
  const lec = lecturaDe(l)
  if (!lec.fin) return null
  const fin = diaCorto(lec.fin)
  if (!lec.inicio) return `Terminado el ${fin}`
  if (lec.dias === 0) return `Empezado y terminado el ${fin}`
  return `Empezado el ${diaCorto(lec.inicio, Number(lec.fin.slice(0, 4)))} · terminado el ${fin}`
}

type CapituloReleer = { indice: number; region?: 'antes' | 'cuerpo' | 'despues' | null; enVoz?: boolean }

/**
 * Por dónde se empieza a releer: el primer capítulo de la historia (región `cuerpo`, con voz), o el primero si el
 * libro no tiene estructura.
 */
export function capituloParaReleer(capitulos: readonly CapituloReleer[]): number {
  const historia = capitulos.find((c) => c.region === 'cuerpo' && c.enVoz !== false)
  return historia?.indice ?? capitulos[0]?.indice ?? 0
}

/** La primera frase de ese capítulo. El lector salta a ese capítulo aunque la frase no exista. */
export function fraseParaReleer(capitulos: readonly CapituloReleer[]): string {
  return idDeFrase(capituloParaReleer(capitulos), 1)
}
