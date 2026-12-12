import React from 'react'

import { act, fireEvent, render, waitFor } from '@testing-library/react-native'

import * as Auth from '@contextos/AuthContext'
import { PreferenciasProvider } from '@contextos/PreferenciasContext'
import { ThemeProvider } from '@contextos/ThemeContext'
import BibliotecaScreen from '@pantallas/biblioteca/BibliotecaScreen'
import SubirLibros from '@pantallas/biblioteca/SubirLibros'
import { estantesService, librosService } from '@servicios/bibliotecaService'
import { estantesIniciales, librosIniciales } from '@servicios/mock/datos'
import type { EjemplarDTO, FiltroLibrosDTO } from '@tipos'
import { elegirArchivos } from '@utils/elegirArchivos'

import { elegirVarios } from '../../pruebas/entornoDePantallas'

/**
 * ============================================================================
 * 0.5.4 · «POR LEER», LA BARRA DEL CATÁLOGO Y EL MISMO CAMBIO PARA VARIOS LIBROS
 * ============================================================================
 * Montan las pantallas reales con los servicios simulados.
 */

jest.mock('@servicios/bibliotecaService')
jest.mock('@utils/elegirArchivos', () => ({
  ...jest.requireActual('@utils/elegirArchivos'),
  elegirArchivos: jest.fn(),
}))
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true, replace: jest.fn() }),
}))

const ok = <T,>(object: T) => ({ correct: true, message: 'OK', errorCode: 0, object })
const LIBROS = librosIniciales()
const { estantes } = estantesIniciales()
const soloLibros = LIBROS.filter((l) => l.tipo === 'LIBRO')
const porLeer = soloLibros.filter((l) => l.estado === 'POR_LEER')
const pagina = (list: EjemplarDTO[], total = list.length) =>
  ok({ page: 0, size: 30, totalPage: 1, totalElements: total, list })
const mockLibros = librosService as jest.Mocked<typeof librosService>
const mockEstantes = estantesService as jest.Mocked<typeof estantesService>
const aviso = (globalThis as unknown as { __mockShowToast: jest.Mock }).__mockShowToast

const Envoltura: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <ThemeProvider>
    <PreferenciasProvider>{children}</PreferenciasProvider>
  </ThemeProvider>
)

const nav = {
  navigate: jest.fn(),
  goBack: jest.fn(),
  canGoBack: () => true,
  addListener: () => () => undefined,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- las pantallas reciben las props de react-navigation
} as any

const porPestana = (f: FiltroLibrosDTO) => {
  const p = f.pestana ?? 'TODO'
  if (p === 'LEYENDO') return pagina(soloLibros.filter((l) => l.estado === 'LEYENDO'))
  if (p === 'POR_LEER') return pagina(porLeer, 31)
  if (p === 'DESEOS') return pagina(LIBROS.filter((l) => l.tipo === 'DESEO'))
  if (p === 'DOCUMENTOS') return pagina(LIBROS.filter((l) => l.tipo === 'DOCUMENTO'))
  return pagina(soloLibros)
}

beforeEach(() => {
  jest.clearAllMocks()
  jest.spyOn(Auth, 'useAuth').mockReturnValue({
    user: { userId: '1', name: 'Lectora', email: 'l@casa', roles: ['USER'] },
    token: 't',
    loading: false,
    isAuthenticated: true,
    esAdmin: false,
    login: jest.fn(),
    register: jest.fn(),
    logout: jest.fn(),
    updateUser: jest.fn(),
  })
  mockLibros.todos.mockImplementation(async (f) => porPestana(f))
  mockLibros.facetas.mockResolvedValue(
    ok({
      autores: [],
      generos: [],
      anios: [],
      formatos: [{ nombre: 'EPUB', n: 9 }],
      etiquetas: [],
      pestanas: [
        { nombre: 'TODO', n: 12 },
        { nombre: 'POR_LEER', n: 31 },
        { nombre: 'LEYENDO', n: 2 },
      ],
    }),
  )
  mockLibros.lote.mockImplementation(async (d) =>
    ok(
      d.ids.map((id) => ({
        ...(soloLibros.find((l) => l.id === id) as EjemplarDTO),
        estado: d.estado ?? 'SIN_ESTADO',
      })),
    ),
  )
  mockEstantes.todos.mockResolvedValue(ok(estantes))
  mockEstantes.libros.mockResolvedValue(ok([]))
})

const alCatalogo = async () => {
  const r = render(<BibliotecaScreen navigation={nav} route={{ key: 'b', name: 'Biblioteca' }} />, {
    wrapper: Envoltura,
  })
  fireEvent.press(r.getByTestId('vista-catalogo'))
  await waitFor(() => expect(r.getByTestId('pestana-TODO')).toBeTruthy())
  return r
}

