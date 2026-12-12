import React from 'react'

import { Dimensions, StyleSheet } from 'react-native'

import { act, fireEvent, render, waitFor } from '@testing-library/react-native'

import PortadaGenerada, { inicial } from '@componentes/estanteria/PortadaGenerada'
import { textoSinConexion } from '@logica/leyendo'
import BibliotecaScreen from '@pantallas/biblioteca/BibliotecaScreen'
import FichaLibro from '@pantallas/libro/FichaLibro'
import { estantesService, librosService } from '@servicios/bibliotecaService'
import { cumplePestana, facetas } from '@servicios/mock/consulta'
import { CAPITULOS_DEMO, estantesIniciales, librosIniciales } from '@servicios/mock/datos'
import type { EjemplarDTO, FiltroLibrosDTO } from '@tipos'
import type { ProgresoSinConexion } from '@utils/sinConexion'

import { Envoltura, conSesionAbierta, navDePrueba, ok } from '../../pruebas/entornoDePantallas'

/**
 * ============================================================================
 * 0.5.6 · ARREGLOS VISUALES DEL CATÁLOGO Y LA FICHA (QA en el móvil y en el PC)
 * ============================================================================
 * La fila de herramientas del catálogo se salía de la pantalla, el «+» flotante tapaba «Todos» al elegir varios,
 * las miniaturas partían el título a mitad de palabra, el selector de estado dejaba «Abandonado» huérfano y la
 * marca de descarga decía «Guardando 0/3».
 */

jest.mock('@servicios/bibliotecaService')
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true, replace: jest.fn() }),
}))

const LIBROS = librosIniciales()
const { estantes } = estantesIniciales()
const porId = (id: string) => LIBROS.find((l) => l.id === id) as EjemplarDTO
const mockLibros = librosService as jest.Mocked<typeof librosService>
const mockEstantes = estantesService as jest.Mocked<typeof estantesService>
const nav = navDePrueba()

beforeEach(() => {
  jest.clearAllMocks()
  conSesionAbierta()
  mockLibros.todos.mockImplementation(async (f: FiltroLibrosDTO) => {
    const list = LIBROS.filter((l) => cumplePestana(l, f.pestana))
    return ok({ page: 0, size: 30, totalPage: 1, totalElements: list.length, list })
  })
  mockLibros.facetas.mockResolvedValue(
    ok({ autores: [], generos: [], anios: [], formatos: [], etiquetas: [], pestanas: facetas(LIBROS).pestanas }),
  )
  mockLibros.detalle.mockImplementation(async (id) => ok({ ...porId(id), capitulos: CAPITULOS_DEMO, progreso: null }))
  mockEstantes.todos.mockResolvedValue(ok(estantes))
  mockEstantes.libros.mockResolvedValue(ok([]))
})

const alCatalogo = async () => {
  const r = render(<BibliotecaScreen navigation={nav} route={{ key: 'b', name: 'Biblioteca' }} />, {
    wrapper: Envoltura,
  })
  /* En el teléfono (cabecera compacta) el catálogo se abre con el botón que alterna la vista. */
  fireEvent.press(r.queryByTestId('vista-catalogo') ?? r.getByTestId('vista-alternar'))
  await waitFor(() => expect(r.getByTestId('herramientas-catalogo')).toBeTruthy())
  return r
}

const ventana = Dimensions.get('window')
afterEach(() => act(() => Dimensions.set({ window: ventana, screen: ventana })))

const anchoDe = (ancho: number) => ({ nativeEvent: { layout: { x: 0, y: 0, width: ancho, height: 44 } } })

describe('La fila de herramientas del catálogo no se sale de la pantalla', () => {
  it('en un teléfono estrecho «Elegir» queda en un botón con su icono, y elegir sigue funcionando', async () => {
    const r = await alCatalogo()
    await act(async () => fireEvent(r.getByTestId('herramientas-catalogo'), 'layout', anchoDe(340)))
    const elegir = r.getByTestId('seleccionar')
    expect(elegir.props.accessibilityLabel).toBe('Elegir varios libros')
    expect(r.queryByText('Elegir')).toBeNull()
    await act(async () => fireEvent.press(elegir))
    expect(r.getByTestId('seleccionar').props.accessibilityLabel).toBe('Terminar de elegir libros')
  })

  it('con sitio, «Elegir» es una ficha con su texto', async () => {
    const r = await alCatalogo()
    await act(async () => fireEvent(r.getByTestId('herramientas-catalogo'), 'layout', anchoDe(700)))
    expect(r.getByText('Elegir')).toBeTruthy()
  })

  it('el orden puede estrecharse (corta su nombre con «…») sin cortar lo que oye el lector de pantalla', async () => {
    const r = await alCatalogo()
    const orden = r.getByTestId('abrir-orden')
    expect(StyleSheet.flatten(orden.props.style)).toEqual(expect.objectContaining({ flexShrink: 1, minWidth: 0 }))
    expect(orden.props.accessibilityLabel).toMatch(/^Ordenar: /)
  })

  it('mientras se eligen libros, el «+» flotante se esconde (tapaba «Todos» de la barra)', async () => {
    /* Un iPhone de 390 × 844: ahí el «+» es flotante (en 320 va en la cabecera). */
    const telefono = { ...ventana, width: 390, height: 844 }
    act(() => Dimensions.set({ window: telefono, screen: telefono }))
    const r = await alCatalogo()
    expect(r.getByTestId('flotante-traer')).toBeTruthy()
    await act(async () => fireEvent.press(r.getByTestId('seleccionar')))
    expect(r.queryByTestId('flotante-traer')).toBeNull()
    await act(async () => fireEvent.press(r.getByTestId('seleccionar')))
    expect(r.getByTestId('flotante-traer')).toBeTruthy()
  })
})

