import React from 'react'

import { Text } from 'react-native'

import AsyncStorage from '@react-native-async-storage/async-storage'
import { act, render, waitFor } from '@testing-library/react-native'

import { AuthProvider, RENOVAR_AL_VOLVER_MS, useAuth } from '@contextos/AuthContext'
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
let mockAlRenovar: ((nuevo: string, usado: string | null) => boolean | void) | null = null
jest.mock('@servicios/api', () => ({
  TOKEN_KEY: '@token',
  fijarTokenEnMemoria: jest.fn(),
  olvidarColaSinRed: jest.fn(),
  registrarTokenRenovado: (fn: typeof mockAlRenovar) => {
    mockAlRenovar = fn
  },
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
    cerrarSesion: jest.fn(async () => ({ correct: true, object: true })),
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

  it('revisión 0.7.2: al cerrar sesión se anula en el servidor el token de este dispositivo', async () => {
    await montar()
    await act(() => auth.login('anderson', 'x'))
    ;(authService.cerrarSesion as jest.Mock).mockClear()
    await act(() => auth.logout())
    expect(authService.cerrarSesion).toHaveBeenCalledTimes(1)
    expect(auth.token).toBeNull()
  })

  it('revisión 0.7.2: sin red para avisar al servidor, el logout local sigue igual', async () => {
    await montar()
    await act(() => auth.login('anderson', 'x'))
    ;(authService.cerrarSesion as jest.Mock).mockRejectedValueOnce(new Error('Network Error'))
    await act(() => auth.logout())
    expect(auth.token).toBeNull()
  })

  it('revisión 0.7.2: un token renovado de una sesión que ya no está (logout u otra cuenta) no se aplica', async () => {
    await montar()
    await act(() => auth.login('anderson', 'x'))
    let r: boolean | void = undefined
    act(() => {
      r = mockAlRenovar?.('token-nuevo', 'tok-otra-cuenta')
    })
    expect(r).toBe(false)
    expect(auth.token).toBe('tok-anderson')
    act(() => {
      r = mockAlRenovar?.('token-nuevo', 'tok-anderson')
    })
    expect(r).toBe(true)
    expect(auth.token).toBe('token-nuevo')
    await act(() => auth.logout())
    act(() => {
      r = mockAlRenovar?.('otro', 'token-nuevo')
    })
    expect(r).toBe(false)
    expect(auth.token).toBeNull()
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

  it('0.7.2: un 401 que auth no pudo confirmar (sin red al despertar) no echa a nadie', async () => {
    guardada()
    ;(authService.getUser as jest.Mock).mockRejectedValue({ response: { status: 401 }, sesionSinConfirmar: true })
    const r = await montar()
    await act(async () => {})
    expect(r.getByText('samy')).toBeTruthy()
    expect(auth.avisoDeSesion).toBeFalsy()
  })

  it('0.7.2: al volver a la app tras un rato se renueva el token (los temporizadores del iPhone se congelan)', async () => {
    guardada()
    ;(authService.getUser as jest.Mock).mockResolvedValue({ correct: true })
    const oyentes: Record<string, () => void> = {}
    const g = globalThis as unknown as { document?: unknown }
    g.document = {
      visibilityState: 'visible',
      addEventListener: (t: string, f: () => void) => (oyentes[t] = f),
      removeEventListener: () => {},
    }
    const volver = () => oyentes.visibilitychange?.()
    const ahora = jest.spyOn(Date, 'now')
    ahora.mockReturnValue(1_000_000)
    await montar()
    await act(async () => {})
    const antes = (authService.renovar as jest.Mock).mock.calls.length
    ahora.mockReturnValue(1_000_000 + RENOVAR_AL_VOLVER_MS + 1)
    await act(async () => volver())
    expect((authService.renovar as jest.Mock).mock.calls.length).toBe(antes + 1)
    // Enseguida otra vez: no.
    await act(async () => volver())
    expect((authService.renovar as jest.Mock).mock.calls.length).toBe(antes + 1)
    ahora.mockRestore()
    delete g.document
  })

  it('al cerrar sesión, la próxima cuenta vuelve a ajustar sus copias sin conexión', async () => {
    await montar()
    await act(() => auth.login('anderson', 'x'))
    await act(() => auth.logout())
    expect(mockOlvidarSincronizacion).toHaveBeenCalled()
  })
})
