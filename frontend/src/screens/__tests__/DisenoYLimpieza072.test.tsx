/*
 * 0.7.2 · DISEÑO, VELOCIDAD Y LIMPIEZA (QA web). Sin red, la entrada enseña la última estantería con un aviso
 * sereno (W-01); el catálogo va a tres columnas en el teléfono; un error nunca repite el título como mensaje
 * (W-05); la demostración conoce las carpetas (W-06); y el ruido de WebKit no llega al diario (W-07).
 */
import React from 'react'

import AsyncStorage from '@react-native-async-storage/async-storage'
import { fireEvent, render, waitFor } from '@testing-library/react-native'

import EstadoError, { mensajeConPista } from '@componentes/molecules/EstadoError'
import * as Auth from '@contextos/AuthContext'
import { PreferenciasProvider } from '@contextos/PreferenciasContext'
import { ThemeProvider } from '@contextos/ThemeContext'
import {
  PREFIJO_COPIA_ESTANTERIA,
  claveCopiaEstanteria,
  guardarCopiaEstanteria,
  leerCopiaEstanteria,
} from '@logica/copiaEstanteria'
import BibliotecaScreen from '@pantallas/biblioteca/BibliotecaScreen'
import { columnasCatalogo } from '@pantallas/biblioteca/Catalogo'
import { esCopiaDeEstanteria } from '@pantallas/biblioteca/Estanteria'
import { estantesService, librosService } from '@servicios/bibliotecaService'
import { adaptadorDemo } from '@servicios/mock/adaptador'
import { librosIniciales } from '@servicios/mock/datos'
import type { EjemplarDTO } from '@tipos'
import { detalleDeFallo, olvidarFallosAnotados } from '@utils/fallos'

jest.mock('@servicios/bibliotecaService')
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true, replace: jest.fn() }),
}))

const LIBROS = librosIniciales().filter((l) => l.tipo === 'LIBRO') as EjemplarDTO[]
const mockLibros = librosService as jest.Mocked<typeof librosService>
const mockEstantes = estantesService as jest.Mocked<typeof estantesService>
const mockGuardado = AsyncStorage as jest.Mocked<typeof AsyncStorage>
const sinRed = Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' })

const COPIA = {
  leyendo: [LIBROS[0]],
  porLeer: [],
  totalPorLeer: 0,
  recientes: [LIBROS[1]],
  totalRecientes: 1,
  estantes: [],
  todos: null,
  agrupar: 'COLECCIONES',
}

const Envoltura: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <ThemeProvider>
    <PreferenciasProvider>{children}</PreferenciasProvider>
  </ThemeProvider>
)

beforeEach(() => {
  jest.clearAllMocks()
  jest.spyOn(Auth, 'useAuth').mockReturnValue({
    user: { userId: '7', name: 'Lectora', email: 'l@casa', roles: ['USER'] },
    token: 't',
    loading: false,
    isAuthenticated: true,
    esAdmin: false,
    login: jest.fn(),
    register: jest.fn(),
    logout: jest.fn(),
    updateUser: jest.fn(),
  })
})

