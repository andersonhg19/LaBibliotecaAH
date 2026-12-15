import type { EjemplarDTO } from '@tipos'

/*
 * 0.7.0 · SAGAS. Un libro dice en qué saga está y en qué lugar («Libro 2 · Episodios nacionales»); la ficha enseña
 * la saga en orden y, cuando terminas uno, te ofrece el siguiente que tengas sin leer.
 */

type ConSaga = Pick<EjemplarDTO, 'saga' | 'numeroSaga' | 'totalSaga'>

/** 1.5 → «1,5»; 2 → «2». */
export const numeroDeSaga = (n: number): string => String(Math.round(n * 100) / 100).replace('.', ',')

/**
 * «Libro 2 · Episodios nacionales» (0.7.3: «Libro 2 de 5 · …» si se sabe el total), o solo el nombre si no se sabe
 * el número; null si no es de una saga.
 */
export function textoSaga(l: ConSaga): string | null {
  if (!l.saga) return null
  if (l.numeroSaga == null) return l.saga
  const total = l.totalSaga != null && l.totalSaga >= l.numeroSaga ? ` de ${l.totalSaga}` : ''
  return `Libro ${numeroDeSaga(l.numeroSaga)}${total} · ${l.saga}`
}

/** La saga en su orden: por número (los que no lo tienen, al final) y luego por título. */
export function ordenSaga<T extends ConSaga & Pick<EjemplarDTO, 'titulo'>>(libros: readonly T[]): T[] {
  return [...libros].sort(
    (a, b) =>
      (a.numeroSaga ?? Infinity) - (b.numeroSaga ?? Infinity) ||
      a.titulo.localeCompare(b.titulo, 'es', { sensitivity: 'base' }),
  )
}

/**
 * El siguiente libro de la saga que tienes y no has leído: el primero, en orden, con número MAYOR que el de este.
 * Sin número en este libro no se puede saber cuál sigue (null). Los deseos no cuentan: no los tienes.
 */
export function siguienteEnSaga<T extends EjemplarDTO>(actual: ConSaga & { id: string }, saga: readonly T[]): T | null {
  if (!actual.saga || actual.numeroSaga == null) return null
  const n = actual.numeroSaga
  return (
    ordenSaga(saga).find(
      (l) =>
        l.id !== actual.id &&
        l.tipo === 'LIBRO' &&
        l.estado !== 'LEIDO' &&
        l.numeroSaga != null &&
        l.numeroSaga > n &&
        (l.saga ?? '').toLowerCase() === actual.saga!.toLowerCase(),
    ) ?? null
  )
}
