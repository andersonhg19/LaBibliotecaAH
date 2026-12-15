import AsyncStorage from '@react-native-async-storage/async-storage'

/*
 * 0.7.2 · LA ÚLTIMA ESTANTERÍA (QA web W-01). Al despertar el iPhone (Tailscale aún reconectando) o durante un
 * despliegue, la entrada se quedaba vacía con «Sin conexión». Ahora se enseña lo último que se vio, con un aviso
 * sereno, mientras useCarga reintenta sola. Solo se guarda la vista de siempre (por colecciones y sin filtros):
 * es la que se ve al abrir. Por usuario, y se borra al cerrar sesión (AuthContext).
 */

export const PREFIJO_COPIA_ESTANTERIA = '@biblioteca_ah_ultima_estanteria_'
const VERSION = 1

export const claveCopiaEstanteria = (userId: string | number | undefined) =>
  `${PREFIJO_COPIA_ESTANTERIA}${userId ?? 'anon'}`

interface Guardada<T> {
  v: number
  datos: T
}

/** Guarda la estantería; nunca lanza (sin espacio, la entrada sigue igual). */
export async function guardarCopiaEstanteria<T>(userId: string | number | undefined, datos: T): Promise<void> {
  if (userId == null) return
  try {
    await AsyncStorage.setItem(claveCopiaEstanteria(userId), JSON.stringify({ v: VERSION, datos } as Guardada<T>))
  } catch {
    /* sin almacenamiento: no pasa nada */
  }
}

/**
 * La última estantería de ese usuario, o null si no hay, es de otra versión o no tiene la forma esperada
 * (`esValida` decide). Nunca lanza.
 */
export async function leerCopiaEstanteria<T>(
  userId: string | number | undefined,
  esValida: (d: unknown) => d is T,
): Promise<T | null> {
  if (userId == null) return null
  try {
    const g = await AsyncStorage.getItem(claveCopiaEstanteria(userId))
    if (!g) return null
    const p = JSON.parse(g) as Partial<Guardada<unknown>>
    return p?.v === VERSION && esValida(p.datos) ? p.datos : null
  } catch {
    return null
  }
}
