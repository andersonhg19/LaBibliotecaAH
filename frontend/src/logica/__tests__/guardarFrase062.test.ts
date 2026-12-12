import { COLOR_FRASE_GUARDADA, anotacionDeFrase, fraseGuardable } from '@logica/guardarFrase'
import { cuadernoDelLibro } from '@logica/notas'
import { MARGEN_FRASE_OIDA, indiceFraseOida } from '@logica/tiempos'
import { rutaDeDemo } from '@servicios/archivos'
import type { AnotacionDTO, EjemplarDTO, FraseTiempo } from '@tipos'
import { crearPulsacionLarga } from '@utils/pulsacionLarga'

/*
 * 0.6.2 · «Guardar esta frase» mientras se escucha: qué frase se guarda (la que se acaba de oír), cómo se guarda
 * (resaltado con su texto, o marcador si no hay texto), «Copiar todas» de la ficha, mantener pulsado en la web y el
 * audio de la demo servido de sus propios archivos.
 */

const frase = (n: number, t0: number, t1: number): FraseTiempo => ({
  id: `c002-s${String(n).padStart(5, '0')}`,
  t0,
  t1,
  palabras: [],
})
const TIEMPOS = [frase(0, 0.5, 3), frase(1, 3.2, 8), frase(2, 8.3, 12)]

describe('Un título no es una cita', () => {
  const TEXTO = [
    { id: 'c002-s00000', texto: 'Capítulo dos', esTitulo: true },
    { id: 'c002-s00001', texto: 'Amanecía.' },
  ]
  it('si lo oído es el título, vale la frase que ya suena', () => {
    expect(fraseGuardable('c002-s00000', 'c002-s00001', TEXTO)).toBe('c002-s00001')
  })
  it('si solo suena el título, no hay nada que guardar', () => {
    expect(fraseGuardable('c002-s00000', 'c002-s00000', TEXTO)).toBeNull()
  })
  it('una frase normal se guarda tal cual, y sin texto no se sabe si es título: también', () => {
    expect(fraseGuardable('c002-s00001', 'c002-s00001', TEXTO)).toBe('c002-s00001')
    expect(fraseGuardable('c002-s00000', 'c002-s00001', null)).toBe('c002-s00000')
  })
})

describe('La frase que se acaba de oír', () => {
  it('es la que suena si ya lleva sonando el margen', () => {
    expect(indiceFraseOida(TIEMPOS, 3.2 + MARGEN_FRASE_OIDA + 0.1)).toBe(1)
  })

  it('es la anterior si la que suena acaba de empezar (uno reacciona tarde)', () => {
    expect(indiceFraseOida(TIEMPOS, 8.5)).toBe(1)
    expect(indiceFraseOida(TIEMPOS, 3.3)).toBe(0)
  })

  it('en la primera frase no hay anterior: se guarda esa', () => {
    expect(indiceFraseOida(TIEMPOS, 0.6)).toBe(0)
  })

  it('antes de que suene nada, ninguna', () => {
    expect(indiceFraseOida(TIEMPOS, 0.1)).toBe(-1)
    expect(indiceFraseOida([], 5)).toBe(-1)
  })
})

