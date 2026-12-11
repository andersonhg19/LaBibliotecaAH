import React from 'react'

import { act, fireEvent, render, waitFor } from '@testing-library/react-native'

import * as Auth from '@contextos/AuthContext'
import { PreferenciasProvider } from '@contextos/PreferenciasContext'
import { ThemeProvider } from '@contextos/ThemeContext'
import { PESTANAS, pestanasVisibles } from '@logica/filtros'
import { ESTADOS, esEleccionQuitable, nombreEstado, sinEmpezar } from '@logica/formato'
import { ESTADOS_REGISTRO } from '@logica/leyendo'
import { ELECCION_SUBIDA_INICIAL, ESTADOS_LOTE, ESTADOS_SUBIDA, avisoDeLote, loteDeSubida } from '@logica/lote'
import BibliotecaScreen from '@pantallas/biblioteca/BibliotecaScreen'
import SubirLibros from '@pantallas/biblioteca/SubirLibros'
import FichaLibro from '@pantallas/libro/FichaLibro'
import { estantesService, librosService } from '@servicios/bibliotecaService'
import { cumplePestana, facetas } from '@servicios/mock/consulta'
import { CAPITULOS_DEMO, estantesIniciales, librosIniciales } from '@servicios/mock/datos'
import type { EjemplarDTO, Faceta, FiltroLibrosDTO } from '@tipos'
import { elegirArchivos } from '@utils/elegirArchivos'
import { MENSAJES } from '@utils/mensajes'

