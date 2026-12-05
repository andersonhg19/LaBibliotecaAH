import React from 'react'

import { Text } from 'react-native'

import AsyncStorage from '@react-native-async-storage/async-storage'
import { act, render, waitFor } from '@testing-library/react-native'

import { AuthProvider, useAuth } from '@contextos/AuthContext'
import { authService } from '@servicios/authService'

/*
 * QA LV-03: cuando la sesión caduca, se cierra o entra otra cuenta, la voz se
 * calla y se olvida. Antes de este arreglo la voz seguía sonando sin controles
 * y la cuenta siguiente veía en el mini reproductor el libro de la anterior.
 */

const mockDetener = jest.fn()
let mockLibro: { ejemplarId: string } | null = null
jest.mock('@contextos/VozContext', () => ({
  motor: {
    detener: (...a: unknown[]) => {
      mockDetener(...a)
      mockLibro = null
    },
    obtener: () => ({ libro: mockLibro }),
  },
}))

let mockAlCaducar: (() => void) | null = null
jest.mock('@servicios/api', () => ({
  TOKEN_KEY: '@token',
  fijarTokenEnMemoria: jest.fn(),
  olvidarColaSinRed: jest.fn(),
  registrarCierreDeSesion: (fn: (() => void) | null) => {
    mockAlCaducar = fn
  },
}))

const mockOlvidarSincronizacion = jest.fn()
jest.mock('@logica/leyendo', () => ({ olvidarSincronizacionDeSesion: () => mockOlvidarSincronizacion() }))

jest.mock('@servicios/authService', () => ({
  authService: {
    login: jest.fn(async (u: string) => ({
      correct: true,
      message: 'OK',
      errorCode: 0,
      object: { token: `tok-${u}`, userId: u, name: u, email: `${u}@casa`, roles: [] },
    })),
    register: jest.fn(),
    getUser: jest.fn(),
    renovar: jest.fn(async () => ({ correct: false, message: 'no', errorCode: 0, object: null })),
  },
}))

let auth: ReturnType<typeof useAuth>
const Sonda = () => {
  auth = useAuth()
  return <Text>{auth.user?.name ?? 'nadie'}</Text>
}

const montar = async () => {
  const r = render(
    <AuthProvider>
      <Sonda />
    </AuthProvider>,
  )
  await waitFor(() => expect(auth.loading).toBe(false))
  return r
}

beforeEach(() => {
  mockDetener.mockClear()
  mockLibro = null
})

describe('La voz se va con la sesión (QA LV-03)', () => {
  it('al caducar la sesión la voz se para sin intentar guardar en el servidor', async () => {
    const r = await montar()
    await act(() => auth.login('anderson', 'x'))
    expect(r.getByText('anderson')).toBeTruthy()
    mockLibro = { ejemplarId: 'e1' }
    act(() => mockAlCaducar?.())
    expect(mockDetener).toHaveBeenCalledWith({ servidor: false })
    expect(r.getByText('nadie')).toBeTruthy()
  })

  it('al cerrar sesión la voz se para (guardando antes con el token aún válido)', async () => {
    await montar()
    await act(() => auth.login('anderson', 'x'))
    await act(() => auth.logout())
    expect(mockDetener).toHaveBeenCalledWith()
  })

  it('si entra otra cuenta con algo sonando, la voz de la anterior se olvida', async () => {
    await montar()
    mockLibro = { ejemplarId: 'libro-de-otra-cuenta' }
    await act(() => auth.login('samy', 'x'))
    expect(mockDetener).toHaveBeenCalledWith({ servidor: false })
    expect(mockLibro).toBeNull()
  })
})

/*
 * Auditoría 2026-12-05 (H10): con la sesión guardada se entra YA; la comprobación con el servidor va por detrás.
 * Antes el arranque esperaba a `users/get` (hasta 15 s con la red colgada).
 */
describe('Arranque con la sesión guardada (H10)', () => {
  const guardada = () =>
    (AsyncStorage.getItem as jest.Mock).mockImplementation(async (k: string) =>
      k === '@token' ? 'tok-guardado' : JSON.stringify({ userId: '7', name: 'samy', email: 's@casa' }),
    )
  afterEach(() => (AsyncStorage.getItem as jest.Mock).mockImplementation(() => Promise.resolve(null)))

  it('entra sin esperar al servidor aunque este no conteste', async () => {
    guardada()
    ;(authService.getUser as jest.Mock).mockImplementation(() => new Promise(() => {}))
    const r = await montar()
    expect(r.getByText('samy')).toBeTruthy()
    expect(auth.isAuthenticated).toBe(true)
    expect(authService.getUser).toHaveBeenCalledWith('7')
  })

  it('si el servidor dice después que el token ya no vale (401), se sale y se avisa', async () => {
    guardada()
    ;(authService.getUser as jest.Mock).mockRejectedValue({ response: { status: 401 } })
    const r = await montar()
    await waitFor(() => expect(r.getByText('nadie')).toBeTruthy())
    expect(auth.avisoDeSesion).toBeTruthy()
  })

  it('sin red (sin respuesta) se sigue con lo guardado', async () => {
    guardada()
    ;(authService.getUser as jest.Mock).mockRejectedValue(new Error('Network Error'))
    const r = await montar()
    await act(async () => {})
    expect(r.getByText('samy')).toBeTruthy()
  })

  it('al cerrar sesión, la próxima cuenta vuelve a ajustar sus copias sin conexión', async () => {
    await montar()
    await act(() => auth.login('anderson', 'x'))
    await act(() => auth.logout())
    expect(mockOlvidarSincronizacion).toHaveBeenCalled()
  })
})
