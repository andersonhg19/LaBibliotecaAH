import { act, renderHook, waitFor } from '@testing-library/react-native'

import {
  ESPERAS_REINTENTO_MS,
  MENSAJE_ERROR_POR_DEFECTO,
  MENSAJE_SIN_RED,
  errorDeCarga,
  esFalloDeRed,
  exigir,
  mensajeDeError,
  useCarga,
} from '@hooks/useCarga'

describe('exigir', () => {
  it('devuelve el object cuando la respuesta es correcta', () => {
    expect(exigir({ correct: true, object: { list: [1] } })).toEqual({ list: [1] })
  })

  it('lanza con el message del backend cuando correct es false', () => {
    expect(() => exigir({ correct: false, message: 'No tienes permiso sobre este movimiento' })).toThrow(
      'No tienes permiso sobre este movimiento',
    )
  })

  it('lanza con el mensaje generico cuando el backend no explica nada', () => {
    expect(() => exigir({ correct: false })).toThrow(MENSAJE_ERROR_POR_DEFECTO)
    expect(() => exigir(null)).toThrow(MENSAJE_ERROR_POR_DEFECTO)
  })
})

describe('mensajeDeError', () => {
  it('prefiere el mensaje del backend en errores de axios', () => {
    expect(mensajeDeError({ response: { data: { message: 'Token expirado' } } })).toBe('Token expirado')
  })

  it('usa el generico cuando solo hay un fallo de red', () => {
    expect(mensajeDeError(new Error('Network Error'))).toBe(MENSAJE_ERROR_POR_DEFECTO)
  })

  it('respeta el mensaje de un errorDeCarga', () => {
    expect(mensajeDeError(errorDeCarga('Periodo invalido'))).toBe('Periodo invalido')
  })
})

describe('useCarga', () => {
  it('distingue cargando, listo y error', async () => {
    let fallar = false
    const tarea = jest.fn(async () => {
      if (fallar) throw errorDeCarga('El nucleo familiar no existe')
    })

    const { result } = renderHook(() => useCarga(tarea))
    expect(result.current.cargando).toBe(true)

    await act(async () => {
      await result.current.cargar()
    })
    expect(result.current.cargando).toBe(false)
    expect(result.current.error).toBeNull()

    fallar = true
    await act(async () => {
      await result.current.cargar()
    })
    await waitFor(() => expect(result.current.error).toBe('El nucleo familiar no existe'))
    expect(result.current.cargando).toBe(false)
  })

  it('limpia el error al reintentar con exito', async () => {
    let fallar = true
    const tarea = jest.fn(async () => {
      if (fallar) throw errorDeCarga('Backend caido')
    })

    const { result } = renderHook(() => useCarga(tarea))
    await act(async () => {
      await result.current.cargar()
    })
    expect(result.current.error).toBe('Backend caido')

    fallar = false
    await act(async () => {
      await result.current.cargar()
    })
    expect(result.current.error).toBeNull()
  })

  it('refrescar no enciende el spinner de pantalla completa', async () => {
    const tarea = jest.fn(async () => {})
    const { result } = renderHook(() => useCarga(tarea))
    await act(async () => {
      await result.current.cargar()
    })

    await act(async () => {
      await result.current.refrescar()
    })
    expect(result.current.cargando).toBe(false)
    expect(result.current.refrescando).toBe(false)
    expect(tarea).toHaveBeenCalledTimes(2)
  })
})

describe('0.7.2 · sin red no es «perder la sesión»: se dice y se reintenta solo', () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  const sinRed = () => Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' })

  it('reconoce los fallos de red (sin respuesta, tiempo agotado, la pasarela sin el servicio) y nada más', () => {
    expect(esFalloDeRed(sinRed())).toBe(true)
    expect(esFalloDeRed({ isAxiosError: true, code: 'ECONNABORTED', message: 'timeout of 15000ms exceeded' })).toBe(
      true,
    )
    expect(esFalloDeRed({ response: { status: 503 } })).toBe(true)
    expect(esFalloDeRed({ response: { status: 500, data: {} } })).toBe(false)
    expect(esFalloDeRed({ response: { status: 401 } })).toBe(false)
    expect(esFalloDeRed(errorDeCarga('No existe'))).toBe(false)
    expect(esFalloDeRed(null)).toBe(false)
  })

  it('un fallo de red pone «Sin conexión… Reintentando» y vuelve a probar solo, con espera creciente, hasta que va', async () => {
    let fallos = 2
    const tarea = jest.fn(async () => {
      if (fallos-- > 0) throw sinRed()
    })
    const { result } = renderHook(() => useCarga(tarea))
    await act(async () => {
      await result.current.cargar()
    })
    expect(result.current.error).toBe(MENSAJE_SIN_RED)
    expect(result.current.sinRed).toBe(true)
    expect(tarea).toHaveBeenCalledTimes(1)
    await act(async () => {
      jest.advanceTimersByTime(ESPERAS_REINTENTO_MS[0])
    })
    expect(tarea).toHaveBeenCalledTimes(2)
    // El reintento solo no enseña el spinner de pantalla completa.
    expect(result.current.cargando).toBe(false)
    await act(async () => {
      jest.advanceTimersByTime(ESPERAS_REINTENTO_MS[0])
    })
    expect(tarea).toHaveBeenCalledTimes(2) // la segunda espera es más larga
    await act(async () => {
      jest.advanceTimersByTime(ESPERAS_REINTENTO_MS[1])
    })
    expect(tarea).toHaveBeenCalledTimes(3)
    expect(result.current.error).toBeNull()
    expect(result.current.sinRed).toBe(false)
  })

  it('un error que no es de red no se reintenta solo', async () => {
    const tarea = jest.fn(async () => {
      throw errorDeCarga('Sin permiso')
    })
    const { result } = renderHook(() => useCarga(tarea))
    await act(async () => {
      await result.current.cargar()
    })
    await act(async () => {
      jest.advanceTimersByTime(120_000)
    })
    expect(tarea).toHaveBeenCalledTimes(1)
    expect(result.current.sinRed).toBe(false)
  })

  it('al volver la red se prueba ya, sin esperar el turno', async () => {
    const w = window as unknown as Record<string, unknown>
    const antes = { add: w.addEventListener, remove: w.removeEventListener }
    const oyentes: Record<string, () => void> = {}
    w.addEventListener = (t: string, f: () => void) => (oyentes[t] = f)
    w.removeEventListener = () => {}
    let hayRed = false
    const tarea = jest.fn(async () => {
      if (!hayRed) throw sinRed()
    })
    const { result } = renderHook(() => useCarga(tarea))
    await act(async () => {
      await result.current.cargar()
    })
    hayRed = true
    await act(async () => {
      oyentes.online?.()
    })
    expect(tarea).toHaveBeenCalledTimes(2)
    expect(result.current.error).toBeNull()
    w.addEventListener = antes.add
    w.removeEventListener = antes.remove
  })

  it('al desmontar la pantalla deja de reintentar', async () => {
    const tarea = jest.fn(async () => {
      throw sinRed()
    })
    const { result, unmount } = renderHook(() => useCarga(tarea))
    await act(async () => {
      await result.current.cargar()
    })
    unmount()
    jest.advanceTimersByTime(10 * 60_000)
    expect(tarea).toHaveBeenCalledTimes(1)
  })
})
