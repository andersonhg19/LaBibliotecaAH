import React from 'react'

import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native'

import { resumenAnios, resumenValoracion, textoVerLibros, valoresALaVista } from '@logica/filtros'
import BibliotecaScreen from '@pantallas/biblioteca/BibliotecaScreen'
import { estantesService, librosService } from '@servicios/bibliotecaService'
import { cumplePestana, facetas as facetasDe } from '@servicios/mock/consulta'
import { estantesIniciales, librosIniciales } from '@servicios/mock/datos'
import { darkColors, lightColors } from '@tema/colors'
import { contraste } from '@tema/contraste'
import type { FiltroLibrosDTO } from '@tipos'

import { Envoltura, conSesionAbierta, navDePrueba, ok } from '../../pruebas/entornoDePantallas'

/**
 * ============================================================================
 * 0.6.0 · EL CATÁLOGO EN DOS FILAS Y LOS FILTROS PLEGADOS
 * ============================================================================
 * Antes, seis franjas de controles (búsqueda, «TU LECTURA», pestañas, «MÁS», pestañas, herramientas y «15 libros»)
 * antes del primer libro, y una hoja de filtros de tres pantallas con el botón al final. Ahora: la búsqueda con
 * filtros, orden y «⋯» al lado; una fila de estados con un filete de latón; los filtros puestos, solo si los hay; y
 * la hoja en acordeones, con «Ver N libros» fijo al pie. Lo elegido, en toda la app, con la placa de latón.
 */

jest.mock('@servicios/bibliotecaService')
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true, replace: jest.fn() }),
}))

const LIBROS = librosIniciales()
const mockLibros = librosService as jest.Mocked<typeof librosService>
const AUTORES = Array.from({ length: 14 }, (_, i) => ({
  nombre: i === 13 ? 'Benito Pérez Galdós' : `Autor ${i}`,
  n: 14 - i,
}))

beforeEach(() => {
  jest.clearAllMocks()
  conSesionAbierta()
  mockLibros.todos.mockImplementation(async (f: FiltroLibrosDTO) => {
    const list = LIBROS.filter(
      (l) => cumplePestana(l, f.pestana) && (!f.generos || f.generos.some((g) => l.generos?.includes(g))),
    )
    return ok({ page: 0, size: 30, totalPage: 1, totalElements: list.length, list })
  })
  mockLibros.facetas.mockResolvedValue(
    ok({ ...facetasDe(LIBROS), autores: AUTORES, generos: [{ nombre: 'Novela', n: 3 }] }),
  )
  ;(estantesService as jest.Mocked<typeof estantesService>).todos.mockResolvedValue(ok(estantesIniciales().estantes))
})

const alCatalogo = async () => {
  const r = render(<BibliotecaScreen navigation={navDePrueba()} route={{ key: 'b', name: 'Biblioteca' }} />, {
    wrapper: Envoltura,
  })
  fireEvent.press(r.queryByTestId('vista-catalogo') ?? r.getByTestId('vista-alternar'))
  await waitFor(() => expect(r.getByTestId('controles-catalogo')).toBeTruthy())
  return r
}

describe('Lo que se ve de cada sección de la hoja de filtros', () => {
  const doce = Array.from({ length: 12 }, (_, i) => `v${i}`)

  it('seis valores y «Ver los 12»; lo elegido se ve aunque esté más abajo', () => {
    expect(valoresALaVista(doce, [], { limite: 6 })).toEqual({ valores: doce.slice(0, 6), ocultos: 6 })
    expect(valoresALaVista(doce, ['v10'], { limite: 6 }).valores).toEqual([...doce.slice(0, 6), 'v10'])
    expect(valoresALaVista(doce, [], { limite: 6, todos: true }).ocultos).toBe(0)
  })

  it('el buscador encuentra sin tildes ni mayúsculas, entre todos', () => {
    expect(valoresALaVista(['Benito Pérez Galdós', 'Rubén Darío'], [], { limite: 1, busca: 'perez' }).valores).toEqual([
      'Benito Pérez Galdós',
    ])
  })

  it('cada cabecera dice lo elegido, y el pie cuántos libros vas a ver', () => {
    expect(resumenAnios({ anioDesde: 1990, anioHasta: null })).toBe('1990–…')
    expect(resumenAnios({ anioDesde: 2001, anioHasta: 2001 })).toBe('2001')
    expect(resumenValoracion({ calificacionMin: 4.5, conNotas: true })).toBe('4,5★ o más · con notas')
    expect(textoVerLibros(7)).toBe('Ver 7 libros')
    expect(textoVerLibros(1)).toBe('Ver 1 libro')
    expect(textoVerLibros(0)).toBe('Ningún libro coincide')
  })
})

describe('Lo elegido es una placa de latón que se lee', () => {
  /* La placa es latón (201,162,39) a ~30 % sobre la tarjeta: el texto de siempre tiene que seguir pasando el AA. */
  const mezcla = (fondo: string, alfa: number) => {
    const c = [1, 3, 5].map((i) => parseInt(fondo.slice(i, i + 2), 16))
    const laton = [201, 162, 39]
    return `#${c
      .map((x, i) =>
        Math.round(laton[i] * alfa + x * (1 - alfa))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')}`
  }
  it.each([
    ['de noche', darkColors, 0.3],
    ['de día', lightColors, 0.32],
  ])('%s, el texto sobre la placa pasa 4,5:1', (_n, c, alfa) => {
    expect(contraste(c.text, mezcla(c.card, alfa))).toBeGreaterThanOrEqual(4.5)
  })
})

