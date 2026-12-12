/*
 * AUDITORÍA 2026-12-05.
 *   H20: el último progreso al cerrar u ocultar la página va por `fetch` con `keepalive` (sobrevive a la página y
 *        lleva el token); si falla con la página viva (sin red), por axios: entra en la cola sin red.
 *   H19: el servidor dice `correct: true` también cuando NO guarda porque tiene un punto más reciente.
 */
import { resultadoDelGuardado } from '@logica/progreso'
import { tokenActual } from '@servicios/api'
import { progresoService } from '@servicios/bibliotecaService'
import { guardarProgresoAlSalir } from '@servicios/progresoAlSalir'
import type { ProgresoDTO } from '@tipos'

jest.mock('@servicios/api', () => ({ tokenActual: jest.fn() }))
jest.mock('@servicios/bibliotecaService', () => ({ progresoService: { guardar: jest.fn(async () => ({})) } }))

const P: ProgresoDTO = {
  ejemplarId: 'e1',
  capitulo: 3,
  fraseId: null,
  cfi: null,
  posicionAudioSeg: 12,
  vozId: 'v',
  velocidad: 1,
  porcentaje: 40,
  modo: 'VOZ',
  dispositivo: 'iPhone',
  actualizadoEn: '2026-12-05T10:00:00.000Z',
}

describe('H20 · el progreso al salir', () => {
  const fetchAntes = globalThis.fetch
  afterEach(() => {
    globalThis.fetch = fetchAntes
    jest.clearAllMocks()
  })

  it('con sesión: fetch keepalive con el token, al /progreso/save de la biblioteca', () => {
    ;(tokenActual as jest.Mock).mockReturnValue('tok')
    const f = jest.fn(async () => ({ ok: true }))
    globalThis.fetch = f as unknown as typeof fetch
    guardarProgresoAlSalir(P)
    expect(f).toHaveBeenCalledWith(
      expect.stringMatching(/\/BIBLIOTECA-SERVICE\/biblioteca\/v1\/progreso\/save$/),
      expect.objectContaining({
        method: 'POST',
        keepalive: true,
        headers: expect.objectContaining({ Authorization: 'Bearer tok' }),
        body: JSON.stringify(P),
      }),
    )
    expect(progresoService.guardar).not.toHaveBeenCalled()
  })

  it('si el fetch falla (sin red), va por axios para que entre en la cola sin red', async () => {
    ;(tokenActual as jest.Mock).mockReturnValue('tok')
    globalThis.fetch = jest.fn(async () => {
      throw new TypeError('Failed to fetch')
    }) as unknown as typeof fetch
    guardarProgresoAlSalir(P)
    await new Promise((r) => setTimeout(r, 0))
    expect(progresoService.guardar).toHaveBeenCalledWith(P)
  })

  it('sin token no hay keepalive que valga: por axios', () => {
    ;(tokenActual as jest.Mock).mockReturnValue(null)
    const f = jest.fn()
    globalThis.fetch = f as unknown as typeof fetch
    guardarProgresoAlSalir(P)
    expect(f).not.toHaveBeenCalled()
    expect(progresoService.guardar).toHaveBeenCalledWith(P)
  })
})

describe('H19 · qué pasó con el progreso enviado', () => {
  it('lo guardó: el servidor devuelve el mismo punto (o su hora acotada, más vieja)', () => {
    expect(resultadoDelGuardado(P, { correct: true, object: { ...P } })).toBe('ok')
    expect(resultadoDelGuardado(P, { correct: true, object: { ...P, actualizadoEn: '2026-12-05T09:59:00Z' } })).toBe(
      'ok',
    )
    expect(resultadoDelGuardado(P, null)).toBe('ok')
  })

  it('tenía uno más reciente y lo devolvió: no es «guardado»', () => {
    const otro = { ...P, capitulo: 9, dispositivo: 'PC', actualizadoEn: '2026-12-05T11:00:00.000Z' }
    expect(resultadoDelGuardado(P, { correct: true, object: otro })).toBe('otro')
  })

  it('0.5.6 · dos guardados propios que llegan al revés no son «en casa hay un punto más reciente»', () => {
    // El del fin del libro (10:00) y el de la pausa (10:00:01) salen casi juntos; el segundo llega antes.
    const nuestroMasNuevo = { ...P, posicionAudioSeg: 13, actualizadoEn: '2026-12-05T10:00:01.000Z' }
    expect(resultadoDelGuardado(P, { correct: true, object: nuestroMasNuevo }, nuestroMasNuevo.actualizadoEn)).toBe(
      'ok',
    )
  })

  it('0.5.6 · pero un punto más nuevo que todo lo que mandamos sí es «otro», aunque sea del mismo tipo de equipo', () => {
    // Safari y la app instalada del mismo iPhone se llaman igual: lo que decide es si lo mandamos nosotros.
    const masNuevo = { ...P, capitulo: 9, actualizadoEn: '2026-12-05T11:00:00.000Z' }
    expect(resultadoDelGuardado(P, { correct: true, object: masNuevo }, P.actualizadoEn)).toBe('otro')
    // Y de otro dispositivo, siempre «otro».
    const delPc = { ...masNuevo, dispositivo: 'PC' }
    expect(resultadoDelGuardado(P, { correct: true, object: delPc }, masNuevo.actualizadoEn)).toBe('otro')
  })

  it('el servidor lo rechazó: pendiente', () => {
    expect(resultadoDelGuardado(P, { correct: false, object: null })).toBe('pendiente')
  })
})
