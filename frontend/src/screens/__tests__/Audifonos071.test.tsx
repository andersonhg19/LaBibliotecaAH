import React from 'react'

import AsyncStorage from '@react-native-async-storage/async-storage'
import { render, waitFor } from '@testing-library/react-native'

import { BotonSiguienteDeAudifonos, TEXTOS_BLOQUEO, guardarDesdeAudifonos } from '@componentes/reproductor/GuardarFrase'
import { olvidarFrasesEnCache } from '@componentes/reproductor/useFrasesCapitulo'
import { anotacionesService } from '@servicios/bibliotecaService'

import { Envoltura, ok } from '../../pruebas/entornoDePantallas'

/*
 * 0.7.1 · «Siguiente» de los audífonos guarda la frase (opcional, apagado de fábrica): con el ajuste apagado el motor
 * no recibe ninguna acción (pasa de capítulo como siempre); encendido, guarda la frase oída sin pausar y lo dice en
 * la pantalla bloqueada.
 */

jest.mock('@servicios/bibliotecaService')

const mockMotor = {
  obtener: jest.fn((): unknown => ({ libro: { ejemplarId: 'ej-1', archivoId: 'ar-1' } })),
  fraseOida: jest.fn((): unknown => ({ fraseId: 'c001-s00001', actualId: 'c001-s00001', capitulo: 1 })),
  avisoEnPantallaBloqueada: jest.fn(),
  ponerAccionSiguiente: jest.fn(),
  pausar: jest.fn(),
  capituloSiguiente: jest.fn(),
}
jest.mock('@contextos/VozContext', () => ({
  motor: new Proxy({}, { get: (_t, k: string) => (mockMotor as Record<string, unknown>)[k] ?? (() => undefined) }),
}))

const FRASES = {
  frases: [
    { id: 'c001-s00000', texto: 'Capítulo uno', esTitulo: true },
    { id: 'c001-s00001', texto: 'Era de noche.' },
    { id: 'c001-s00002', texto: 'Llovía.' },
  ],
}

beforeEach(() => {
  jest.clearAllMocks()
  olvidarFrasesEnCache()
  globalThis.fetch = jest.fn(async () => ({ ok: true, status: 200, json: async () => FRASES })) as never
  ;(anotacionesService.guardar as jest.Mock).mockImplementation(async (a) => ok({ ...a, id: 'an-1' }))
})

describe('El ajuste pone o quita la acción del motor', () => {
  it('de fábrica (capítulo siguiente) no pone ninguna acción', async () => {
    render(<BotonSiguienteDeAudifonos />, { wrapper: Envoltura })
    await waitFor(() => expect(mockMotor.ponerAccionSiguiente).toHaveBeenCalled())
    expect(mockMotor.ponerAccionSiguiente.mock.calls.every((c) => c[0] === null)).toBe(true)
  })

  it('con «Guardar la frase» pone la acción, y al desmontar la quita', async () => {
    ;(AsyncStorage.getItem as jest.Mock).mockImplementation(async (k: string) =>
      k === '@biblioteca_ah_preferencias' ? JSON.stringify({ botonSiguiente: 'frase' }) : null,
    )
    const r = render(<BotonSiguienteDeAudifonos />, { wrapper: Envoltura })
    await waitFor(() => expect(mockMotor.ponerAccionSiguiente).toHaveBeenLastCalledWith(expect.any(Function)))
    r.unmount()
    expect(mockMotor.ponerAccionSiguiente).toHaveBeenLastCalledWith(null)
    ;(AsyncStorage.getItem as jest.Mock).mockImplementation(async () => null)
  })
})

describe('Guardar desde los audífonos', () => {
  it('guarda la frase oída como resaltado, sin pausar, y lo dice en la pantalla bloqueada', async () => {
    const r = await guardarDesdeAudifonos()
    expect(r?.tipo).toBe('guardada')
    expect(anotacionesService.guardar).toHaveBeenCalledWith(
      expect.objectContaining({
        ejemplarId: 'ej-1',
        tipo: 'RESALTADO',
        fraseInicio: 'c001-s00001',
        textoCitado: 'Era de noche.',
      }),
    )
    expect(mockMotor.pausar).not.toHaveBeenCalled()
    expect(mockMotor.capituloSiguiente).not.toHaveBeenCalled()
    expect(mockMotor.avisoEnPantallaBloqueada).toHaveBeenCalledWith(TEXTOS_BLOQUEO.guardada)
  })

  it('dos veces la misma frase no la guarda dos veces', async () => {
    const r = await guardarDesdeAudifonos()
    expect(r?.tipo).toBe('yaEsta')
    expect(anotacionesService.guardar).not.toHaveBeenCalled()
    expect(mockMotor.avisoEnPantallaBloqueada).toHaveBeenCalledWith(TEXTOS_BLOQUEO.yaEsta)
  })

  it('justo en el título del capítulo no hay frase que guardar', async () => {
    mockMotor.fraseOida.mockReturnValueOnce({ fraseId: 'c001-s00000', actualId: 'c001-s00000', capitulo: 1 })
    expect((await guardarDesdeAudifonos())?.tipo).toBe('aunNo')
    expect(mockMotor.avisoEnPantallaBloqueada).toHaveBeenCalledWith(TEXTOS_BLOQUEO.aunNo)
  })

  it('sin red (o el servidor falla) lo dice y la voz sigue', async () => {
    mockMotor.fraseOida.mockReturnValueOnce({ fraseId: 'c001-s00002', actualId: 'c001-s00002', capitulo: 1 })
    ;(anotacionesService.guardar as jest.Mock).mockRejectedValueOnce(new Error('Network Error'))
    expect((await guardarDesdeAudifonos())?.tipo).toBe('error')
    expect(mockMotor.avisoEnPantallaBloqueada).toHaveBeenCalledWith(TEXTOS_BLOQUEO.error)
    expect(mockMotor.pausar).not.toHaveBeenCalled()
  })

  it('sin libro sonando no hace nada', async () => {
    mockMotor.obtener.mockReturnValueOnce({ libro: null })
    expect(await guardarDesdeAudifonos()).toBeNull()
    expect(anotacionesService.guardar).not.toHaveBeenCalled()
  })

  it('revisión 0.7.1: la misma frase de OTRO libro sí se guarda (los ids de frase se repiten entre libros)', async () => {
    mockMotor.fraseOida.mockReturnValue({ fraseId: 'c001-s00002', actualId: 'c001-s00002', capitulo: 1 })
    await guardarDesdeAudifonos()
    expect((await guardarDesdeAudifonos())?.tipo).toBe('yaEsta')
    mockMotor.obtener.mockReturnValue({ libro: { ejemplarId: 'ej-2', archivoId: 'ar-2' } })
    const r = await guardarDesdeAudifonos()
    expect(r?.tipo).toBe('guardada')
    expect(anotacionesService.guardar).toHaveBeenLastCalledWith(
      expect.objectContaining({ ejemplarId: 'ej-2', fraseInicio: 'c001-s00002' }),
    )
    mockMotor.obtener.mockReturnValue({ libro: { ejemplarId: 'ej-1', archivoId: 'ar-1' } })
    mockMotor.fraseOida.mockReturnValue({ fraseId: 'c001-s00001', actualId: 'c001-s00001', capitulo: 1 })
  })
})
