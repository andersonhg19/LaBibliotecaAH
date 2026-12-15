import { compararDatos, cuerpoAplicar, marcadosAlEmpezar, resumenCandidato } from '@logica/datosLibro'
import { FILTROS_INICIALES, aFiltroDTO, chipsActivos, leerFiltrosGuardados } from '@logica/filtros'
import { numeroDeSaga, ordenSaga, siguienteEnSaga, textoSaga } from '@logica/sagas'
import { consultar, facetas } from '@servicios/mock/consulta'
import type { CandidatoDatosDTO, EjemplarDTO } from '@tipos'
import { MENSAJES } from '@utils/mensajes'
import { esquemaDatosLibro, validar } from '@validaciones/index'

/*
 * 0.7.0 · COMPLETAR DATOS DE LOS LIBROS Y SAGAS: el antes y el después de «Buscar datos» (nada se pisa sin
 * elegirlo), lo que viaja al aplicar (solo lo elegido), la saga en orden y el siguiente libro sin leer.
 */

const libro = (o: Partial<EjemplarDTO> = {}): EjemplarDTO =>
  ({
    id: 'ej-1',
    tipo: 'LIBRO',
    estado: 'POR_LEER',
    titulo: 'La casa del faro',
    autores: ['Ana Pérez'],
    anio: null,
    editorial: null,
    isbn: null,
    sinopsis: null,
    generos: [],
    etiquetas: [],
    saga: null,
    numeroSaga: null,
    tienePortada: false,
    portadaPropia: false,
    ...o,
  }) as unknown as EjemplarDTO

const candidato = (o: Partial<CandidatoDatosDTO> = {}): CandidatoDatosDTO => ({
  clave: '/works/OL1W',
  titulo: 'La casa del faro',
  subtitulo: null,
  autores: ['Ana Pérez'],
  anio: 1901,
  editorial: 'Editorial del Puerto',
  isbn: '9780306406157',
  sinopsis: 'Una novela junto al mar.',
  generos: ['Novela'],
  saga: 'Saga del faro',
  numeroSaga: 2,
  portadaId: 42,
  portadaMiniatura: 'data:image/jpeg;base64,AAAA',
  ...o,
})

describe('0.7.0 · Buscar datos: el antes y el después', () => {
  it('solo salen los datos que cambiarían algo; lo igual (título, autores) no se ofrece', () => {
    const claves = compararDatos(libro(), candidato()).map((d) => d.clave)
    expect(claves).toEqual(['portada', 'anio', 'editorial', 'isbn', 'saga', 'generos', 'sinopsis'])
  })
  it('lo que rellena un hueco viene marcado; lo que reemplazaría algo escrito, NO', () => {
    const datos = compararDatos(libro({ editorial: 'Otra editorial', tienePortada: true }), candidato())
    const marcados = marcadosAlEmpezar(datos)
    expect(marcados.has('anio')).toBe(true)
    expect(marcados.has('editorial')).toBe(false)
    expect(marcados.has('portada')).toBe(false)
    expect(datos.find((d) => d.clave === 'editorial')).toMatchObject({
      antes: 'Otra editorial',
      despues: 'Editorial del Puerto',
    })
  })
  it('la saga se ve con su número («Saga del faro · 2») y sin portada no se ofrece portada', () => {
    const datos = compararDatos(libro(), candidato({ portadaId: null, portadaMiniatura: null }))
    expect(datos.find((d) => d.clave === 'saga')?.despues).toBe('Saga del faro · 2')
    expect(datos.some((d) => d.clave === 'portada')).toBe(false)
  })
  it('al aplicar SOLO viaja lo elegido (lo demás ni se toca) y la portada va por su id', () => {
    const cuerpo = cuerpoAplicar('ej-1', candidato(), new Set(['anio', 'saga', 'portada'] as const))
    expect(cuerpo).toEqual({ datos: { id: 'ej-1', anio: 1901, saga: 'Saga del faro', numeroSaga: 2 }, portadaId: 42 })
    expect(cuerpoAplicar('ej-1', candidato(), new Set(['editorial'] as const))).toEqual({
      datos: { id: 'ej-1', editorial: 'Editorial del Puerto' },
    })
  })
  it('una mayúscula corregida en el título también se ofrece', () => {
    const datos = compararDatos(libro({ titulo: 'La casa del Faro' }), candidato())
    expect(datos.find((d) => d.clave === 'titulo')).toMatchObject({ antes: 'La casa del Faro', rellena: false })
  })
  it('cada candidato se distingue por su año y editorial', () => {
    expect(resumenCandidato(candidato(), 0)).toBe('1901 · Editorial del Puerto')
    expect(resumenCandidato(candidato({ anio: null, editorial: null }), 1)).toBe('Opción 2')
  })
})

