import { AxiosError, type InternalAxiosRequestConfig } from 'axios'

import api, {
  fijarTokenEnMemoria,
  olvidarConfirmacionDeSesion,
  registrarCierreDeSesion,
  registrarTokenRenovado,
  tokenActual,
} from '@servicios/api'

/*
 * V-NUEVO-2 (validación web 0.4.0): un 401 esporádico con un token válido
 * cerraba la sesión. Antes de cerrar se confirma con auth-service UNA vez.
 */

type Respuesta = number | 'sin-red'
let guion: Record<string, Respuesta[]> = {}
let llamadas: string[] = []

let cabeceras: string[] = []
const responder = async (config: InternalAxiosRequestConfig) => {
  const ruta = String(config.url)
  const clave = Object.keys(guion).find((k) => ruta.endsWith(k)) ?? ruta
  llamadas.push(clave)
  cabeceras.push(String(config.headers?.Authorization ?? ''))
  const r = guion[clave]?.length ? (guion[clave].shift() as Respuesta) : 200
  if (r === 'sin-red') throw new AxiosError('Network Error', 'ERR_NETWORK', config)
  const data =
    clave === '/auth/renovar' && r === 200
      ? { correct: true, object: { token: 'token-nuevo' } }
      : { correct: r === 200 }
  const response = { status: r, statusText: '', data, headers: {}, config }
  if (r >= 400) throw new AxiosError(`HTTP ${r}`, 'ERR_BAD_REQUEST', config, null, response)
  return response
}

const cierre = jest.fn()
const adaptadorAntes = api.defaults.adapter

beforeEach(() => {
  guion = {}
  llamadas = []
  cabeceras = []
  cierre.mockClear()
  olvidarConfirmacionDeSesion()
  api.defaults.adapter = responder as never
  registrarCierreDeSesion(cierre)
  fijarTokenEnMemoria('token-valido')
  jest.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  api.defaults.adapter = adaptadorAntes
  registrarCierreDeSesion(null)
  fijarTokenEnMemoria(null)
  jest.restoreAllMocks()
})

const pedir = () => api.post('/BIBLIOTECA-SERVICE/biblioteca/v1/libros/get/x')

describe('V-NUEVO-2 · un 401 suelto no cierra la sesión', () => {
  it('auth dice que la sesión vale: se repite la petición una vez, sale bien y NO se cierra', async () => {
    guion = { '/libros/get/x': [401, 200], '/auth/sesion': [200] }
    const r = await pedir()
    expect(r.status).toBe(200)
    expect(llamadas).toEqual(['/libros/get/x', '/auth/sesion', '/libros/get/x'])
    expect(cierre).not.toHaveBeenCalled()
  })

  it('auth dice 401 (caducada o revocada): se cierra la sesión', async () => {
    guion = { '/libros/get/x': [401], '/auth/sesion': [401], '/auth/renovar': [401] }
    await expect(pedir()).rejects.toMatchObject({ response: { status: 401 } })
    expect(cierre).toHaveBeenCalledWith('EXPIRADA')
    // 0.7.2: antes de cerrar se intenta renovar una vez (y aquí tampoco vale).
    expect(llamadas).toEqual(['/libros/get/x', '/auth/sesion', '/auth/renovar'])
  })

  it('vale pero la repetición vuelve a dar 401: error a la pantalla, sin cerrar y sin bucle', async () => {
    guion = { '/libros/get/x': [401, 401], '/auth/sesion': [200] }
    await expect(pedir()).rejects.toMatchObject({ sesionVigente: true })
    expect(cierre).not.toHaveBeenCalled()
    expect(llamadas).toEqual(['/libros/get/x', '/auth/sesion', '/libros/get/x'])
  })

  it('sin red para confirmar (auth caído): no se cierra', async () => {
    guion = { '/libros/get/x': [401], '/auth/sesion': ['sin-red'] }
    await expect(pedir()).rejects.toMatchObject({ response: { status: 401 } })
    expect(cierre).not.toHaveBeenCalled()
  })

  it('cinco 401 a la vez comparten UNA sola pregunta a auth', async () => {
    guion = { '/libros/get/x': [401, 401, 401, 401, 401], '/auth/sesion': [200] }
    await Promise.all(Array.from({ length: 5 }, pedir))
    expect(llamadas.filter((l) => l === '/auth/sesion')).toHaveLength(1)
    expect(cierre).not.toHaveBeenCalled()
  })

  it('sin token en la petición no hay nada que confirmar: se cierra como siempre', async () => {
    fijarTokenEnMemoria(null)
    guion = { '/libros/get/x': [401] }
    await expect(pedir()).rejects.toBeTruthy()
    expect(cierre).toHaveBeenCalledWith('EXPIRADA')
    expect(llamadas).toEqual(['/libros/get/x'])
  })

  it('el 401 del login sigue siendo «datos malos», sin preguntar ni cerrar', async () => {
    guion = { '/auth/login': [401] }
    await expect(api.post('/AUTH-SERVICE/biblioteca/v1/auth/login', {})).rejects.toBeTruthy()
    expect(cierre).not.toHaveBeenCalled()
    expect(llamadas).toEqual(['/auth/login'])
  })
})