describe('W-01 · la última estantería', () => {
  it('se guarda por usuario y se lee solo si tiene la forma de una estantería', async () => {
    const guardado: Record<string, string> = {}
    mockGuardado.setItem.mockImplementation(async (k, v) => {
      guardado[k] = v
    })
    mockGuardado.getItem.mockImplementation(async (k) => guardado[k] ?? null)
    await guardarCopiaEstanteria('7', COPIA)
    expect(Object.keys(guardado)).toEqual([claveCopiaEstanteria('7')])
    expect(claveCopiaEstanteria('7').startsWith(PREFIJO_COPIA_ESTANTERIA)).toBe(true)
    expect(await leerCopiaEstanteria('7', esCopiaDeEstanteria)).toEqual(COPIA)
    expect(await leerCopiaEstanteria('8', esCopiaDeEstanteria)).toBeNull()
    guardado[claveCopiaEstanteria('7')] = JSON.stringify({ v: 1, datos: { leyendo: 'basura' } })
    expect(await leerCopiaEstanteria('7', esCopiaDeEstanteria)).toBeNull()
    guardado[claveCopiaEstanteria('7')] = '{no es json'
    expect(await leerCopiaEstanteria('7', esCopiaDeEstanteria)).toBeNull()
  })

  it('sin red, la entrada enseña la última estantería con «Sin conexión · mostrando lo último»', async () => {
    mockGuardado.getItem.mockImplementation(async (k) =>
      k === claveCopiaEstanteria('7') ? JSON.stringify({ v: 1, datos: COPIA }) : null,
    )
    mockLibros.todos.mockRejectedValue(sinRed)
    mockEstantes.todos.mockRejectedValue(sinRed)
    const nav = { navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true, addListener: () => () => undefined }
    const r = render(<BibliotecaScreen navigation={nav as never} route={{ key: 'b', name: 'Biblioteca' } as never} />, {
      wrapper: Envoltura,
    })
    await waitFor(() => expect(r.getByTestId('aviso-sin-red')).toBeTruthy())
    expect(r.getByText('Sin conexión · mostrando lo último')).toBeTruthy()
    expect(r.getAllByLabelText(new RegExp(LIBROS[1].titulo)).length).toBeGreaterThan(0)
    expect(r.queryByTestId('estado-sin-red')).toBeNull()
    const antes = mockLibros.todos.mock.calls.length
    fireEvent.press(r.getByTestId('aviso-sin-red'))
    await waitFor(() => expect(mockLibros.todos.mock.calls.length).toBeGreaterThan(antes))
  })
})

describe('diseño y una sola voz en los errores', () => {
  it('el catálogo va a tres columnas en el teléfono y crece con la pantalla', () => {
    expect(columnasCatalogo(320)).toBe(2)
    expect(columnasCatalogo(390)).toBe(3)
    expect(columnasCatalogo(768)).toBe(6)
    expect(columnasCatalogo(1366)).toBe(8)
  })

  it('W-05: si el mensaje repite el título, se dice qué hacer en su lugar', () => {
    expect(mensajeConPista('No se pudo abrir el libro', 'No se pudo abrir el libro.')).toMatch(/Inténtalo de nuevo/)
    expect(mensajeConPista('No se pudo cargar', 'Sin permiso')).toBe('Sin permiso')
    const r = render(
      <EstadoError
        titulo="No se pudo abrir el libro"
        mensaje="No se pudo abrir el libro"
        pista="Otra pista."
        onReintentar={() => {}}
      />,
      { wrapper: Envoltura },
    )
    expect(r.getAllByText('No se pudo abrir el libro')).toHaveLength(1)
    expect(r.getByText('Otra pista.')).toBeTruthy()
  })
})

describe('W-06 · la demostración conoce las carpetas', () => {
  const pedir = async (url: string, data?: unknown) =>
    (await adaptadorDemo({ url, method: 'post', data: data ? JSON.stringify(data) : undefined } as never)).data
  it('lista las carpetas y su contenido (antes: «La demostración no conoce…»)', async () => {
    const carpetas = await pedir('/carpetas/all')
    expect(carpetas.correct).toBe(true)
    expect(carpetas.object.length).toBeGreaterThan(0)
    const raiz = await pedir('/carpetas/contenido', {})
    expect(raiz.correct).toBe(true)
    const borrar = await pedir(`/carpetas/delete/${carpetas.object[0].id}`)
    expect(borrar.correct).toBe(true)
  })
})

describe('W-07 · el ruido de WebKit no va al diario', () => {
  it('una petición cortada al navegar y el sonido ya parado son ruido; un fallo de verdad no', () => {
    olvidarFallosAnotados()
    const fallo = (error: unknown) => detalleDeFallo({ tipo: 'fallo-global', donde: 'promesa', error })
    expect(fallo(new TypeError('Fetch API cannot load https://x/portada.svg due to access control checks.'))).toBeNull()
    expect(fallo(new Error('Context is stopped'))).toBeNull()
    expect(fallo(new TypeError("Cannot read properties of null (reading 'style')"))).toMatch(/^promesa: TypeError/)
  })
})
