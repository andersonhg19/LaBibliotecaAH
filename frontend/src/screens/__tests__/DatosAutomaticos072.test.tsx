import React from 'react'

import AsyncStorage from '@react-native-async-storage/async-storage'
import { fireEvent, render, waitFor } from '@testing-library/react-native'

import AjustesScreen from '@pantallas/ajustes/AjustesScreen'
import FichaLibro from '@pantallas/libro/FichaLibro'
import { anotacionesService, librosService, vocesService } from '@servicios/bibliotecaService'
import { CAPITULOS_DEMO, librosIniciales } from '@servicios/mock/datos'
import type { EjemplarDTO, SugerenciaDatosDTO } from '@tipos'

import { Envoltura, conSesionAbierta, navDePrueba, ok } from '../../pruebas/entornoDePantallas'

/*
 * 0.7.2 · Datos automáticos: la ficha ofrece lo que se encontró solo («Encontramos datos para este libro ·
 * Revisar») con el mismo antes y después de «Buscar datos», sin volver a buscar; «Descartar» lo quita. En Ajustes,
 * «Completar datos solos» se guarda en el servidor.
 */

jest.mock('@servicios/bibliotecaService')
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    navigate: jest.fn(),
    goBack: jest.fn(),
    canGoBack: () => true,
    replace: jest.fn(),
    push: jest.fn(),
  }),
}))
jest.mock('@contextos/VozContext', () => ({
  motor: new Proxy({}, { get: () => () => undefined }),
  useVoz: () => ({}),
  useVozSel: (elegir: (e: unknown) => unknown) => elegir({}),
}))

const LIBRO = librosIniciales().find((l) => l.id === 'ej-guardian') as EjemplarDTO
const SUGERENCIA: SugerenciaDatosDTO = {
  motivo: 'Open Library tiene un libro parecido del mismo autor',
  confianza: 'MEDIA',
  candidato: {
    clave: '/works/OL1W',
    titulo: LIBRO.titulo,
    subtitulo: null,
    autores: LIBRO.autores,
    anio: 1901,
    editorial: 'Editorial del Puerto',
    isbn: null,
    sinopsis: null,
    generos: [],
    saga: 'Saga del faro',
    numeroSaga: 2,
    portadaId: null,
    portadaMiniatura: null,
  },
}

beforeEach(() => {
  jest.clearAllMocks()
  ;(AsyncStorage.getItem as jest.Mock).mockImplementation(async () => null)
  conSesionAbierta()
  ;(librosService.detalle as jest.Mock).mockResolvedValue(
    ok({ ...LIBRO, anio: null, editorial: null, saga: null, capitulos: CAPITULOS_DEMO, progreso: null }),
  )
  ;(librosService.todos as jest.Mock).mockResolvedValue(ok({ list: [], total: 0, page: 0, size: 100 }))
  ;(anotacionesService.todas as jest.Mock).mockResolvedValue(ok([]))
  ;(vocesService.todas as jest.Mock).mockResolvedValue(ok([]))
  ;(librosService.sugerenciaDatos as jest.Mock).mockResolvedValue(ok(SUGERENCIA))
})

