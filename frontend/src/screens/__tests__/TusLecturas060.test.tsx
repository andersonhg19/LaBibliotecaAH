import React from 'react'

import AsyncStorage from '@react-native-async-storage/async-storage'
import { fireEvent, render, waitFor } from '@testing-library/react-native'

import FichaLibro from '@pantallas/libro/FichaLibro'
import { librosService, progresoService } from '@servicios/bibliotecaService'
import { librosIniciales } from '@servicios/mock/datos'
import type { CapituloResumen, EjemplarDTO } from '@tipos'
import * as confirmar from '@utils/confirmar'

import { Envoltura, conSesionAbierta, ok } from '../../pruebas/entornoDePantallas'

/**
 * ============================================================================
 * 0.6.0 · LA FICHA DE UN LIBRO LEÍDO: DE SU INICIO A SU FIN, Y «RELEER»
 * ============================================================================
 * Un leído dice cuándo se empezó y cuándo se terminó (en lugar de «Vas por el 100 %»). Abrirlo para consultar un
 * pasaje no cambia nada; «Releer desde el principio» (aparte y confirmado) lo vuelve a «Leyendo» (el servidor apunta
 * el inicio nuevo, v1.12) y pone el punto al principio antes de abrir.
 */

jest.mock('@servicios/bibliotecaService')
const mockNavigate = jest.fn()
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn(), canGoBack: () => true, replace: jest.fn() }),
}))

const mockLibros = librosService as jest.Mocked<typeof librosService>
const mockProgreso = progresoService as jest.Mocked<typeof progresoService>
const PLATERO = librosIniciales().find((l) => l.id === 'ej-platero') as EjemplarDTO
const CAPITULOS: CapituloResumen[] = [
  { indice: 0, titulo: 'Portada', minutos: 1, region: 'antes', enVoz: false },
  { indice: 1, titulo: 'I', minutos: 10, region: 'cuerpo' },
  { indice: 2, titulo: 'II', minutos: 10, region: 'cuerpo' },
]
const ficha = (o: Partial<EjemplarDTO>) =>
  mockLibros.detalle.mockResolvedValue(ok({ ...PLATERO, ...o, capitulos: CAPITULOS, progreso: null }))

beforeEach(() => {
  jest.clearAllMocks()
  conSesionAbierta()
  mockLibros.guardar.mockImplementation(async (d) => ok({ ...PLATERO, ...d } as EjemplarDTO))
  mockProgreso.guardar.mockImplementation(async (p) => ok(p))
  jest.spyOn(confirmar, 'confirmarAccion').mockImplementation((o) => o.onConfirmar())
})

