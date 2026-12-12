import React from 'react'

import { fireEvent, render, waitFor } from '@testing-library/react-native'

import FichaLibro from '@pantallas/libro/FichaLibro'
import { librosService } from '@servicios/bibliotecaService'
import { librosIniciales } from '@servicios/mock/datos'
import type { CapituloResumen, EjemplarDTO } from '@tipos'

import { Envoltura, conSesionAbierta, ok } from '../../pruebas/entornoDePantallas'

/**
 * ============================================================================
 * 0.6.0 · LA FICHA DE UN LIBRO LEÍDO: DE SU INICIO A SU FIN, Y «RELEER»
 * ============================================================================
 * Un leído dice cuándo se empezó y cuándo se terminó (en lugar de «Vas por el 100 %») y no se «sigue»: se relee
 * desde el principio de la historia. Releer lo vuelve a «Leyendo» (el servidor apunta el inicio nuevo, v1.12).
 */

jest.mock('@servicios/bibliotecaService')
const mockNavigate = jest.fn()
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn(), canGoBack: () => true, replace: jest.fn() }),
}))

const mockLibros = librosService as jest.Mocked<typeof librosService>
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
})

describe('la ficha de un leído', () => {
  it('dice cuándo se empezó y se terminó, y ofrece «Releer» en vez de «Seguir»', async () => {
    ficha({ estado: 'LEIDO', porcentaje: 100, fechaInicio: '2026-09-03T15:00:00Z', fechaFin: '2026-10-21T15:00:00Z' })
    const r = render(<FichaLibro ejemplarId="ej-platero" />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByTestId('ficha-fechas-lectura')).toBeTruthy())
    expect(r.getByText('Empezado el 3 sep · terminado el 21 oct 2026')).toBeTruthy()
    expect(r.queryByText(/Vas por el/)).toBeNull()
    expect(r.getByLabelText('Releer')).toBeTruthy()
    expect(r.queryByLabelText('Seguir leyendo')).toBeNull()
  })

  it('sin inicio (apuntado como leído): solo el fin', async () => {
    ficha({ estado: 'LEIDO', fechaInicio: null, fechaFin: '2024-03-15T00:00:00Z' })
    const r = render(<FichaLibro ejemplarId="ej-platero" />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByText('Terminado el 15 mar 2024')).toBeTruthy())
  })

  it('«Releer» lo vuelve a «Leyendo» y abre el lector en el primer capítulo de la historia', async () => {
    ficha({ estado: 'LEIDO', porcentaje: 100, fechaFin: '2026-10-21T15:00:00Z' })
    const r = render(<FichaLibro ejemplarId="ej-platero" />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByLabelText('Releer')).toBeTruthy())
    fireEvent.press(r.getAllByLabelText('Releer')[0])
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('Leer', { id: 'ej-platero', frase: 'c001-s00001' }))
    expect(mockLibros.guardar).toHaveBeenCalledWith({ id: 'ej-platero', estado: 'LEYENDO' })
  })

  it('un libro en «Leyendo» sigue con «Seguir leyendo», su avance y sin fechas de leído', async () => {
    ficha({ estado: 'LEYENDO', porcentaje: 40, fechaInicio: '2026-09-03T15:00:00Z', fechaFin: null })
    const r = render(<FichaLibro ejemplarId="ej-platero" />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByText(/Vas por el 40 %/)).toBeTruthy())
    expect(r.getByLabelText('Seguir leyendo')).toBeTruthy()
    expect(r.queryByTestId('ficha-fechas-lectura')).toBeNull()
  })
})