describe('La miniatura de la lista no parte el título', () => {
  const libro = { ...LIBROS[0], titulo: 'Cuentos de la Alhambra', portadaUrl: null } as EjemplarDTO

  it('a 56 px solo lleva el florón y la inicial; el título va en la fila, al lado', () => {
    const r = render(<PortadaGenerada libro={libro} ancho={56} alto={84} />, { wrapper: Envoltura })
    expect(r.getByTestId('portada-inicial').props.children).toBe('C')
    expect(r.queryByText('Cuentos de la Alhambra')).toBeNull()
  })

  it('a tamaño de estante sigue con su título', () => {
    const r = render(<PortadaGenerada libro={libro} ancho={160} alto={240} />, { wrapper: Envoltura })
    expect(r.getByText('Cuentos de la Alhambra')).toBeTruthy()
    expect(r.queryByTestId('portada-inicial')).toBeNull()
  })

  it('la inicial salta el artículo y los signos', () => {
    expect(inicial('El jardín de las delicias')).toBe('J')
    expect(inicial('«La regenta»')).toBe('R')
    expect(inicial('¿Quién?')).toBe('Q')
    expect(inicial('1984')).toBe('1')
  })
})

describe('El selector de estado de la ficha', () => {
  const libro = LIBROS.find((l) => l.tipo === 'LIBRO') as EjemplarDTO

  it('si no caben los cinco en una fila, van 3 + 2 (nunca «Abandonado» solo en otra fila)', async () => {
    const r = render(<FichaLibro ejemplarId={libro.id} />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByTestId('selector-estado')).toBeTruthy())
    await act(async () => fireEvent(r.getByTestId('selector-estado'), 'layout', anchoDe(360)))
    for (const clave of ['POR_LEER', 'PARA_DESPUES', 'LEYENDO', 'LEIDO', 'ABANDONADO'])
      expect(StyleSheet.flatten(r.getByTestId(`estado-${clave}`).props.style).flexBasis).toBe('30%')
  })

  it('con sitio, los cinco en una fila', async () => {
    const r = render(<FichaLibro ejemplarId={libro.id} />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByTestId('selector-estado')).toBeTruthy())
    await act(async () => fireEvent(r.getByTestId('selector-estado'), 'layout', anchoDe(640)))
    expect(StyleSheet.flatten(r.getByTestId('estado-ABANDONADO').props.style).flexBasis).toBe('auto')
  })
})

describe('La marca de descarga habla claro', () => {
  const p = (x: Partial<ProgresoSinConexion>) =>
    ({ ejemplarId: 'e', estado: 'descargando', total: 0, guardados: 0, ...x }) as ProgresoSinConexion

  it('un porcentaje en vez de «Guardando 0/3»; nunca 100 % hasta estar completo', () => {
    expect(textoSinConexion(p({ total: 3, guardados: 0 }))).toBe('Descargando 0 %')
    expect(textoSinConexion(p({ total: 3, guardados: 1 }))).toBe('Descargando 33 %')
    expect(textoSinConexion(p({ total: 200, guardados: 199 }))).toBe('Descargando 99 %')
    expect(textoSinConexion(p({ estado: 'completo', total: 3, guardados: 3 }))).toBe('Sin conexión ✓')
  })

  it('corta, bajo una portada de la rejilla: la flecha y el porcentaje', () => {
    expect(textoSinConexion(p({ total: 4, guardados: 1 }), true)).toBe('↓ 25 %')
    expect(textoSinConexion(p({}), true)).toBe('↓ …')
    expect(textoSinConexion(p({ estado: 'completo' }), true)).toBe('Sin conexión ✓')
  })
})
