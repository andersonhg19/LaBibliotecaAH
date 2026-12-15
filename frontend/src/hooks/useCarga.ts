import { useCallback, useEffect, useRef, useState } from 'react'

/*
 * Tres estados, no dos.
 *
 * La auditoria encontro 8 catch vacios y 12 comprobaciones de res.correct sin
 * rama else. Con eso, token caducado, backend caido, permiso denegado y "aun no
 * tienes datos" terminaban pintando EXACTAMENTE el mismo pixel: la pantalla
 * vacia. El usuario no podia distinguir un fallo de una lista sin registros, y
 * por eso la app "se sentia inestable".
 *
 * Este hook obliga a separar cargando / listo / error, y a que el error traiga
 * el mensaje que el backend ya se molesto en calcular.
 */

/** 0.7.2 («una sola voz»): bajo el título «No se pudo cargar», no repetir «error al cargar». */
export const MENSAJE_ERROR_POR_DEFECTO = 'La biblioteca no respondió como se esperaba. Inténtalo de nuevo.'

/**
 * 0.7.2: «se pierde la sesión y sale un botón de recargar». No se perdía: al despertar el iPhone (o con Tailscale
 * reconectando, o durante un despliegue) la primera petición no llegaba y la pantalla quedaba en «No se pudo
 * cargar · Error al cargar datos» con un escudo, como si fuera un problema de la cuenta. Un fallo de RED ahora se
 * dice como tal y se reintenta solo, con espera creciente, al volver la red y al volver a la app.
 */
export const MENSAJE_SIN_RED = 'Sin conexión con la biblioteca. Reintentando…'
/** Esperas entre reintentos solos (ms); la última se repite. */
export const ESPERAS_REINTENTO_MS = [2_000, 4_000, 8_000, 15_000, 30_000]
/** Reintentos solos como mucho (unos 20 min a 30 s); luego queda el botón. */
export const MAX_REINTENTOS_SOLOS = 40

/** ¿La petición no llegó a la biblioteca (sin red, tiempo agotado, la pasarela sin el servicio)? */
export function esFalloDeRed(error: unknown): boolean {
  const e = error as
    { isAxiosError?: boolean; response?: { status?: number }; code?: unknown; message?: unknown } | null | undefined
  if (!e || typeof e !== 'object') return false
  const status = e.response?.status
  if (status === 502 || status === 503 || status === 504) return true
  if (e.response) return false
  if (typeof e.code === 'string' && /^(ERR_NETWORK|ECONNABORTED|ETIMEDOUT|ECONNREFUSED)$/.test(e.code)) return true
  return typeof e.message === 'string' && /^(Network Error|timeout of \d+ms exceeded)$/i.test(e.message)
}

const MARCA_ERROR_DE_CARGA = '__esErrorDeCarga'

/** Convierte un mensaje del backend en una excepcion reconocible por useCarga. */
export const errorDeCarga = (mensaje?: string): Error =>
  Object.assign(new Error(mensaje?.trim() || MENSAJE_ERROR_POR_DEFECTO), {
    [MARCA_ERROR_DE_CARGA]: true,
  })

interface RespuestaBackend<T> {
  correct: boolean
  message?: string
  object?: T
}

/**
 * Devuelve el object de una respuesta correcta y lanza con el message del
 * backend cuando correct es false. Sustituye al `if (res.correct)` suelto, que
 * al no tener else dejaba la pantalla en su estado inicial y silenciaba la
 * unica explicacion disponible.
 */
export function exigir<T>(res: RespuestaBackend<T> | null | undefined): T | undefined {
  if (!res || !res.correct) {
    throw errorDeCarga(res?.message)
  }
  return res.object
}

/** Saca el texto mas util disponible: el nuestro, el del backend, o el generico. */
export function mensajeDeError(error: unknown): string {
  const err = error as
    ({ message?: unknown; response?: { data?: { message?: unknown } } } & Record<string, unknown>) | null | undefined
  if (err && err[MARCA_ERROR_DE_CARGA] && typeof err.message === 'string') {
    return err.message
  }
  const delBackend = err?.response?.data?.message
  if (typeof delBackend === 'string' && delBackend.trim()) {
    return delBackend
  }
  return MENSAJE_ERROR_POR_DEFECTO
}

export interface Carga {
  cargando: boolean
  refrescando: boolean
  error: string | null
  /** 0.7.2: el error es de red y se está reintentando solo. */
  sinRed: boolean
  /** Carga con spinner: primera entrada, cambio de filtro o reintento. */
  cargar: () => Promise<void>
  /** Carga sin spinner de pantalla completa: pull to refresh. */
  refrescar: () => Promise<void>
}

/** Escucha la vuelta de la red y de la página (al despertar el teléfono); devuelve cómo dejar de escuchar. */
function alVolver(fn: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return () => {}
  const alVerse = () => {
    if (typeof document === 'undefined' || document.visibilityState !== 'hidden') fn()
  }
  window.addEventListener('online', fn)
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', alVerse)
  return () => {
    window.removeEventListener('online', fn)
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', alVerse)
  }
}

export function useCarga(tarea: () => Promise<void>): Carga {
  const [cargando, setCargando] = useState(true)
  const [refrescando, setRefrescando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sinRed, setSinRed] = useState(false)
  const reintento = useRef<{ t: ReturnType<typeof setTimeout> | null; n: number }>({ t: null, n: 0 })
  const vivo = useRef(true)

  const cancelarReintento = useCallback(() => {
    if (reintento.current.t) clearTimeout(reintento.current.t)
    reintento.current.t = null
  }, [])

  const correr = useCallback(
    async (modo: 'carga' | 'refresco' | 'solo') => {
      cancelarReintento()
      if (modo === 'refresco') setRefrescando(true)
      else if (modo === 'carga') setCargando(true)
      // Un reintento solo no borra lo que se ve: si vuelve a fallar, sigue igual.
      if (modo !== 'solo') {
        setError(null)
        setSinRed(false)
      }
      try {
        await tarea()
        if (!vivo.current) return
        reintento.current.n = 0
        setError(null)
        setSinRed(false)
      } catch (err) {
        if (!vivo.current) return
        if (esFalloDeRed(err)) {
          setError(MENSAJE_SIN_RED)
          setSinRed(true)
          const n = reintento.current.n
          if (n < MAX_REINTENTOS_SOLOS) {
            reintento.current.n = n + 1
            const espera = ESPERAS_REINTENTO_MS[Math.min(n, ESPERAS_REINTENTO_MS.length - 1)]
            reintento.current.t = setTimeout(() => {
              reintento.current.t = null
              void correrRef.current('solo')
            }, espera)
          }
        } else {
          setError(mensajeDeError(err))
          setSinRed(false)
        }
      } finally {
        if (vivo.current) {
          setCargando(false)
          setRefrescando(false)
        }
      }
    },
    [tarea, cancelarReintento],
  )
  const correrRef = useRef(correr)
  correrRef.current = correr

  /* Sin red y vuelve la red o la app (despertar el teléfono): se prueba ya, sin esperar al siguiente turno. */
  useEffect(() => {
    if (!sinRed) return
    return alVolver(() => {
      reintento.current.n = 0
      void correrRef.current('solo')
    })
  }, [sinRed])

  useEffect(() => {
    vivo.current = true
    return () => {
      vivo.current = false
      cancelarReintento()
    }
  }, [cancelarReintento])

  const cargar = useCallback(() => {
    reintento.current.n = 0
    return correr('carga')
  }, [correr])
  const refrescar = useCallback(() => correr('refresco'), [correr])

  return { cargando, refrescando, error, sinRed, cargar, refrescar }
}
