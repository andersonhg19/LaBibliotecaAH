import { nombreEstado } from '@logica/formato'
import type { EjemplarDTO, EstadoLectura, LoteLibrosDTO } from '@tipos'

/*
 * 0.5.4 · EL MISMO CAMBIO PARA VARIOS LIBROS (POST /libros/lote): al traer un lote de archivos y al elegir
 * varios en el catálogo. Lo puro va aquí (qué se ofrece, qué se manda, qué se dice); las pantallas solo pintan.
 */

/** Lo que se puede elegir para TODO el lote al traer libros. `null` = ninguno (llegan sin estado). */
export interface OpcionEstadoSubida {
  estado: Extract<EstadoLectura, 'POR_LEER' | 'PARA_DESPUES' | 'LEYENDO'> | null
  titulo: string
  detalle: string
}

export const ESTADOS_SUBIDA: readonly OpcionEstadoSubida[] = [
  { estado: null, titulo: 'Ninguno', detalle: 'Llegan a tu biblioteca sin estado.' },
  {
    estado: 'POR_LEER',
    titulo: 'Por leer',
    detalle: 'A mano en su propia balda, sin descargar nada en el dispositivo.',
  },
  {
    estado: 'PARA_DESPUES',
    titulo: 'Para después',
    detalle: 'Apartados para más adelante: en su pestaña del catálogo, sin descargar nada.',
  },
  {
    estado: 'LEYENDO',
    titulo: 'Leyendo',
    detalle: 'Se prepara su voz y se guardan para escuchar sin conexión.',
  },
]

/** Los estados que se ofrecen a los libros elegidos en el catálogo, en orden. */
export interface OpcionEstadoLote {
  estado: EstadoLectura
  titulo: string
  icono: string
}

export const ESTADOS_LOTE: readonly OpcionEstadoLote[] = [
  { estado: 'POR_LEER', titulo: 'Por leer', icono: 'bookmark' },
  { estado: 'PARA_DESPUES', titulo: 'Para después', icono: 'temporizador' },
  { estado: 'LEYENDO', titulo: 'Leyendo', icono: 'book' },
  { estado: 'LEIDO', titulo: 'Leído', icono: 'check' },
  { estado: 'ABANDONADO', titulo: 'Abandonado', icono: 'close' },
  { estado: 'SIN_ESTADO', titulo: 'Sin estado (quitar el que tenga)', icono: 'minus' },
]

/** Etiquetas escritas a mano, separadas por comas: sin vacíos, sin «#», sin repetir (sin distinguir mayúsculas). */
export function leerEtiquetas(texto: string): string[] {
  const vistas = new Map<string, string>()
  texto
    .split(',')
    .map((t) => t.trim().replace(/^#+/, '').replace(/\s+/g, ' ').slice(0, 50))
    .filter(Boolean)
    .forEach((t) => {
      if (!vistas.has(t.toLowerCase())) vistas.set(t.toLowerCase(), t)
    })
  return [...vistas.values()].slice(0, 50)
}

/** Lo elegido al traer libros: estado (o ninguno), colecciones y etiquetas. */
export interface EleccionSubida {
  estado: OpcionEstadoSubida['estado']
  estantes: string[]
  etiquetas: string
}

export const ELECCION_SUBIDA_INICIAL: EleccionSubida = { estado: null, estantes: [], etiquetas: '' }

/**
 * El lote que hay que mandar tras subir, o null si no hay nada que hacer. Solo lo que LLEGÓ nuevo (lo que ya tenías
 * se queda como estaba: no se pisa un «Leído» por volver a subir el archivo) y nunca un deseo.
 */
export function loteDeSubida(subidos: readonly EjemplarDTO[], e: EleccionSubida): LoteLibrosDTO | null {
  const etiquetas = leerEtiquetas(e.etiquetas)
  if (!e.estado && !etiquetas.length && !e.estantes.length) return null
  const ids = Array.from(new Set(subidos.filter((l) => !l.yaLoTenias && l.tipo !== 'DESEO').map((l) => l.id)))
  if (!ids.length) return null
  return {
    ids,
    ...(e.estado ? { estado: e.estado } : {}),
    ...(etiquetas.length ? { etiquetas } : {}),
    ...(e.estantes.length ? { estantes: [...e.estantes] } : {}),
  }
}

/** «Por leer», «Por leer · #verano · 2 colecciones»: lo que se va a aplicar, para el botón y el aviso. */
export function resumenEleccion(e: EleccionSubida): string | null {
  const partes: string[] = []
  if (e.estado) partes.push(nombreEstado(e.estado))
  leerEtiquetas(e.etiquetas).forEach((t) => partes.push(`#${t}`))
  if (e.estantes.length) partes.push(e.estantes.length === 1 ? '1 colección' : `${e.estantes.length} colecciones`)
  return partes.length ? partes.join(' · ') : null
}

/** Lo que se dice tras cambiar el estado de los elegidos. */
export function avisoDeLote(n: number, estado: EstadoLectura): string {
  const cuantos = n === 1 ? '1 libro' : `${n} libros`
  if (estado === 'SIN_ESTADO') return `${cuantos} sin estado`
  return `${cuantos} en «${nombreEstado(estado)}»`
}

/** Pone o quita un libro de la selección (devuelve otra lista: el estado de React no se muta). */
export function alternarSeleccion(seleccion: readonly string[], id: string): string[] {
  return seleccion.includes(id) ? seleccion.filter((x) => x !== id) : [...seleccion, id]
}