/**
 * ============================================================================
 * 0.5.5 · «PARA DESPUÉS» Y UNA PESTAÑA POR CADA ESTADO
 * ============================================================================
 * «Para después» es lo pendiente que interesa menos, aparte de «Por leer» (lo que sí se va a leer pronto): sin
 * balda en la entrada y sin copia en el dispositivo, con su pestaña en el catálogo. Y cada estado se puede filtrar
 * con su pestaña y su cuenta; las nuevas solo salen si tienen algo, para no llenar la barra de ceros.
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
const paraDespues = soloLibros.filter((l) => l.estado === 'PARA_DESPUES')
const porId = (id: string) => LIBROS.find((l) => l.id === id) as EjemplarDTO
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

const porPestana = (f: FiltroLibrosDTO) => pagina(LIBROS.filter((l) => cumplePestana(l, f.pestana)))

const conCuentas = (pestanas: Faceta[]) =>
  mockLibros.facetas.mockResolvedValue(
    ok({ autores: [], generos: [], anios: [], formatos: [], etiquetas: [], pestanas }),
  )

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
  conCuentas(facetas(LIBROS).pestanas ?? [])
  mockLibros.detalle.mockImplementation(async (id) => ok({ ...porId(id), capitulos: CAPITULOS_DEMO, progreso: null }))
  mockLibros.guardar.mockImplementation(async (d) => ok({ ...porId(d.id), ...d } as EjemplarDTO))
  mockLibros.lote.mockImplementation(async (d) =>
    ok(d.ids.map((id) => ({ ...porId(id), estado: d.estado ?? 'SIN_ESTADO' }))),
  )
  mockEstantes.todos.mockResolvedValue(ok(estantes))
  mockEstantes.libros.mockResolvedValue(ok([]))
})

describe('«Para después», la regla', () => {
  it('es un estado sin empezar: al empezar a leerlo pasa a «Leyendo»', () => {
    expect(sinEmpezar('PARA_DESPUES')).toBe(true)
    expect(sinEmpezar('ABANDONADO')).toBe(false)
  })

  it('se elige en la ficha (justo después de «Por leer») y, como «Por leer», tocarlo otra vez lo quita', () => {
    expect(ESTADOS.map((e) => e.clave)).toEqual(['POR_LEER', 'PARA_DESPUES', 'LEYENDO', 'LEIDO', 'ABANDONADO'])
    expect(nombreEstado('PARA_DESPUES')).toBe('Para después')
    expect(esEleccionQuitable('PARA_DESPUES')).toBe(true)
    expect(esEleccionQuitable('POR_LEER')).toBe(true)
    expect(esEleccionQuitable('LEIDO')).toBe(false)
  })

  it('se ofrece al subir, en la elección múltiple y al apuntar un libro sin archivo', () => {
    expect(ESTADOS_SUBIDA.map((o) => o.estado)).toContain('PARA_DESPUES')
    expect(ESTADOS_LOTE.map((o) => o.estado)).toContain('PARA_DESPUES')
    expect(ESTADOS_REGISTRO).toContain('PARA_DESPUES')
    expect(avisoDeLote(2, 'PARA_DESPUES')).toBe('2 libros en «Para después»')
    const nuevo = { ...soloLibros[0], yaLoTenias: false }
    expect(loteDeSubida([nuevo], { ...ELECCION_SUBIDA_INICIAL, estado: 'PARA_DESPUES' })).toEqual({
      ids: [nuevo.id],
      estado: 'PARA_DESPUES',
    })
  })

  it('la demostración lo filtra como el servidor: solo libros en ese estado', () => {
    expect(paraDespues.length).toBeGreaterThan(0)
    expect(LIBROS.filter((l) => cumplePestana(l, 'PARA_DESPUES'))).toEqual(paraDespues)
    expect(LIBROS.filter((l) => cumplePestana(l, 'POR_LEER')).some((l) => l.estado === 'PARA_DESPUES')).toBe(false)
    const n = facetas(LIBROS).pestanas ?? []
    expect(n.find((p) => p.nombre === 'PARA_DESPUES')?.n).toBe(paraDespues.length)
    expect(n.find((p) => p.nombre === 'SIN_ESTADO')?.n).toBe(soloLibros.filter((l) => l.estado === 'SIN_ESTADO').length)
  })
})

describe('Una pestaña por estado, sin llenar la barra de ceros', () => {
  const ocasionales = PESTANAS.filter((p) => p.ocasional).map((p) => p.clave)

  it('las ocasionales son Para después, Abandonados y Sin estado', () => {
    expect(ocasionales).toEqual(['PARA_DESPUES', 'ABANDONADOS', 'SIN_ESTADO'])
  })

  it('salen si tienen algo o están abiertas; sin cuentas (cargando o servidor viejo), no', () => {
    const cuentas = [
      { nombre: 'PARA_DESPUES', n: 3 },
      { nombre: 'ABANDONADOS', n: 0 },
      { nombre: 'SIN_ESTADO', n: 0 },
    ]
    const claves = (c: Faceta[] | undefined, activa: Parameters<typeof pestanasVisibles>[1]) =>
      pestanasVisibles(c, activa).map((p) => p.clave)
    expect(claves(cuentas, 'TODO')).toContain('PARA_DESPUES')
    expect(claves(cuentas, 'TODO')).not.toContain('ABANDONADOS')
    expect(claves(cuentas, 'SIN_ESTADO')).toContain('SIN_ESTADO')
    expect(claves(undefined, 'TODO').filter((c) => ocasionales.includes(c))).toEqual([])
    /* Las de siempre no se esconden nunca, aunque estén a cero. */
    expect(claves([{ nombre: 'POR_LEER', n: 0 }], 'TODO')).toContain('POR_LEER')
  })
})

const alCatalogo = async () => {
  const r = render(<BibliotecaScreen navigation={nav} route={{ key: 'b', name: 'Biblioteca' }} />, {
    wrapper: Envoltura,
  })
  fireEvent.press(r.getByTestId('vista-catalogo'))
  await waitFor(() => expect(r.getByTestId('pestana-TODO')).toBeTruthy())
  return r
}

