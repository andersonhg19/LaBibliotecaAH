import React from 'react'

import { Text } from 'react-native'

import { act, fireEvent, render, waitFor } from '@testing-library/react-native'

import * as Auth from '@contextos/AuthContext'
import { PreferenciasProvider } from '@contextos/PreferenciasContext'
import { ThemeProvider } from '@contextos/ThemeContext'
import { TAMANO_PAGINA, paginasTrasRefresco, refrescoDePaginas } from '@logica/filtros'
import Catalogo from '@pantallas/biblioteca/Catalogo'
import { librosService } from '@servicios/bibliotecaService'
import type { EjemplarDTO, FiltroLibrosDTO } from '@tipos'

/*
 * AUDITORÍA 2026-12-05 · el catálogo al volver de una ficha.
 *   H06: el refresco por foco pedía solo la primera página: con más de 30 libros se perdían las ya cargadas y el
 *        sitio donde ibas. Ahora pide de una vez las páginas cargadas y «cargar más» sigue desde ahí.
 *   H21: si falla una recarga o «cargar más» con libros en pantalla, se dice al pie con «Reintentar» (antes, nada).
 */

jest.mock('@servicios/bibliotecaService')
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true, replace: jest.fn() }),
}))

const mockLibros = librosService as jest.Mocked<typeof librosService>
const ok = <T,>(object: T) => ({ correct: true, message: 'OK', errorCode: 0, object })

const libro = (i: number) =>
  ({
    id: `e${i}`,
    tipo: 'LIBRO',
    titulo: `Libro ${i}`,
    autores: ['Biblioteca AH'],
    estado: 'POR_LEER',
    formatoOriginal: 'EPUB',
    tienePortada: false,
    archivoId: `a${i}`,
  }) as unknown as EjemplarDTO
const TODOS = Array.from({ length: 70 }, (_, i) => libro(i))

const servir = (f: FiltroLibrosDTO) => {
  const page = f.page ?? 0
  const size = f.size ?? TAMANO_PAGINA
  const list = TODOS.slice(page * size, page * size + size)
  return ok({ page, size, totalPage: Math.ceil(TODOS.length / size), totalElements: TODOS.length, list })
}

const Envoltura: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <ThemeProvider>
    <PreferenciasProvider>{children}</PreferenciasProvider>
  </ThemeProvider>
)

const montar = (version: number) => <Catalogo cabecera={<Text>cabecera</Text>} onAbrir={() => {}} version={version} />

beforeEach(() => {
  jest.clearAllMocks()
  jest.spyOn(Auth, 'useAuth').mockReturnValue({
    user: { userId: '1', name: 'Anderson', email: 'a@casa', roles: [] },
    token: 't',
    loading: false,
    isAuthenticated: true,
    esAdmin: false,
    login: jest.fn(),
    register: jest.fn(),
    logout: jest.fn(),
    updateUser: jest.fn(),
  })
  mockLibros.todos.mockImplementation(async (f) => servir(f))
  mockLibros.facetas.mockResolvedValue(ok({ autores: [], generos: [], anios: [], formatos: [], etiquetas: [] }))
})

describe('H06 · las páginas ya cargadas no se pierden al volver', () => {
  it('lógica: se piden de una vez todas las cargadas (con el tope del servidor) y se sabe en qué página se va', () => {
    expect(refrescoDePaginas(0)).toEqual({ size: 30 })
    expect(refrescoDePaginas(2)).toEqual({ size: 90 })
    expect(refrescoDePaginas(50)).toEqual({ size: 200 })
    expect(paginasTrasRefresco(60, 60, 70)).toEqual({ pagina: 1, totalPaginas: 3 })
    expect(paginasTrasRefresco(70, 90, 70)).toEqual({ pagina: 2, totalPaginas: 3 })
    expect(paginasTrasRefresco(60, 60, null)).toEqual({ pagina: 1, totalPaginas: 3 })
    expect(paginasTrasRefresco(45, 60, null)).toEqual({ pagina: 1, totalPaginas: 2 })
  })

  it('con dos páginas cargadas, el refresco pide las dos juntas y no deja solo la primera', async () => {
    const r = render(montar(0), { wrapper: Envoltura })
    await waitFor(() => expect(mockLibros.todos).toHaveBeenCalledTimes(1))
    const lista = await r.findByTestId('catalogo')
    await act(async () => {
      lista.props.onEndReached?.()
    })
    await waitFor(() => expect(mockLibros.todos).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 })))
    await waitFor(() => expect(r.getByTestId('catalogo').props.data).toHaveLength(60))

    r.rerender(montar(1))
    await waitFor(() =>
      expect(mockLibros.todos).toHaveBeenLastCalledWith(expect.objectContaining({ page: 0, size: 60 })),
    )
    await waitFor(() => expect(r.getByTestId('catalogo').props.data).toHaveLength(60))

    // «Cargar más» sigue por la tercera.
    await act(async () => {
      r.getByTestId('catalogo').props.onEndReached?.()
    })
    await waitFor(() =>
      expect(mockLibros.todos).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2, size: 30 })),
    )
    await waitFor(() => expect(r.getByTestId('catalogo').props.data).toHaveLength(70))
  })
})

describe('H21 · un fallo con libros en pantalla se dice al pie', () => {
  it('falla «cargar más»: aviso con Reintentar, que vuelve a pedir esa página', async () => {
    const r = render(montar(0), { wrapper: Envoltura })
    await waitFor(() => expect(r.getByTestId('catalogo').props.data).toHaveLength(30))
    mockLibros.todos.mockRejectedValueOnce(new Error('Network Error'))
    await act(async () => {
      r.getByTestId('catalogo').props.onEndReached?.()
    })
    expect(await r.findByTestId('catalogo-error-pie')).toBeTruthy()
    // Los libros que había siguen ahí.
    expect(r.getByTestId('catalogo').props.data).toHaveLength(30)
    fireEvent.press(r.getByTestId('catalogo-reintentar'))
    await waitFor(() => expect(r.getByTestId('catalogo').props.data).toHaveLength(60))
    expect(r.queryByTestId('catalogo-error-pie')).toBeNull()
  })
})
