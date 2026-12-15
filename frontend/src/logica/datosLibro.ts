import { numeroDeSaga } from '@logica/sagas'
import type { AplicarDatosDTO, CandidatoDatosDTO, EjemplarDTO, GuardarEjemplarDTO } from '@tipos'

/*
 * 0.7.0 · «BUSCAR DATOS» (Open Library). Por cada dato que el candidato sabe y que cambiaría algo, el antes y el
 * después. Vienen marcados los que RELLENAN un hueco (y la portada si el libro no tiene una propia); los que
 * reemplazarían algo que ya está escrito vienen sin marcar: nada se pisa sin que lo elijas.
 */

export type ClaveDato =
  'portada' | 'titulo' | 'autores' | 'anio' | 'editorial' | 'isbn' | 'sinopsis' | 'generos' | 'saga'

export interface DatoComparado {
  clave: ClaveDato
  etiqueta: string
  antes: string | null
  despues: string
  /** Rellena un hueco (marcado al empezar) o reemplaza lo que hay (sin marcar). */
  rellena: boolean
}

type Libro = Pick<
  EjemplarDTO,
  | 'id'
  | 'titulo'
  | 'autores'
  | 'anio'
  | 'editorial'
  | 'isbn'
  | 'sinopsis'
  | 'generos'
  | 'saga'
  | 'numeroSaga'
  | 'portadaPropia'
  | 'tienePortada'
>

const lista = (v: readonly string[] | null | undefined) => (v?.length ? v.join(', ') : null)
const vacio = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null)
/** Igual letra a letra (una mayúscula corregida también es un dato nuevo); solo se ignoran los espacios dobles. */
const igual = (a: string | null, b: string) => (a ?? '').replace(/\s+/g, ' ') === b.replace(/\s+/g, ' ')
const sagaTexto = (saga: string | null | undefined, n: number | null | undefined) =>
  saga ? (n != null ? `${saga} · ${numeroDeSaga(n)}` : saga) : null

/** Los datos del candidato que cambiarían algo, en el orden de la ficha. */
export function compararDatos(libro: Libro, c: CandidatoDatosDTO): DatoComparado[] {
  const pares: [ClaveDato, string, string | null, string | null][] = [
    ['titulo', 'Título', vacio(libro.titulo), vacio(c.titulo)],
    ['autores', 'Autores', lista(libro.autores), lista(c.autores)],
    ['anio', 'Año', libro.anio != null ? String(libro.anio) : null, c.anio != null ? String(c.anio) : null],
    ['editorial', 'Editorial', vacio(libro.editorial), vacio(c.editorial)],
    ['isbn', 'ISBN', vacio(libro.isbn), vacio(c.isbn)],
    ['saga', 'Saga', sagaTexto(libro.saga, libro.numeroSaga), sagaTexto(c.saga, c.numeroSaga)],
    ['generos', 'Géneros', lista(libro.generos), lista(c.generos)],
    ['sinopsis', 'Sinopsis', vacio(libro.sinopsis), vacio(c.sinopsis)],
  ]
  const datos: DatoComparado[] = pares
    .filter((p): p is [ClaveDato, string, string | null, string] => !!p[3] && !igual(p[2], p[3]))
    .map(([clave, etiqueta, antes, despues]) => ({ clave, etiqueta, antes, despues, rellena: antes == null }))
  if (c.portadaId != null && c.portadaMiniatura) {
    const tiene = !!libro.portadaPropia || !!libro.tienePortada
    datos.unshift({
      clave: 'portada',
      etiqueta: 'Portada',
      antes: tiene ? 'La que tiene ahora' : null,
      despues: 'La de Open Library',
      rellena: !libro.portadaPropia && !libro.tienePortada,
    })
  }
  return datos
}

/** Lo que viene marcado al abrir un candidato: lo que rellena un hueco. */
export const marcadosAlEmpezar = (datos: readonly DatoComparado[]): Set<ClaveDato> =>
  new Set(datos.filter((d) => d.rellena).map((d) => d.clave))

/** El cuerpo de /libros/datos/aplicar con SOLO lo elegido (lo demás ni viaja: no se toca). */
export function cuerpoAplicar(
  libroId: string,
  c: CandidatoDatosDTO,
  elegidos: ReadonlySet<ClaveDato>,
): AplicarDatosDTO {
  const d: GuardarEjemplarDTO = { id: libroId }
  if (elegidos.has('titulo') && c.titulo) d.titulo = c.titulo
  if (elegidos.has('autores')) d.autores = c.autores
  if (elegidos.has('anio')) d.anio = c.anio
  if (elegidos.has('editorial')) d.editorial = c.editorial
  if (elegidos.has('isbn')) d.isbn = c.isbn
  if (elegidos.has('sinopsis')) d.sinopsis = c.sinopsis
  if (elegidos.has('generos')) d.generos = c.generos
  if (elegidos.has('saga')) {
    d.saga = c.saga
    d.numeroSaga = c.numeroSaga
  }
  return elegidos.has('portada') && c.portadaId != null ? { datos: d, portadaId: c.portadaId } : { datos: d }
}

/** Lo que dice cada candidato en su pestaña: «1832 · Editorial del Puerto». */
export const resumenCandidato = (c: CandidatoDatosDTO, i: number): string =>
  [c.anio, c.editorial].filter(Boolean).join(' · ') || `Opción ${i + 1}`