describe('0.7.2 (QA W-03) · un token caducado se renueva antes de echar a nadie', () => {
  afterEach(() => registrarTokenRenovado(null))

  it('sesion dice 401 pero renovar da un token nuevo: se guarda, la petición se repite con él y NO se cierra', async () => {
    const guardado = jest.fn()
    registrarTokenRenovado(guardado)
    fijarTokenEnMemoria('token-caducado')
    guion = { '/libros/get/x': [401, 200], '/auth/sesion': [401], '/auth/renovar': [200] }
    const r = await pedir()
    expect(r.status).toBe(200)
    expect(llamadas).toEqual(['/libros/get/x', '/auth/sesion', '/auth/renovar', '/libros/get/x'])
    expect(cabeceras[3]).toBe('Bearer token-nuevo')
    expect(tokenActual()).toBe('token-nuevo')
    expect(guardado).toHaveBeenCalledWith('token-nuevo', 'token-caducado')
    expect(cierre).not.toHaveBeenCalled()
  })

  it('revisión 0.7.2: si al volver la renovación ya hay otro token (logout u otra cuenta), no se aplica ni se cierra', async () => {
    const guardado = jest.fn(() => true)
    registrarTokenRenovado(guardado)
    fijarTokenEnMemoria('token-caducado')
    const antes = api.defaults.adapter
    api.defaults.adapter = (async (c: InternalAxiosRequestConfig) => {
      if (String(c.url).endsWith('/auth/renovar')) fijarTokenEnMemoria('token-de-otra-cuenta')
      return responder(c)
    }) as never
    guion = { '/libros/get/x': [401], '/auth/sesion': [401], '/auth/renovar': [200] }
    await expect(pedir()).rejects.toMatchObject({ sesionSinConfirmar: true })
    api.defaults.adapter = antes
    expect(tokenActual()).toBe('token-de-otra-cuenta')
    expect(guardado).not.toHaveBeenCalled()
    expect(cierre).not.toHaveBeenCalled()
  })

  it('revisión 0.7.2: si AuthContext dice que ya no es su sesión, el token renovado no se aplica', async () => {
    const guardado = jest.fn(() => false)
    registrarTokenRenovado(guardado)
    fijarTokenEnMemoria('token-caducado')
    guion = { '/libros/get/x': [401], '/auth/sesion': [401], '/auth/renovar': [200] }
    await expect(pedir()).rejects.toMatchObject({ sesionSinConfirmar: true })
    expect(guardado).toHaveBeenCalledWith('token-nuevo', 'token-caducado')
    expect(tokenActual()).toBe('token-caducado')
    expect(cierre).not.toHaveBeenCalled()
  })

  it('renovar sin red: no se cierra (ya se verá)', async () => {
    guion = { '/libros/get/x': [401], '/auth/sesion': [401], '/auth/renovar': ['sin-red'] }
    await expect(pedir()).rejects.toMatchObject({ sesionSinConfirmar: true })
    expect(cierre).not.toHaveBeenCalled()
  })

  it('renovar responde sin token (cuenta desactivada): se cierra', async () => {
    guion = { '/libros/get/x': [401], '/auth/sesion': [401], '/auth/renovar': [200] }
    // Un 200 «correct» sin token no sirve.
    const antes = api.defaults.adapter
    api.defaults.adapter = (async (c: InternalAxiosRequestConfig) => {
      if (String(c.url).endsWith('/auth/renovar')) {
        llamadas.push('/auth/renovar')
        return { status: 200, statusText: '', data: { correct: false, errorCode: 401 }, headers: {}, config: c }
      }
      return responder(c)
    }) as never
    await expect(pedir()).rejects.toBeTruthy()
    api.defaults.adapter = antes
    expect(cierre).toHaveBeenCalledWith('EXPIRADA')
  })
})