describe('0.7.0 · Sagas', () => {
  const saga = [
    libro({ id: 'a', titulo: 'Tercero', saga: 'Faro', numeroSaga: 3 }),
    libro({ id: 'b', titulo: 'Primero', saga: 'Faro', numeroSaga: 1, estado: 'LEIDO' }),
    libro({ id: 'c', titulo: 'Intermedio', saga: 'faro', numeroSaga: 1.5, estado: 'LEIDO' }),
    libro({ id: 'd', titulo: 'Sin número', saga: 'Faro', numeroSaga: null }),
    libro({ id: 'e', titulo: 'Segundo deseado', saga: 'Faro', numeroSaga: 2, tipo: 'DESEO' }),
  ]
  it('«Libro 1,5 · Faro»; sin número, solo el nombre; sin saga, nada', () => {
    expect(textoSaga({ saga: 'Faro', numeroSaga: 1.5 })).toBe('Libro 1,5 · Faro')
    expect(textoSaga({ saga: 'Faro', numeroSaga: null })).toBe('Faro')
    expect(textoSaga({ saga: null, numeroSaga: 2 })).toBeNull()
    // 0.7.3: con el total de Wikidata, «Libro 2 de 5»; un total menor que el número (dato raro) no se enseña.
    expect(textoSaga({ saga: 'Faro', numeroSaga: 2, totalSaga: 5 })).toBe('Libro 2 de 5 · Faro')
    expect(textoSaga({ saga: 'Faro', numeroSaga: 0.5, totalSaga: 3 })).toBe('Libro 0,5 de 3 · Faro')
    expect(textoSaga({ saga: 'Faro', numeroSaga: 6, totalSaga: 5 })).toBe('Libro 6 · Faro')
    expect(textoSaga({ saga: 'Faro', numeroSaga: null, totalSaga: 5 })).toBe('Faro')
    expect(numeroDeSaga(2)).toBe('2')
  })
  it('la saga en orden: por número (1, 1,5, 2, 3) y los que no tienen número al final', () => {
    expect(ordenSaga(saga).map((l) => l.id)).toEqual(['b', 'c', 'e', 'a', 'd'])
  })
  it('el siguiente: el primero sin leer con número mayor, que tengas (un deseo no cuenta)', () => {
    expect(siguienteEnSaga(saga[1], saga)?.id).toBe('a')
    expect(siguienteEnSaga(saga[0], saga)).toBeNull()
    expect(siguienteEnSaga(saga[3], saga)).toBeNull()
  })
})

describe('0.7.0 · El formulario de datos: saga, número e ISBN', () => {
  const base = { titulo: 'T', autores: '', anio: '', editorial: '', sinopsis: '', generos: '', etiquetas: '' }
  it('el número admite «1,5» y viaja como 1.5; vacío viaja como null', () => {
    const v = validar(esquemaDatosLibro, { ...base, saga: 'Faro', numeroSaga: '1,5', isbn: '' })
    expect(v.ok && v.datos).toMatchObject({ saga: 'Faro', numeroSaga: 1.5, isbn: null })
  })
  it('un número sin saga, o con tres decimales, no vale', () => {
    expect(validar(esquemaDatosLibro, { ...base, numeroSaga: '2' }).errores.numeroSaga).toBe(MENSAJES.sagaSinNombre)
    expect(validar(esquemaDatosLibro, { ...base, saga: 'F', numeroSaga: '1.555' }).errores.numeroSaga).toBe(
      MENSAJES.numeroSagaInvalido,
    )
  })
  it('el ISBN se limpia de guiones y debe tener 10 o 13 cifras', () => {
    const v = validar(esquemaDatosLibro, { ...base, isbn: '978-0-306-40615-7' })
    expect(v.ok && v.datos.isbn).toBe('9780306406157')
    expect(validar(esquemaDatosLibro, { ...base, isbn: '12345' }).errores.isbn).toBe(MENSAJES.isbnInvalido)
  })
})

describe('0.7.0 · La demo filtra y ordena por saga como el servidor', () => {
  const libros = [
    libro({ id: 'x', titulo: 'B', saga: 'Faro', numeroSaga: 2 }),
    libro({ id: 'y', titulo: 'A', saga: 'faro', numeroSaga: 1 }),
    libro({ id: 'z', titulo: 'C' }),
  ]
  it('el filtro no distingue mayúsculas y el orden SAGA sigue el número', () => {
    const r = consultar(libros, { pestana: 'TODO', sagas: ['FARO'], orden: 'SAGA' })
    expect(r.list.map((l) => l.id)).toEqual(['y', 'x'])
  })
  it('la faceta de sagas cuenta cada saga una vez', () => {
    expect(facetas(libros).sagas).toEqual([{ nombre: 'Faro', n: 2 }])
  })
})

describe('0.7.0 · El filtro «Saga» del catálogo', () => {
  const e = { ...FILTROS_INICIALES, sagas: ['Faro'], orden: 'SAGA' as const }
  it('viaja al servidor, se ve como chip y se recuerda al volver', () => {
    expect(aFiltroDTO(e)).toMatchObject({ sagas: ['Faro'], orden: 'SAGA' })
    expect(chipsActivos(e).map((c) => c.etiqueta)).toEqual(['Saga: Faro'])
    expect(leerFiltrosGuardados(JSON.stringify(e))).toMatchObject({ sagas: ['Faro'], orden: 'SAGA' })
  })
  it('lo guardado antes de 0.7.0 (sin sagas) se lee sin romper', () => {
    expect(leerFiltrosGuardados(JSON.stringify({ pestana: 'TODO' })).sagas).toEqual([])
  })
})