describe('la ficha de un leído', () => {
  it('dice cuándo se empezó y se terminó; la acción principal abre sin cambiar nada', async () => {
    ficha({ estado: 'LEIDO', porcentaje: 100, fechaInicio: '2026-09-03T15:00:00Z', fechaFin: '2026-10-21T15:00:00Z' })
    const r = render(<FichaLibro ejemplarId="ej-platero" />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByTestId('ficha-fechas-lectura')).toBeTruthy())
    expect(r.getByText('Empezado el 3 sep · terminado el 21 oct 2026')).toBeTruthy()
    expect(r.queryByText(/Vas por el/)).toBeNull()
    fireEvent.press(r.getAllByLabelText('Abrir')[0])
    expect(mockNavigate).toHaveBeenCalledWith('Leer', { id: 'ej-platero' })
    expect(mockLibros.guardar).not.toHaveBeenCalled()
    expect(confirmar.confirmarAccion).not.toHaveBeenCalled()
  })

  it('0.6.1: un leído lleva su sello de lacre junto a las fechas; un libro a medias, no', async () => {
    ficha({ estado: 'LEIDO', porcentaje: 100, fechaFin: '2026-10-21T15:00:00Z' })
    const r = render(<FichaLibro ejemplarId="ej-platero" />, { wrapper: Envoltura })
    /* El sello es solo para la vista (la línea de fechas ya lo dice entero): oculto al lector de pantalla. */
    const oculto = { includeHiddenElements: true }
    await waitFor(() => expect(r.getByTestId('ficha-sello-lacre', oculto)).toBeTruthy())
    expect(r.getByText('oct 2026', oculto)).toBeTruthy()
    r.unmount()
    ficha({ estado: 'LEYENDO', porcentaje: 40, fechaFin: null })
    const r2 = render(<FichaLibro ejemplarId="ej-platero" />, { wrapper: Envoltura })
    await waitFor(() => expect(r2.getAllByText(/Vas por el|Seguir/).length).toBeGreaterThan(0))
    expect(r2.queryByTestId('ficha-sello-lacre', { includeHiddenElements: true })).toBeNull()
  })

  it('sin inicio (apuntado como leído): solo el fin', async () => {
    ficha({ estado: 'LEIDO', fechaInicio: null, fechaFin: '2024-03-15T00:00:00Z' })
    const r = render(<FichaLibro ejemplarId="ej-platero" />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByText('Terminado el 15 mar 2024')).toBeTruthy())
  })

  it('«Releer» pide confirmación, lo vuelve a «Leyendo», pone el punto al principio y abre ahí', async () => {
    ficha({ estado: 'LEIDO', porcentaje: 100, fechaFin: '2026-10-21T15:00:00Z' })
    const r = render(<FichaLibro ejemplarId="ej-platero" />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByTestId('boton-releer')).toBeTruthy())
    fireEvent.press(r.getByTestId('boton-releer'))
    expect(confirmar.confirmarAccion).toHaveBeenCalledWith(
      expect.objectContaining({ textoConfirmar: 'Releer', mensaje: expect.stringMatching(/deja de contar/) }),
    )
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('Leer', { id: 'ej-platero', frase: 'c001-s00001' }))
    expect(mockLibros.guardar).toHaveBeenCalledWith({ id: 'ej-platero', estado: 'LEYENDO' })
    const punto = expect.objectContaining({
      ejemplarId: 'ej-platero',
      capitulo: 1,
      fraseId: 'c001-s00001',
      porcentaje: 0,
    })
    expect(mockProgreso.guardar).toHaveBeenCalledWith(punto)
    expect(AsyncStorage.setItem).toHaveBeenCalledWith(
      '@biblioteca_ah_progreso_ej-platero',
      expect.stringContaining('"fraseId":"c001-s00001"'),
    )
    /* El punto va antes que el lector: si no, tocar la portada luego reanudaría al final. */
    expect(mockProgreso.guardar.mock.invocationCallOrder[0]).toBeLessThan(mockNavigate.mock.invocationCallOrder[0])
  })

  it('si no se pudo volver a «Leyendo», no abre ni mueve el punto', async () => {
    ficha({ estado: 'LEIDO', porcentaje: 100, fechaFin: '2026-10-21T15:00:00Z' })
    mockLibros.guardar.mockRejectedValue(new Error('sin red'))
    const r = render(<FichaLibro ejemplarId="ej-platero" />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByTestId('boton-releer')).toBeTruthy())
    fireEvent.press(r.getByTestId('boton-releer'))
    await waitFor(() => expect(mockLibros.guardar).toHaveBeenCalled())
    expect(mockProgreso.guardar).not.toHaveBeenCalled()
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('un libro en «Leyendo» sigue con «Seguir leyendo», su avance y sin fechas de leído', async () => {
    ficha({ estado: 'LEYENDO', porcentaje: 40, fechaInicio: '2026-09-03T15:00:00Z', fechaFin: null })
    const r = render(<FichaLibro ejemplarId="ej-platero" />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByText(/Vas por el 40 %/)).toBeTruthy())
    expect(r.getByLabelText('Seguir leyendo')).toBeTruthy()
    expect(r.queryByTestId('ficha-fechas-lectura')).toBeNull()
  })
})
