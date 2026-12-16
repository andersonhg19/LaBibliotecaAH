/*
 * 0.7.4 · OPTIMIZACIÓN WEB. La entrada pedía tres /libros/all (Leyendo, Por leer, Recién llegados), /estantes/all
 * y luego un /estantes/{id}/libros por estante, en cascada: ahora es UNA petición, /libros/entrada (contrato
 * v1.16), con lo mismo en pantalla. Un servidor sin esa ruta (404) se atiende como antes, y se recuerda. Una
 * respuesta sacada de la copia del service worker no decide qué copias de «Leyendo» se borran.
 */
import React from 'react'

import { act, render, waitFor } from '@testing-library/react-native'

import * as Auth from '@contextos/AuthContext'
import { PreferenciasProvider } from '@contextos/PreferenciasContext'
import { ThemeProvider } from '@contextos/ThemeContext'
import * as Leyendo from '@logica/leyendo'
import BibliotecaScreen from '@pantallas/biblioteca/BibliotecaScreen'
import { olvidarSinEntrada } from '@pantallas/biblioteca/Estanteria'
import api from '@servicios/api'
import { estantesService, librosService } from '@servicios/bibliotecaService'
import { adaptadorDemo } from '@servicios/mock/adaptador'
import { librosIniciales } from '@servicios/mock/datos'
import type { EjemplarDTO } from '@tipos'

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true, replace: jest.fn() }),
}))

const SW = require('../../../public/sw-logica.js') as {
  estrategia(p: { url: string; metodo?: string; origen: string }): string | null
}

const LEYENDO = (librosIniciales() as EjemplarDTO[]).filter((l) => l.tipo === 'LIBRO' && l.estado === 'LEYENDO')

const Envoltura: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <ThemeProvider>
    <PreferenciasProvider>{children}</PreferenciasProvider>
  </ThemeProvider>
)

const adaptadorDeAntes = api.defaults.adapter
let pedidas: string[] = []

beforeEach(() => {
  jest.restoreAllMocks()
  olvidarSinEntrada()
  api.defaults.adapter = adaptadorDemo
  pedidas = []
  const post = api.post.bind(api)
  jest.spyOn(api, 'post').mockImplementation((url: string, cuerpo?: unknown, config?: unknown) => {
    /* La cita del día (una vez al día; en las pruebas el almacenamiento no guarda) no es de la estantería. */
    const cita = (cuerpo as { conNotas?: boolean } | undefined)?.conNotas
    if (!cita) pedidas.push(url.replace(/^.*\/v1/, ''))
    return post(url, cuerpo, config as never)
  })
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

afterAll(() => {
  api.defaults.adapter = adaptadorDeAntes
})

const abrir = async () => {
  const nav = { navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true, addListener: () => () => undefined }
  const r = render(<BibliotecaScreen navigation={nav as never} route={{ key: 'b', name: 'Biblioteca' } as never} />, {
    wrapper: Envoltura,
  })
  await waitFor(() => expect(r.getAllByLabelText(new RegExp(LEYENDO[0].titulo)).length).toBeGreaterThan(0))
  return r
}

describe('0.7.4 · la entrada en una sola petición', () => {
  it('abrir la estantería pide solo /libros/entrada (antes 3 × /libros/all + /estantes/all + 1 por estante)', async () => {
    /* Con una colección en la demo, antes eran 3 + 1 + 2 (Favoritos y la colección). */
    const c = await estantesService.guardar({ nombre: 'Clásicos' })
    await estantesService.agregar(c.object.id, LEYENDO[0].id)
    pedidas = []
    const r = await abrir()
    await act(async () => {
      await new Promise((x) => setTimeout(x, 300))
    })
    expect(pedidas.filter((p) => p.startsWith('/libros/') || p.startsWith('/estantes/'))).toEqual(['/libros/entrada'])
    expect(r.getByText('Clásicos')).toBeTruthy()
  })

  it('un servidor sin /libros/entrada (404) se atiende como antes, y no se le vuelve a preguntar', async () => {
    const no = Object.assign(new Error('Request failed with status code 404'), {
      isAxiosError: true,
      response: { status: 404, data: { correct: false, errorCode: 102, message: 'Ruta no encontrada' } },
    })
    const entrada = jest.spyOn(librosService, 'entrada').mockRejectedValue(no)
    const r = await abrir()
    expect(entrada).toHaveBeenCalledTimes(1)
    expect(pedidas.filter((p) => p === '/libros/all').length).toBe(3)
    expect(pedidas).toContain('/estantes/all')
    r.unmount()
    pedidas = []
    await abrir()
    expect(entrada).toHaveBeenCalledTimes(1)
    expect(pedidas).toContain('/libros/all')
  })

  it('otro fallo (sin red) no se toma por «servidor viejo»: sube a useCarga y se vuelve a probar la entrada', async () => {
    const sinRed = Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' })
    const entrada = jest.spyOn(librosService, 'entrada').mockRejectedValueOnce(sinRed)
    const r = render(
      <BibliotecaScreen
        navigation={{ navigate: jest.fn(), addListener: () => () => undefined } as never}
        route={{ key: 'b', name: 'Biblioteca' } as never}
      />,
      { wrapper: Envoltura },
    )
    await waitFor(() => expect(r.getByText('Sin conexión con la biblioteca. Reintentando…')).toBeTruthy())
    expect(pedidas).not.toContain('/libros/all')
    await act(async () => {
      await new Promise((x) => setTimeout(x, 2300))
    })
    await waitFor(() => expect(entrada).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(r.getAllByLabelText(new RegExp(LEYENDO[0].titulo)).length).toBeGreaterThan(0))
  })

  it('con la entrada del servidor se ajustan las copias de «Leyendo»; con la de la copia del service worker, no', async () => {
    const sincronizar = jest.spyOn(Leyendo, 'sincronizarLeyendo').mockImplementation(() => undefined)
    const r = await abrir()
    await waitFor(() => expect(sincronizar).toHaveBeenCalledTimes(1))
    expect((sincronizar.mock.calls[0][0] ?? []).map((l) => l.id)).toEqual(expect.arrayContaining([LEYENDO[0].id]))
    r.unmount()

    const real = librosService.entrada.bind(librosService)
    jest.spyOn(librosService, 'entrada').mockImplementation(async () => ({ ...(await real()), deCopia: true }))
    sincronizar.mockClear()
    await abrir()
    await act(async () => {
      await new Promise((x) => setTimeout(x, 300))
    })
    expect(sincronizar).not.toHaveBeenCalled()
  })

  it('el service worker guarda /libros/entrada como lectura (sin red, la entrada sale de su copia)', () => {
    const API = 'https://casa.ejemplo:7051/BIBLIOTECA-SERVICE/biblioteca/v1'
    expect(SW.estrategia({ url: `${API}/libros/entrada`, metodo: 'POST', origen: 'https://casa.ejemplo:7050' })).toBe(
      'api',
    )
  })
})