describe('El catálogo en dos filas', () => {
  it('búsqueda con filtros, orden y «⋯»; una fila de estados con su filete; sin rótulos ni cuenta suelta', async () => {
    const r = await alCatalogo()
    ;['buscar', 'abrir-filtros', 'abrir-orden', 'opciones-catalogo', 'fila-pestanas', 'filete-listas'].forEach((id) =>
      expect(r.getByTestId(id)).toBeTruthy(),
    )
    expect(r.queryByText('Tu lectura')).toBeNull()
    expect(r.queryByTestId('cuenta-catalogo')).toBeNull()
    expect(r.queryByTestId('filtros-activos')).toBeNull()
  })

  it('con un filtro puesto: su ficha, «N de M», la insignia del embudo y «Limpiar»', async () => {
    const r = await alCatalogo()
    await act(async () => fireEvent.press(r.getByTestId('abrir-filtros')))
    await waitFor(() => expect(r.getByLabelText('Novela, 3')).toBeTruthy())
    await act(async () => fireEvent.press(r.getByLabelText('Novela, 3')))
    await waitFor(() => expect(r.getByTestId('filtros-activos')).toBeTruthy())
    expect(within(r.getByTestId('insignia-filtros')).getByText('1')).toBeTruthy()
    expect(r.getByTestId('abrir-filtros').props.accessibilityLabel).toBe('Filtros, 1 activos')
    await act(async () => fireEvent.press(r.getByTestId('limpiar-filtros')))
    await waitFor(() => expect(r.queryByTestId('filtros-activos')).toBeNull())
  })

  it('buscando sin filtros también dice cuántos coinciden (sin «Limpiar»: la búsqueda se borra en su campo)', async () => {
    const r = await alCatalogo()
    fireEvent.changeText(r.getByTestId('buscar'), 'platero')
    await waitFor(() => expect(r.getByTestId('cuenta-catalogo')).toBeTruthy())
    expect(r.queryByTestId('limpiar-filtros')).toBeNull()
  })

  it('mantener pulsado un libro empieza a elegir, con ese ya elegido', async () => {
    const r = await alCatalogo()
    const libro = LIBROS.find((l) => l.tipo === 'LIBRO')!
    await waitFor(() => expect(r.getByTestId(`catalogo-${libro.id}`)).toBeTruthy())
    fireEvent(r.getByTestId(`catalogo-${libro.id}`), 'longPress')
    expect(r.getByTestId('barra-seleccion')).toBeTruthy()
    expect(r.getByTestId(`catalogo-${libro.id}`).props.accessibilityState.checked).toBe(true)
  })

  it('el botón de la vista abre «Ver como»: portadas o fichas, la actual marcada', async () => {
    const r = await alCatalogo()
    fireEvent.press(r.getByTestId('opciones-catalogo'))
    expect(r.getByTestId('vista-rejilla').props.accessibilityState.checked).toBe(true)
    fireEvent.press(r.getByTestId('vista-lista'))
    fireEvent.press(r.getByTestId('opciones-catalogo'))
    expect(r.getByTestId('vista-lista').props.accessibilityState.checked).toBe(true)
  })

  it('el orden es una columna de opciones; la elegida, marcada', async () => {
    const r = await alCatalogo()
    await act(async () => fireEvent.press(r.getByTestId('abrir-orden')))
    expect(r.getByTestId('orden-RECIENTES').props.accessibilityState.checked).toBe(true)
    expect(r.getByTestId('orden-TITULO').props.accessibilityState.checked).toBe(false)
  })
})

describe('La hoja de filtros, plegada', () => {
  it('Género abierto; Autor plegado, con seis, «Ver los 14» y su buscador; el pie dice cuántos', async () => {
    const r = await alCatalogo()
    await act(async () => fireEvent.press(r.getByTestId('abrir-filtros')))
    await waitFor(() => expect(r.getByTestId('faceta-autor-cabecera')).toBeTruthy())
    expect(r.getByLabelText('Novela, 3')).toBeTruthy()
    expect(r.queryByLabelText('Autor 0, 14')).toBeNull()
    expect(r.getByTestId('hoja-filtros-pie')).toBeTruthy()
    expect(within(r.getByTestId('filtros-ver')).getByText(/^Ver \d+ libros$/)).toBeTruthy()

    fireEvent.press(r.getByTestId('faceta-autor-cabecera'))
    expect(r.getByLabelText('Autor 5, 9')).toBeTruthy()
    expect(r.queryByLabelText('Autor 6, 8')).toBeNull()
    expect(within(r.getByTestId('faceta-autor-ver-todos')).getByText('Ver los 14')).toBeTruthy()
    fireEvent.changeText(r.getByTestId('faceta-autor-buscar'), 'galdos')
    expect(r.getByLabelText('Benito Pérez Galdós, 1')).toBeTruthy()
    expect(r.queryByLabelText('Autor 0, 14')).toBeNull()
  })

  it('una sección con algo elegido dice qué en su cabecera', async () => {
    const r = await alCatalogo()
    await act(async () => fireEvent.press(r.getByTestId('abrir-filtros')))
    await waitFor(() => expect(r.getByLabelText('Novela, 3')).toBeTruthy())
    await act(async () => fireEvent.press(r.getByLabelText('Novela, 3')))
    expect(r.getByTestId('faceta-genero-cabecera').props.accessibilityLabel).toBe('Género: Novela')
  })
})
