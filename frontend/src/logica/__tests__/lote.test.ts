import { GRUPOS_ORDEN, GRUPOS_PESTANA, ORDENES, PESTANAS, cuentaDe } from '@logica/filtros'
import {
  ELECCION_SUBIDA_INICIAL,
  ESTADOS_LOTE,
  ESTADOS_SUBIDA,
  alternarSeleccion,
  avisoDeLote,
  leerEtiquetas,
  loteDeSubida,
  resumenEleccion,
} from '@logica/lote'
import { librosIniciales } from '@servicios/mock/datos'
import type { EjemplarDTO } from '@tipos'

/**
 * 0.5.4 · EL MISMO CAMBIO PARA VARIOS LIBROS: al traer un lote y al elegir varios en el catálogo.
 */

const LIBROS = librosIniciales()
const libro = (id: string, extra: Partial<EjemplarDTO> = {}) =>
  ({ ...(LIBROS.find((l) => l.tipo === 'LIBRO') as EjemplarDTO), id, ...extra }) as EjemplarDTO

describe('Las etiquetas escritas a mano', () => {
  it('se separan por comas, sin vacíos, sin «#» y sin repetir aunque cambien las mayúsculas', () => {
    expect(leerEtiquetas(' verano, #Club de  lectura,, Verano ,  ')).toEqual(['verano', 'Club de lectura'])
  })

  it('nada escrito no da ninguna', () => {
    expect(leerEtiquetas('')).toEqual([])
    expect(leerEtiquetas(' , ,#')).toEqual([])
  })

  it('cada una cabe en 50 letras y no pasan de 50', () => {
    expect(leerEtiquetas('x'.repeat(80))[0]).toHaveLength(50)
    expect(leerEtiquetas(Array.from({ length: 70 }, (_, i) => `e${i}`).join(','))).toHaveLength(50)
  })
})

describe('El lote al traer libros', () => {
  const nuevos = [libro('a'), libro('b')]

  it('sin elegir nada no se manda nada (llegan sin estado)', () => {
    expect(loteDeSubida(nuevos, ELECCION_SUBIDA_INICIAL)).toBeNull()
  })

  it('«Por leer» va a todos los que llegaron', () => {
    expect(loteDeSubida(nuevos, { ...ELECCION_SUBIDA_INICIAL, estado: 'POR_LEER' })).toEqual({
      ids: ['a', 'b'],
      estado: 'POR_LEER',
    })
  })

  it('lo que ya tenías no se toca: no se pisa un «Leído» por volver a subir el archivo', () => {
    const lote = loteDeSubida([libro('a'), libro('b', { yaLoTenias: true })], {
      ...ELECCION_SUBIDA_INICIAL,
      estado: 'LEYENDO',
    })
    expect(lote?.ids).toEqual(['a'])
  })

  it('si todo lo tenías ya, no hay lote', () => {
    expect(
      loteDeSubida([libro('a', { yaLoTenias: true })], { ...ELECCION_SUBIDA_INICIAL, estado: 'POR_LEER' }),
    ).toBeNull()
  })

  it('etiquetas y colecciones van solas, sin estado', () => {
    expect(loteDeSubida(nuevos, { estado: null, estantes: ['e1'], etiquetas: 'verano' })).toEqual({
      ids: ['a', 'b'],
      etiquetas: ['verano'],
      estantes: ['e1'],
    })
  })

  it('el resumen dice lo que se aplicó', () => {
    expect(resumenEleccion(ELECCION_SUBIDA_INICIAL)).toBeNull()
    expect(resumenEleccion({ estado: 'POR_LEER', estantes: ['e1', 'e2'], etiquetas: 'verano' })).toBe(
      'Por leer · #verano · 2 colecciones',
    )
    expect(resumenEleccion({ estado: null, estantes: ['e1'], etiquetas: '' })).toBe('1 colección')
  })

  it('se ofrecen Ninguno, Por leer, Para después (0.5.5) y Leyendo, en ese orden', () => {
    expect(ESTADOS_SUBIDA.map((o) => o.titulo)).toEqual(['Ninguno', 'Por leer', 'Para después', 'Leyendo'])
  })
})

describe('Elegir varios en el catálogo', () => {
  it('tocar un libro lo pone y tocarlo otra vez lo quita, sin mutar la lista', () => {
    const antes = ['a']
    expect(alternarSeleccion(antes, 'b')).toEqual(['a', 'b'])
    expect(alternarSeleccion(antes, 'a')).toEqual([])
    expect(antes).toEqual(['a'])
  })

  it('se ofrecen todos los estados, «Sin estado» el último', () => {
    expect(ESTADOS_LOTE.map((o) => o.estado)).toEqual([
      'POR_LEER',
      'PARA_DESPUES',
      'LEYENDO',
      'LEIDO',
      'ABANDONADO',
      'SIN_ESTADO',
    ])
  })

  it('el aviso cuenta los libros y nombra el estado', () => {
    expect(avisoDeLote(1, 'POR_LEER')).toBe('1 libro en «Por leer»')
    expect(avisoDeLote(3, 'LEIDO')).toBe('3 libros en «Leído»')
    expect(avisoDeLote(2, 'SIN_ESTADO')).toBe('2 libros sin estado')
  })
})

describe('La barra del catálogo, ordenada', () => {
  it('las pestañas van en dos grupos: tu lectura (un estado por pestaña) y las otras listas', () => {
    expect(GRUPOS_PESTANA.map((g) => g.nombre)).toEqual(['Tu lectura', 'Más'])
    expect(PESTANAS.filter((p) => p.grupo === 'lectura').map((p) => p.nombre)).toEqual([
      'Todo',
      'Leyendo',
      'Por leer',
      'Para después',
      'Leídos',
      'Abandonados',
      'Sin estado',
    ])
    expect(PESTANAS.filter((p) => p.grupo === 'listas').map((p) => p.clave)).toEqual([
      'FAVORITOS',
      'DESEOS',
      'DOCUMENTOS',
    ])
  })

  it('cada orden cae en uno de los tres grupos de la hoja', () => {
    const grupos = GRUPOS_ORDEN.map((g) => g.clave)
    ORDENES.forEach((o) => expect(grupos).toContain(o.grupo))
    GRUPOS_ORDEN.forEach((g) => expect(ORDENES.some((o) => o.grupo === g.clave)).toBe(true))
  })

  it('la cuenta de cada pestaña sale de las facetas; sin ella, no se inventa', () => {
    const pestanas = [
      { nombre: 'POR_LEER', n: 14 },
      { nombre: 'TODO', n: 0 },
    ]
    expect(cuentaDe(pestanas, 'POR_LEER')).toBe(14)
    expect(cuentaDe(pestanas, 'TODO')).toBe(0)
    expect(cuentaDe(pestanas, 'LEIDOS')).toBeNull()
    expect(cuentaDe(undefined, 'TODO')).toBeNull()
  })
})