describe('La entrada tiene su balda «Por leer»', () => {
  it('sale con sus libros y su cuenta, y «Ver todos» abre el catálogo en «Por leer»', async () => {
    const r = render(<BibliotecaScreen navigation={nav} route={{ key: 'b', name: 'Biblioteca' }} />, {
      wrapper: Envoltura,
    })
    await waitFor(() => expect(r.getByLabelText(`Por leer, ${porLeer.length} de 31`)).toBeTruthy())
    expect(mockLibros.todos).toHaveBeenCalledWith(expect.objectContaining({ pestana: 'POR_LEER', orden: 'RECIENTES' }))
    await act(async () => fireEvent.press(r.getByTestId('ver-todos-por-leer')))
    await waitFor(() => expect(r.getByTestId('pestana-POR_LEER').props.accessibilityState.selected).toBe(true))
  })

  it('si no hay ninguno, la balda no sale', async () => {
    mockLibros.todos.mockImplementation(async (f) => (f.pestana === 'POR_LEER' ? pagina([]) : porPestana(f)))
    const r = render(<BibliotecaScreen navigation={nav} route={{ key: 'b', name: 'Biblioteca' }} />, {
      wrapper: Envoltura,
    })
    await waitFor(() => expect(r.getByLabelText(new RegExp(`^Recién llegados`))).toBeTruthy())
    expect(r.queryByTestId('ver-todos-por-leer')).toBeNull()
  })
})

describe('La barra del catálogo', () => {
  it('cada pestaña dice cuántos libros tiene, sin pedir abrir los filtros', async () => {
    const r = await alCatalogo()
    await waitFor(() => expect(r.getByLabelText(/^Por leer, 31/)).toBeTruthy())
    /* 0.6.0: sin rótulos; un filete separa el estado de tus libros de las otras listas. */
    expect(r.queryByText('Tu lectura')).toBeNull()
    expect(r.getByTestId('filete-listas')).toBeTruthy()
  })

  it('la hoja de orden agrupa los órdenes y elegir uno la cierra', async () => {
    const r = await alCatalogo()
    await act(async () => fireEvent.press(r.getByTestId('abrir-orden')))
    expect(r.getByText('Por fecha')).toBeTruthy()
    expect(r.getByText('Por el libro')).toBeTruthy()
    expect(r.getByText('Por tu lectura')).toBeTruthy()
    await act(async () => fireEvent.press(r.getByTestId('orden-TITULO')))
    await waitFor(() => expect(mockLibros.todos).toHaveBeenLastCalledWith(expect.objectContaining({ orden: 'TITULO' })))
  })
})

describe('Elegir varios libros en el catálogo', () => {
  it('cambia el estado de los elegidos de una vez y lo avisa', async () => {
    const r = await alCatalogo()
    const [a, b] = soloLibros
    await waitFor(() => expect(r.getByTestId(`catalogo-${a.id}`)).toBeTruthy())
    elegirVarios(r)
    expect(r.getByTestId('barra-seleccion')).toBeTruthy()
    expect(r.getByTestId('cambiar-estado-lote').props.accessibilityState.disabled).toBe(true)
    fireEvent.press(r.getByTestId(`catalogo-${a.id}`))
    fireEvent.press(r.getByTestId(`catalogo-${b.id}`))
    expect(r.getByTestId(`catalogo-${a.id}`).props.accessibilityState.checked).toBe(true)
    expect(r.getByText('2 elegidos')).toBeTruthy()
    fireEvent.press(r.getByTestId('cambiar-estado-lote'))
    await act(async () => fireEvent.press(r.getByTestId('lote-POR_LEER')))
    expect(mockLibros.lote).toHaveBeenCalledWith({ ids: [a.id, b.id], estado: 'POR_LEER' })
    expect(aviso).toHaveBeenCalledWith('success', '2 libros en «Por leer»')
    await waitFor(() => expect(r.queryByTestId('barra-seleccion')).toBeNull())
  })

  it('tocar un libro dos veces lo deja fuera; «Todos» elige los de la lista', async () => {
    const r = await alCatalogo()
    const [a] = soloLibros
    await waitFor(() => expect(r.getByTestId(`catalogo-${a.id}`)).toBeTruthy())
    elegirVarios(r)
    fireEvent.press(r.getByTestId(`catalogo-${a.id}`))
    fireEvent.press(r.getByTestId(`catalogo-${a.id}`))
    expect(r.getByTestId(`catalogo-${a.id}`).props.accessibilityState.checked).toBe(false)
    fireEvent.press(r.getByTestId('elegir-todos'))
    expect(r.getByText(`${soloLibros.length} elegidos`)).toBeTruthy()
  })

  it('si el servidor lo rechaza, no se cierra y lo dice', async () => {
    mockLibros.lote.mockResolvedValue({
      correct: false,
      message: 'Uno de los libros ya no está',
      errorCode: 102,
      object: [] as EjemplarDTO[],
    })
    const r = await alCatalogo()
    const [a] = soloLibros
    await waitFor(() => expect(r.getByTestId(`catalogo-${a.id}`)).toBeTruthy())
    elegirVarios(r)
    fireEvent.press(r.getByTestId(`catalogo-${a.id}`))
    fireEvent.press(r.getByTestId('cambiar-estado-lote'))
    await act(async () => fireEvent.press(r.getByTestId('lote-LEIDO')))
    expect(aviso).toHaveBeenCalledWith('error', expect.any(String), expect.any(String))
    expect(r.getByTestId('barra-seleccion')).toBeTruthy()
  })

  it('en Deseos no se eligen libros', async () => {
    const r = await alCatalogo()
    await act(async () => fireEvent.press(r.getByTestId('pestana-DESEOS')))
    fireEvent.press(r.getByTestId('opciones-catalogo'))
    expect(r.queryByTestId('seleccionar')).toBeNull()
    expect(r.getByTestId('vista-lista')).toBeTruthy()
  })
})