describe('Lo que se guarda', () => {
  const TEXTO = [
    { id: 'c002-s00000', texto: 'La lámpara seguía encendida.' },
    { id: 'c002-s00001', texto: 'Los libros no duermen: esperan.' },
    { id: 'c002-s00002', texto: 'Y el guardián sonrió.' },
  ]

  it('con texto, un resaltado de la frase entera, con su cita y su contexto', () => {
    const a = anotacionDeFrase('ej-1', 2, 'c002-s00001', TEXTO)
    expect(a).toMatchObject({
      ejemplarId: 'ej-1',
      tipo: 'RESALTADO',
      color: COLOR_FRASE_GUARDADA,
      cfi: null,
      fraseInicio: 'c002-s00001',
      fraseFin: 'c002-s00001',
      offsetInicio: 0,
      offsetFin: TEXTO[1].texto.length,
      textoCitado: 'Los libros no duermen: esperan.',
      capitulo: 2,
      nota: null,
    })
    expect(a.prefijo?.endsWith('encendida. ')).toBe(true)
    expect(a.sufijo?.startsWith(' Y el guardián')).toBe(true)
  })

  it('la primera y la última frase no inventan contexto', () => {
    expect(anotacionDeFrase('ej-1', 2, 'c002-s00000', TEXTO).prefijo).toBeNull()
    expect(anotacionDeFrase('ej-1', 2, 'c002-s00002', TEXTO).sufijo).toBeNull()
  })

  it('sin el texto del capítulo, un marcador en esa frase (nada se pierde)', () => {
    for (const frases of [null, [], [{ id: 'c002-s00009', texto: 'Otra.' }]]) {
      const a = anotacionDeFrase('ej-1', 2, 'c002-s00001', frases)
      expect(a).toMatchObject({ tipo: 'MARCADOR', fraseInicio: 'c002-s00001', textoCitado: null, capitulo: 2 })
    }
  })
})

describe('«Copiar todas» las notas de un libro', () => {
  const libro = { id: 'ej-1', titulo: 'El guardián de los lomos', autores: ['Biblioteca AH'] } as EjemplarDTO
  const nota = (p: Partial<AnotacionDTO>) =>
    ({ tipo: 'RESALTADO', textoCitado: null, nota: null, ...p }) as AnotacionDTO

  it('el título una vez arriba y cada cita con su nota, en el orden dado', () => {
    const texto = cuadernoDelLibro(
      [nota({ textoCitado: 'Primera.' }), nota({ textoCitado: 'Segunda.', nota: 'Me gustó' })],
      libro,
    )
    expect(texto).toBe('El guardián de los lomos — Biblioteca AH\n\n«Primera.»\n\n«Segunda.»\nMi nota: Me gustó')
  })

  it('los marcadores sin texto no se copian', () => {
    expect(cuadernoDelLibro([nota({ tipo: 'MARCADOR' })], libro)).toBe('El guardián de los lomos — Biblioteca AH')
  })
})

describe('Mantener pulsado (web)', () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  it('al pasar el tiempo guarda, y el clic que sigue no cuenta como toque', () => {
    const fn = jest.fn()
    const p = crearPulsacionLarga(fn, 500)
    p.inicio('c002-s00001', 10, 10)
    jest.advanceTimersByTime(500)
    expect(fn).toHaveBeenCalledWith('c002-s00001')
    expect(p.consumirClic()).toBe(true)
    expect(p.consumirClic()).toBe(false)
  })

  it('soltar antes o mover el dedo (desplazarse) no guarda', () => {
    const fn = jest.fn()
    const p = crearPulsacionLarga(fn, 500)
    p.inicio('a', 0, 0)
    jest.advanceTimersByTime(300)
    p.fin()
    p.inicio('b', 0, 0)
    p.mover(0, 30)
    jest.advanceTimersByTime(1000)
    expect(fn).not.toHaveBeenCalled()
    expect(p.consumirClic()).toBe(false)
  })
})

describe('Audio de la demo', () => {
  it('lo que se pide como al servidor se sirve de los archivos de la demo', () => {
    const b = '/v1/archivos/demo-faro/audio/edge.es-ES-AlvaroNeural/cap-001'
    expect(rutaDeDemo(`${b}.tiempos.json`)).toBe('/demo/libros/demo-faro/audio/cap-001.tiempos.json')
    expect(rutaDeDemo(`${b}.m4a`)).toBe('/demo/libros/demo-faro/audio/cap-001.wav')
    expect(rutaDeDemo(`${b}-2x.m4a`)).toBe('/demo/libros/demo-faro/audio/cap-001-2x.wav')
    expect(rutaDeDemo('/v1/archivos/demo-faro/libro.epub')).toBeNull()
  })
})