describe('El catálogo', () => {
  it('«Para después» sale en «Tu lectura» con su cuenta y abre solo esos libros', async () => {
    const r = await alCatalogo()
    await waitFor(() => expect(r.getByLabelText(`Para después, ${paraDespues.length} libro`)).toBeTruthy())
    await act(async () => fireEvent.press(r.getByTestId('pestana-PARA_DESPUES')))
    await waitFor(() =>
      expect(mockLibros.todos).toHaveBeenLastCalledWith(expect.objectContaining({ pestana: 'PARA_DESPUES' })),
    )
    expect(r.getByTestId('pestana-PARA_DESPUES').props.accessibilityState.selected).toBe(true)
  })

  it('una pestaña de estado sin libros no sale', async () => {
    conCuentas([
      { nombre: 'TODO', n: 5 },
      { nombre: 'PARA_DESPUES', n: 0 },
      { nombre: 'ABANDONADOS', n: 2 },
      { nombre: 'SIN_ESTADO', n: 0 },
    ])
    const r = await alCatalogo()
    await waitFor(() => expect(r.getByTestId('pestana-ABANDONADOS')).toBeTruthy())
    expect(r.queryByTestId('pestana-PARA_DESPUES')).toBeNull()
    expect(r.queryByTestId('pestana-SIN_ESTADO')).toBeNull()
  })

  it('la elección múltiple pasa los elegidos a «Para después»', async () => {
    const r = await alCatalogo()
    const [a] = soloLibros
    await waitFor(() => expect(r.getByTestId(`catalogo-${a.id}`)).toBeTruthy())
    fireEvent.press(r.getByTestId('seleccionar'))
    fireEvent.press(r.getByTestId(`catalogo-${a.id}`))
    fireEvent.press(r.getByTestId('cambiar-estado-lote'))
    await act(async () => fireEvent.press(r.getByTestId('lote-PARA_DESPUES')))
    expect(mockLibros.lote).toHaveBeenCalledWith({ ids: [a.id], estado: 'PARA_DESPUES' })
    expect(aviso).toHaveBeenCalledWith('success', '1 libro en «Para después»')
  })
})

describe('La entrada', () => {
  it('no tiene balda «Para después» (solo «Por leer»): no se pide esa lista', async () => {
    const r = render(<BibliotecaScreen navigation={nav} route={{ key: 'b', name: 'Biblioteca' }} />, {
      wrapper: Envoltura,
    })
    await waitFor(() => expect(r.getByLabelText(/^Recién llegados/)).toBeTruthy())
    expect(mockLibros.todos).not.toHaveBeenCalledWith(expect.objectContaining({ pestana: 'PARA_DESPUES' }))
  })
})

describe('La ficha', () => {
  const sinEstado = soloLibros.find((l) => l.estado === 'POR_LEER' && l.archivoId) as EjemplarDTO

  it('elegir «Para después» lo guarda', async () => {
    mockLibros.detalle.mockResolvedValue(ok({ ...sinEstado, estado: 'SIN_ESTADO', capitulos: [], progreso: null }))
    const r = render(<FichaLibro ejemplarId={sinEstado.id} />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByTestId('estado-PARA_DESPUES')).toBeTruthy())
    await act(async () => fireEvent.press(r.getByTestId('estado-PARA_DESPUES')))
    expect(mockLibros.guardar).toHaveBeenCalledWith({ id: sinEstado.id, estado: 'PARA_DESPUES' })
  })

  it('tocarlo otra vez lo deja sin estado y lo dice', async () => {
    mockLibros.detalle.mockResolvedValue(ok({ ...sinEstado, estado: 'PARA_DESPUES', capitulos: [], progreso: null }))
    const r = render(<FichaLibro ejemplarId={sinEstado.id} />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByTestId('estado-PARA_DESPUES').props.accessibilityState.checked).toBe(true))
    await act(async () => fireEvent.press(r.getByTestId('estado-PARA_DESPUES')))
    expect(mockLibros.guardar).toHaveBeenCalledWith({ id: sinEstado.id, estado: 'SIN_ESTADO' })
    await waitFor(() => expect(aviso).toHaveBeenCalledWith('success', MENSAJES.quitadoDeParaDespues))
  })
})

describe('Traer libros', () => {
  it('«Para después» para todo el lote va a los que llegaron nuevos', async () => {
    const archivo = Object.assign(new Blob(['x']), { name: 'uno.epub' }) as unknown as File
    ;(elegirArchivos as jest.Mock).mockResolvedValue([archivo])
    const [a] = soloLibros
    mockLibros.subir.mockResolvedValueOnce(ok([{ ...a, estado: 'SIN_ESTADO' as const }]))
    const onSubidos = jest.fn()
    const r = render(<SubirLibros visible onCerrar={jest.fn()} onSubidos={onSubidos} />, { wrapper: Envoltura })
    await act(async () => fireEvent.press(r.getByTestId('elegir-archivos')))
    await waitFor(() => expect(r.getByTestId('eleccion-lote')).toBeTruthy())
    fireEvent.press(r.getByTestId('lote-estado-PARA_DESPUES'))
    await act(async () => fireEvent.press(r.getByTestId('subir')))
    await waitFor(() => expect(onSubidos).toHaveBeenCalled())
    expect(mockLibros.lote).toHaveBeenCalledWith({ ids: [a.id], estado: 'PARA_DESPUES' })
  })
})
