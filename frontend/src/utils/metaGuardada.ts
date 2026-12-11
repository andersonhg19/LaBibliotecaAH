import AsyncStorage from '@react-native-async-storage/async-storage'

import { META_POR_DEFECTO, acotarMeta } from '@logica/metaAnual'

/*
 * LA META DEL AÑO, GUARDADA EN ESTE DISPOSITIVO (magia de la UI). Como las
 * preferencias de lectura: es tuya y no hace falta servidor. Y si ya se
 * celebró cumplirla este año (el confeti cae una vez por año y dispositivo).
 */

const CLAVE_META = '@biblioteca_ah_meta_anual'
const claveCelebrada = (anio: number) => `@biblioteca_ah_meta_celebrada_${anio}`

export async function leerMeta(): Promise<number> {
  try {
    const v = await AsyncStorage.getItem(CLAVE_META)
    return v == null ? META_POR_DEFECTO : acotarMeta(v)
  } catch {
    return META_POR_DEFECTO
  }
}

export async function guardarMeta(meta: number): Promise<void> {
  try {
    await AsyncStorage.setItem(CLAVE_META, String(acotarMeta(meta)))
  } catch {
    /* sin almacenamiento: vale para esta visita */
  }
}

/** ¿Hay que celebrar la meta de `anio`? Devuelve true UNA vez (y lo apunta). */
export async function tocaCelebrarMeta(anio: number): Promise<boolean> {
  try {
    if ((await AsyncStorage.getItem(claveCelebrada(anio))) === '1') return false
    await AsyncStorage.setItem(claveCelebrada(anio), '1')
    return true
  } catch {
    return false
  }
}
