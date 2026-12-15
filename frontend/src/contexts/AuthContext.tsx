import React, { ReactNode, createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'

import AsyncStorage from '@react-native-async-storage/async-storage'

import { motor } from '@contextos/VozContext'
import { PREFIJO_COPIA_ESTANTERIA } from '@logica/copiaEstanteria'
import { olvidarSincronizacionDeSesion } from '@logica/leyendo'
import { PREFIJO_CITA_DEL_DIA } from '@logica/notas'
import {
  TOKEN_KEY,
  fijarTokenEnMemoria,
  olvidarColaSinRed,
  registrarCierreDeSesion,
  registrarTokenRenovado,
} from '@servicios/api'
import { authService } from '@servicios/authService'
import { olvidarTerminadosDeLaCuenta } from '@utils/terminarLibro'

const USER_KEY = '@biblioteca_ah_usuario'

export interface UserInfo {
  userId: string
  name: string
  email: string
  /** El nombre de usuario con el que también se entra (puede faltar en sesiones guardadas antes de V3). */
  alias?: string
  /**
   * Los roles firmados en el token. Sirven PARA PINTAR, nunca para decidir:
   * quien decide es el servidor, que los lee del token. Ausente = ninguno.
   */
  roles?: string[]
}

interface AuthContextType {
  user: UserInfo | null
  token: string | null
  loading: boolean
  isAuthenticated: boolean
  esAdmin: boolean
  /** `usuario` es el correo o el alias. */
  login: (usuario: string, password: string) => Promise<void>
  register: (name: string, email: string, alias: string, password: string) => Promise<void>
  logout: () => Promise<void>
  updateUser: (updates: Partial<UserInfo>) => Promise<void>
  avisoDeSesion?: string | null
  limpiarAvisoDeSesion?: () => void
  /** Guardar un token nuevo devuelto por el servidor (cambio de clave). */
  actualizarToken?: (token: string) => Promise<void>
}

/** Cada cuánto se renueva el token de 24 h. */
export const RENOVAR_CADA_MS = 4 * 60 * 60 * 1000
/** 0.7.2: al volver a la app se renueva si la última vez fue hace más de esto. */
export const RENOVAR_AL_VOLVER_MS = 30 * 60 * 1000

export const AVISO_SESION_EXPIRADA = 'Tu sesión expiró. Vuelve a entrar para seguir leyendo.'

const AuthContext = createContext<AuthContextType>({
  user: null,
  token: null,
  loading: true,
  isAuthenticated: false,
  esAdmin: false,
  login: async () => {},
  register: async () => {},
  logout: async () => {},
  updateUser: async () => {},
  avisoDeSesion: null,
  limpiarAvisoDeSesion: () => {},
})

export const useAuth = () => useContext(AuthContext)

/** Lo que se copia en el dispositivo por cuenta y se borra al cerrar sesión. */
const PREFIJOS_POR_CUENTA = [PREFIJO_CITA_DEL_DIA, PREFIJO_COPIA_ESTANTERIA]

/**
 * Revisión 0.7.1: borra del dispositivo la cita del día de todas las cuentas; 0.7.2: también la última estantería
 * (W-01). Nunca lanza.
 */
export async function olvidarCopiasDeLaCuenta(): Promise<void> {
  try {
    const claves = await AsyncStorage.getAllKeys()
    const suyas = claves.filter((k) => PREFIJOS_POR_CUENTA.some((p) => k.startsWith(p)))
    if (suyas.length) await AsyncStorage.removeMany(suyas)
  } catch {
    /* sin almacenamiento: nada que borrar */
  }
}
export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserInfo | null>(null)
  const [token, setToken] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [avisoDeSesion, setAvisoDeSesion] = useState<string | null>(null)
  const tokenRef = useRef<string | null>(null)

  const fijarToken = useCallback((t: string | null) => {
    tokenRef.current = t
    fijarTokenEnMemoria(t)
    setToken(t)
  }, [])

  /* Restaurar la sesión guardada: abrir la biblioteca no debe pedir contraseña cada vez.
     Con sesión guardada se entra YA y se comprueba en segundo plano (auditoría H10): antes el arranque esperaba
     a `users/get` (hasta 15 s con la red colgada, 6 s si el service worker tenía copia). */
  useEffect(() => {
    const comprobar = async (guardado: string, userId: string) => {
      try {
        await authService.getUser(userId)
      } catch (e) {
        /* Un 401 aquí es que el token ya no vale: se dice, no se sigue con todo vacío. Salvo que auth-service
           acabe de confirmar que la sesión sigue viva (V-NUEVO-2): entonces fue un tropiezo, se sigue. */
        const err = e as {
          response?: { status?: number }
          sesionVigente?: boolean
          sesionSinConfirmar?: boolean
        } | null
        if (
          err?.response?.status === 401 &&
          !err.sesionVigente &&
          !err.sesionSinConfirmar &&
          tokenRef.current === guardado
        ) {
          await Promise.all([AsyncStorage.removeItem(TOKEN_KEY), AsyncStorage.removeItem(USER_KEY)])
          setAvisoDeSesion(AVISO_SESION_EXPIRADA)
          fijarToken(null)
          setUser(null)
        }
        // Sin red o backend caído: se sigue con lo guardado.
      }
    }
    const cargar = async () => {
      try {
        const [guardado, usuario] = await Promise.all([AsyncStorage.getItem(TOKEN_KEY), AsyncStorage.getItem(USER_KEY)])
        if (guardado && usuario) {
          const parsed = JSON.parse(usuario)
          fijarToken(guardado)
          setUser({ roles: [], ...parsed })
          void comprobar(guardado, parsed.userId)
        }
      } catch {
        // Almacenamiento ilegible: se pide entrar de nuevo.
      } finally {
        setLoading(false)
      }
    }
    cargar()
  }, [fijarToken])

  useEffect(() => {
    registrarCierreDeSesion(() => {
      if (!tokenRef.current) return
      // La voz se calla con la sesión (QA LV-03); el servidor ya no aceptaría el guardado.
      motor.detener({ servidor: false })
      AsyncStorage.removeItem(TOKEN_KEY).catch(() => {})
      AsyncStorage.removeItem(USER_KEY).catch(() => {})
      setAvisoDeSesion(AVISO_SESION_EXPIRADA)
      fijarToken(null)
      setUser(null)
    })
    /* 0.7.2 (QA W-03): el token que api.ts renovó al salvar un 401 se guarda como cualquier otro. */
    /* Revisión 0.7.2: solo si la sesión sigue siendo la del token con que se pidió (no tras un logout u otra cuenta). */
    registrarTokenRenovado((nuevo, usado) => {
      if (!tokenRef.current || tokenRef.current !== usado) return false
      AsyncStorage.setItem(TOKEN_KEY, nuevo).catch(() => {})
      fijarToken(nuevo)
      return true
    })
    return () => {
      registrarCierreDeSesion(null)
      registrarTokenRenovado(null)
    }
  }, [fijarToken])

  const limpiarAvisoDeSesion = useCallback(() => setAvisoDeSesion(null), [])

  const entrarCon = useCallback(
    async (authData: {
      token: string
      userId: string
      name: string
      email: string
      alias?: string
      roles?: string[]
    }) => {
      const info: UserInfo = {
        userId: String(authData.userId),
        name: authData.name,
        email: authData.email,
        alias: authData.alias,
        roles: authData.roles ?? [],
      }
      await Promise.all([
        AsyncStorage.setItem(TOKEN_KEY, authData.token),
        AsyncStorage.setItem(USER_KEY, JSON.stringify(info)),
      ])
      // Otra cuenta en este navegador nunca hereda la voz de la anterior (QA LV-03).
      if (motor.obtener().libro) motor.detener({ servidor: false })
      setAvisoDeSesion(null)
      fijarToken(authData.token)
      setUser(info)
    },
    [fijarToken],
  )

  const login = useCallback(
    async (usuario: string, password: string) => {
      const result = await authService.login(usuario, password)
      if (!result.correct) throw new Error(result.message)
      await entrarCon(result.object)
    },
    [entrarCon],
  )

  const register = useCallback(
    async (name: string, email: string, alias: string, password: string) => {
      const result = await authService.register({ name, email, alias, password })
      if (!result.correct) {
        /* El código viaja con el error: 403 = registro público cerrado (contrato v1.2). */
        throw Object.assign(new Error(result.message), { codigo: result.errorCode })
      }
      await entrarCon(result.object)
    },
    [entrarCon],
  )

  /*
   * RENOVAR LA SESIÓN (contrato v1.2): el token dura 24 h. Al abrir la app con
   * sesión y cada pocas horas se pide uno nuevo y se guarda. Si el servidor
   * dice 401 («Tu sesión ya no es válida…»), el interceptor de api.ts cierra la
   * sesión (y la voz se calla, ver registrarCierreDeSesion). Sin red: se sigue
   * con el que hay y se reintenta en la próxima vuelta.
   */
  const conSesion = !!token
  useEffect(() => {
    if (!conSesion || loading) return
    let vivo = true
    const renovar = async () => {
      try {
        const r = await authService.renovar()
        if (!vivo || !r.correct || !r.object?.token || !tokenRef.current) return
        await AsyncStorage.setItem(TOKEN_KEY, r.object.token)
        fijarToken(r.object.token)
      } catch (e) {
        console.warn('[sesión] no se pudo renovar el token; se reintenta más tarde', e)
      }
    }
    renovar()
    const t = setInterval(renovar, RENOVAR_CADA_MS)
    // C12: tras un rato sin red (modo avión), al volver se renueva ya: el token pudo quedarse viejo mientras tanto.
    const w = typeof window !== 'undefined' && typeof window.addEventListener === 'function' ? window : null
    w?.addEventListener('online', renovar)
    /* 0.7.2 (QA W-03): en el iPhone los temporizadores se congelan con la app en segundo plano: al volver a ella
       se renueva también (como mucho cada RENOVAR_AL_VOLVER_MS), antes de que el token de 24 h se quede viejo. */
    let ultima = Date.now()
    const alVolver = () => {
      if (typeof document === 'undefined' || document.visibilityState !== 'visible') return
      if (Date.now() - ultima < RENOVAR_AL_VOLVER_MS) return
      ultima = Date.now()
      void renovar()
    }
    const d = typeof document !== 'undefined' && typeof document.addEventListener === 'function' ? document : null
    d?.addEventListener('visibilitychange', alVolver)
    return () => {
      vivo = false
      clearInterval(t)
      w?.removeEventListener('online', renovar)
      d?.removeEventListener('visibilitychange', alVolver)
    }
  }, [conSesion, loading, fijarToken])

  /** Un token nuevo que trae otra respuesta (p. ej. /users/save tras cambiar la clave): el viejo ya no vale. */
  const actualizarToken = useCallback(
    async (nuevo: string) => {
      await AsyncStorage.setItem(TOKEN_KEY, nuevo)
      fijarToken(nuevo)
    },
    [fijarToken],
  )

  const logout = useCallback(async () => {
    // Con el token aún válido: lo último que sonó se guarda en el servidor y la voz se calla.
    motor.detener()
    // C12: lo que esperaba a la red (progreso, latidos) era de esta cuenta: no debe salir con el token de otra.
    olvidarColaSinRed()
    olvidarSincronizacionDeSesion()
    // 0.5.4: los libros terminados por marcar también son de esta cuenta.
    olvidarTerminadosDeLaCuenta()
    // Revisión 0.7.1: la cita del día guardada lleva el texto de las notas de esta cuenta.
    await olvidarCopiasDeLaCuenta()
    // Revisión 0.7.2: el servidor anula el token de este dispositivo (si no, seguiría valiendo hasta caducar).
    if (tokenRef.current) await authService.cerrarSesion().catch(() => {})
    await Promise.all([AsyncStorage.removeItem(TOKEN_KEY), AsyncStorage.removeItem(USER_KEY)])
    fijarToken(null)
    setUser(null)
  }, [fijarToken])

  const updateUser = useCallback(async (updates: Partial<UserInfo>) => {
    setUser((prev) => {
      if (!prev) return prev
      const updated = { ...prev, ...updates }
      AsyncStorage.setItem(USER_KEY, JSON.stringify(updated)).catch(() => {})
      return updated
    })
  }, [])

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        isAuthenticated: !!token && !!user,
        esAdmin: !!user?.roles?.includes('ADMIN'),
        login,
        register,
        logout,
        updateUser,
        avisoDeSesion,
        limpiarAvisoDeSesion,
        actualizarToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
