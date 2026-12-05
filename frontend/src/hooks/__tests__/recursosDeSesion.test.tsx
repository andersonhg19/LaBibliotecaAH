/*
 * AUDITORÍA 2026-12-05 · H24: lo que se queda trabajando o guardando sin que nadie lo vea.
 *   · el texto de los capítulos (panel «Ver texto») se recuerda, pero con tope: el más viejo se olvida;
 *   · el sondeo de los libros «preparando…» no pregunta con la página oculta, y sigue al volver.
 */
import { act, renderHook } from '@testing-library/react-native'

import {
  MAX_CAPITULOS_EN_CACHE,
  capitulosEnCache,
  cargarFrasesCapitulo,
  olvidarFrasesEnCache,
} from '@componentes/reproductor/useFrasesCapitulo'
import { usePreparacion } from '@hooks/usePreparacion'
import { librosService } from '@servicios/bibliotecaService'
import type { EjemplarDTO } from '@tipos'

jest.mock('@servicios/bibliotecaService', () => ({ librosService: { detalle: jest.fn() } }))
jest.mock('@logica/formato', () => ({ seEstaPreparando: () => true }))

describe('H24 · el texto de los capítulos con tope', () => {
  const fetchAntes = globalThis.fetch
  let pedidos: string[]
  beforeEach(() => {
    olvidarFrasesEnCache()
    pedidos = []
    globalThis.fetch = jest.fn(async (u: string) => {
      pedidos.push(String(u))
      return { ok: true, status: 200, json: async () => ({ frases: [{ id: 'f1', texto: 'Hola.' }] }) }
    }) as unknown as typeof fetch
  })
  afterAll(() => {
    globalThis.fetch = fetchAntes
  })

  it('no guarda más capítulos que el tope y olvida el que lleva más tiempo sin usarse', async () => {
    for (let c = 0; c < MAX_CAPITULOS_EN_CACHE; c++) await cargarFrasesCapitulo('a1', c)
    // El 0 se vuelve a usar: pasa a ser el más reciente.
    await cargarFrasesCapitulo('a1', 0)
    expect(pedidos).toHaveLength(MAX_CAPITULOS_EN_CACHE)
    await cargarFrasesCapitulo('a1', 99)
    expect(capitulosEnCache()).toBe(MAX_CAPITULOS_EN_CACHE)
    // El 0 sigue (se usó hace poco); el 1, el más viejo, se olvidó y se vuelve a pedir.
    await cargarFrasesCapitulo('a1', 0)
    expect(pedidos).toHaveLength(MAX_CAPITULOS_EN_CACHE + 1)
    await cargarFrasesCapitulo('a1', 1)
    expect(pedidos).toHaveLength(MAX_CAPITULOS_EN_CACHE + 2)
  })
})

describe('H24 · el sondeo de «preparando…» descansa con la página oculta', () => {
  // Las pruebas corren sin navegador: un `document` mínimo con su visibilidad.
  const g = globalThis as unknown as { document?: { visibilityState: string } }
  const visibilidad = (v: 'visible' | 'hidden') => {
    g.document = { visibilityState: v }
  }

  beforeEach(() => {
    jest.useFakeTimers()
    ;(librosService.detalle as jest.Mock).mockReset().mockResolvedValue({ correct: true, object: null })
  })
  afterEach(() => {
    jest.useRealTimers()
    delete g.document
  })

  it('oculta no pregunta; al volver, la siguiente vuelta sí', async () => {
    const libro = { id: 'e1', estadoArchivo: 'PROCESANDO', archivoId: 'a1' } as unknown as EjemplarDTO
    renderHook(() => usePreparacion([libro], () => {}))
    visibilidad('hidden')
    await act(async () => {
      jest.advanceTimersByTime(12_000)
    })
    expect(librosService.detalle).not.toHaveBeenCalled()
    visibilidad('visible')
    await act(async () => {
      jest.advanceTimersByTime(4_000)
    })
    expect(librosService.detalle).toHaveBeenCalledWith('e1')
  })
})