describe('La sugerencia de datos en la ficha', () => {
  it('sin sugerencia no se pinta nada', async () => {
    ;(librosService.sugerenciaDatos as jest.Mock).mockResolvedValue(ok(null))
    const r = render(<FichaLibro ejemplarId="ej-guardian" />, { wrapper: Envoltura })
    await waitFor(() => expect(librosService.sugerenciaDatos).toHaveBeenCalledWith('ej-guardian'))
    expect(r.queryByTestId('aviso-sugerencia')).toBeNull()
  })

  it('«Revisar» abre el antes y el después sin buscar otra vez, y aplica lo marcado', async () => {
    ;(librosService.aplicarDatos as jest.Mock).mockResolvedValue(ok({ ...LIBRO, anio: 1901 }))
    const r = render(<FichaLibro ejemplarId="ej-guardian" />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByTestId('aviso-sugerencia')).toBeTruthy())
    expect(r.getByText(/Encontramos datos para este libro/)).toBeTruthy()

    fireEvent.press(r.getByTestId('aviso-sugerencia'))
    await waitFor(() => expect(r.getByTestId('hoja-buscar-datos')).toBeTruthy())
    expect(r.getByText('Datos encontrados')).toBeTruthy()
    expect(r.getByTestId('datos-motivo')).toBeTruthy()
    expect(librosService.buscarDatos).not.toHaveBeenCalled()
    expect(r.getByTestId('dato-editorial')).toBeTruthy()
    expect(r.getByTestId('dato-saga')).toBeTruthy()

    fireEvent.press(r.getByTestId('datos-aplicar'))
    await waitFor(() => expect(librosService.aplicarDatos).toHaveBeenCalled())
    const cuerpo = (librosService.aplicarDatos as jest.Mock).mock.calls[0][0]
    expect(cuerpo.datos).toMatchObject({ id: 'ej-guardian', editorial: 'Editorial del Puerto', anio: 1901 })
    // Tras aplicar se vuelve a preguntar (el servidor ya la quitó).
    await waitFor(() => expect((librosService.sugerenciaDatos as jest.Mock).mock.calls.length).toBeGreaterThan(1))
  })

  it('«Descartar» la quita y no se vuelve a ofrecer', async () => {
    ;(librosService.descartarDatos as jest.Mock).mockResolvedValue(ok('ej-guardian'))
    const r = render(<FichaLibro ejemplarId="ej-guardian" />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByTestId('aviso-sugerencia')).toBeTruthy())
    fireEvent.press(r.getByTestId('aviso-sugerencia'))
    await waitFor(() => expect(r.getByTestId('datos-descartar')).toBeTruthy())
    ;(librosService.sugerenciaDatos as jest.Mock).mockResolvedValue(ok(null))
    fireEvent.press(r.getByTestId('datos-descartar'))
    await waitFor(() => expect(librosService.descartarDatos).toHaveBeenCalledWith('ej-guardian'))
    await waitFor(() => expect(r.queryByTestId('aviso-sugerencia')).toBeNull())
    expect(r.queryByTestId('hoja-buscar-datos')).toBeNull()
  })
})

describe('Completar datos solos (Ajustes)', () => {
  const ajustes = () =>
    render(<AjustesScreen navigation={navDePrueba()} route={{ key: 'a', name: 'Ajustes' }} />, { wrapper: Envoltura })

  it('dice lo que guarda el servidor y lo cambia allí', async () => {
    ;(librosService.ajusteDatos as jest.Mock).mockResolvedValue(ok({ completarDatos: true }))
    ;(librosService.guardarAjusteDatos as jest.Mock).mockResolvedValue(ok({ completarDatos: false }))
    const r = ajustes()
    await waitFor(() => expect(r.getByText('Completar datos solos: sí')).toBeTruthy())
    fireEvent.press(r.getByTestId('ajuste-completar-datos'))
    await waitFor(() => expect(librosService.guardarAjusteDatos).toHaveBeenCalledWith({ completarDatos: false }))
    expect(r.getByText('Completar datos solos: no')).toBeTruthy()
  })

  it('si el servidor falla, vuelve a como estaba', async () => {
    ;(librosService.ajusteDatos as jest.Mock).mockResolvedValue(ok({ completarDatos: true }))
    ;(librosService.guardarAjusteDatos as jest.Mock).mockRejectedValue(new Error('sin red'))
    const r = ajustes()
    await waitFor(() => expect(r.getByText('Completar datos solos: sí')).toBeTruthy())
    fireEvent.press(r.getByTestId('ajuste-completar-datos'))
    await waitFor(() => expect(librosService.guardarAjusteDatos).toHaveBeenCalled())
    await waitFor(() => expect(r.getByText('Completar datos solos: sí')).toBeTruthy())
  })
})