describe('Traer un lote de libros con su estado, colecciones y etiquetas', () => {
  const archivo = (nombre: string) => Object.assign(new Blob(['x']), { name: nombre }) as unknown as File

  it('lo elegido se pone a los que llegaron nuevos, no a los que ya tenías', async () => {
    ;(elegirArchivos as jest.Mock).mockResolvedValue([archivo('uno.epub'), archivo('dos.epub')])
    const [a, b] = soloLibros
    mockLibros.subir
      .mockResolvedValueOnce(ok([{ ...a, estado: 'SIN_ESTADO' as const }]))
      .mockResolvedValueOnce(ok([{ ...b, yaLoTenias: true }]))
    const onSubidos = jest.fn()
    const r = render(<SubirLibros visible onCerrar={jest.fn()} onSubidos={onSubidos} />, { wrapper: Envoltura })
    await act(async () => fireEvent.press(r.getByTestId('elegir-archivos')))
    await waitFor(() => expect(r.getByTestId('eleccion-lote')).toBeTruthy())
    fireEvent.press(r.getByTestId('lote-estado-POR_LEER'))
    await waitFor(() => expect(r.getByTestId(`lote-coleccion-${estantes[0].id}`)).toBeTruthy())
    fireEvent.press(r.getByTestId(`lote-coleccion-${estantes[0].id}`))
    fireEvent.changeText(r.getByTestId('lote-etiquetas'), 'verano, #club')
    await act(async () => fireEvent.press(r.getByTestId('subir')))
    await waitFor(() => expect(onSubidos).toHaveBeenCalled())
    expect(mockLibros.lote).toHaveBeenCalledWith({
      ids: [a.id],
      estado: 'POR_LEER',
      etiquetas: ['verano', 'club'],
      estantes: [estantes[0].id],
    })
    expect(onSubidos.mock.calls[0][0][0].estado).toBe('POR_LEER')
  })

  it('sin elegir nada llegan sin estado y no se manda ningún lote', async () => {
    ;(elegirArchivos as jest.Mock).mockResolvedValue([archivo('uno.epub')])
    mockLibros.subir.mockResolvedValueOnce(ok([{ ...soloLibros[0], estado: 'SIN_ESTADO' as const }]))
    const onSubidos = jest.fn()
    const r = render(<SubirLibros visible onCerrar={jest.fn()} onSubidos={onSubidos} />, { wrapper: Envoltura })
    await act(async () => fireEvent.press(r.getByTestId('elegir-archivos')))
    await act(async () => fireEvent.press(r.getByTestId('subir')))
    await waitFor(() => expect(onSubidos).toHaveBeenCalled())
    expect(mockLibros.lote).not.toHaveBeenCalled()
  })

  it('si el lote falla, los libros ya están y se avisa', async () => {
    ;(elegirArchivos as jest.Mock).mockResolvedValue([archivo('uno.epub')])
    mockLibros.subir.mockResolvedValueOnce(ok([{ ...soloLibros[0], estado: 'SIN_ESTADO' as const }]))
    mockLibros.lote.mockRejectedValue(new Error('sin red'))
    const onSubidos = jest.fn()
    const r = render(<SubirLibros visible onCerrar={jest.fn()} onSubidos={onSubidos} />, { wrapper: Envoltura })
    await act(async () => fireEvent.press(r.getByTestId('elegir-archivos')))
    fireEvent.press(r.getByTestId('lote-estado-LEYENDO'))
    await act(async () => fireEvent.press(r.getByTestId('subir')))
    await waitFor(() => expect(onSubidos).toHaveBeenCalled())
    expect(aviso).toHaveBeenCalledWith('warning', expect.stringContaining('estado'))
  })

  it('al cumplir un deseo no se ofrece el lote', async () => {
    const deseo = LIBROS.find((l) => l.tipo === 'DESEO') as EjemplarDTO
    ;(elegirArchivos as jest.Mock).mockResolvedValue([archivo('uno.epub')])
    const r = render(<SubirLibros visible deseo={deseo} onCerrar={jest.fn()} onSubidos={jest.fn()} />, {
      wrapper: Envoltura,
    })
    await act(async () => fireEvent.press(r.getByTestId('elegir-archivos')))
    expect(r.queryByTestId('eleccion-lote')).toBeNull()
  })
})
