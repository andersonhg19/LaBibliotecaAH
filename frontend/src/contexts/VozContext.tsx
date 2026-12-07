import { useSyncExternalStore } from 'react'

import { Platform } from 'react-native'

import { urlBinaria } from '@servicios/archivos'
import { audioService, progresoService } from '@servicios/bibliotecaService'
import { guardarProgresoAlSalir } from '@servicios/progresoAlSalir'
import { enviarLatido } from '@servicios/sesionesService'
import type { PartesCapitulo, TiemposCapitulo } from '@tipos'
import { crearCinta } from '@utils/cinta'
import { crearGuardiaPausa, guardiaDisponible } from '@utils/guardiaPausa'
import { type EstadoVoz, MotorAudio, uuid } from '@utils/motorAudio'
import { esteDispositivo, guardarProgresoLocal } from '@utils/progresoLocal'
import { marcarLeidoAlTerminar } from '@utils/terminarLibro'
import { unaSolaVoz } from '@utils/unaSolaVoz'

/*
 * La voz de la sesión: UN motor y UN <audio> para toda la app (ver
 * utils/motorAudio). No es un Provider con estado propio a propósito: el
 * motor vive fuera de React para que cambiar de pantalla no lo desmonte, y
 * los componentes se suscriben con useSyncExternalStore.
 */

const crearAudio = (): HTMLAudioElement | null => {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return null
  const el = document.createElement('audio')
  el.setAttribute('aria-hidden', 'true')
  el.style.display = 'none'
  document.body?.appendChild(el)
  return el
}

export const motor = new MotorAudio({
  crearAudio,
  pedirEstado: (d, o) => audioService.estado(d, o),
  cargarTiempos: async (url) => {
    const r = await fetch(url)
    if (!r.ok) return null
    return (await r.json()) as TiemposCapitulo
  },
  cargarPartes: async (url) => {
    const r = await fetch(url, { cache: 'no-store' })
    if (!r.ok) return null
    return (await r.json()) as PartesCapitulo
  },
  guardarServidor: (p) => progresoService.guardar(p),
  guardarServidorAlSalir: guardarProgresoAlSalir,
  guardarLocal: (p) => guardarProgresoLocal(p),
  resolverUrl: (ruta) => urlBinaria(ruta),
  // iPhone/iPad: los capítulos seguidos en un solo flujo (sin «fin» que suspenda la página bloqueada).
  cinta: (el) => crearCinta(el),
  // 0.5.2: iPhone/iPad: la pausa con la pantalla bloqueada no suelta la sesión de audio (▶ vuelve a la Biblioteca).
  guardia: () => (guardiaDisponible() ? crearGuardiaPausa(crearAudio) : null),
  // 0.5.2: terminar el libro escuchándolo lo marca como leído.
  alTerminarLibro: (id) => void marcarLeidoAlTerminar(id),
  dispositivo: esteDispositivo,
  ahora: () => Date.now(),
  // 0.4.0 (C4): cada minuto sonando, y al pausar, se cuenta la escucha para las estadísticas.
  latido: (d, o) => enviarLatido(o?.alSalir ? { ...d, alSalir: true } : d),
  nuevoId: uuid,
  alVolverLaRed: (fn) => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return () => {}
    window.addEventListener('online', fn)
    return () => window.removeEventListener('online', fn)
  },
})

/*
 * Al cerrar la pestaña, lo último que se oyó se sube al servidor (y el latido de la sesión con lo escuchado: el
 * servidor pide el token en la cabecera: van con fetch keepalive y Authorization, no con sendBeacon, que no la
 * lleva). El progreso también por keepalive (auditoría H20: antes iba por axios y con la página cerrándose no llegaba).
 */
if (Platform.OS === 'web' && typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => {
    motor.guardar(true, true)
    motor.latir(false, true)
  })
  document.addEventListener?.('visibilitychange', () => {
    if (document.visibilityState !== 'hidden') return
    motor.guardar(true, true)
    motor.latir(false, true)
  })
}

/*
 * V-NUEVO-3: una sola voz por navegador. Cuando esta pestaña empieza a sonar,
 * las demás de este navegador se pausan (y al revés).
 */
if (Platform.OS === 'web' && typeof window !== 'undefined') {
  const voz = unaSolaVoz(() => {
    if (motor.obtener().libro) motor.pausar({ otraVoz: true })
  })
  let faseAntes = motor.obtener().fase
  motor.suscribir(() => {
    const fase = motor.obtener().fase
    if (fase === 'reproduciendo' && faseAntes !== 'reproduciendo') voz.avisar()
    faseAntes = fase
  })
}

export const useVoz = () => useSyncExternalStore(motor.suscribir, motor.obtener, motor.obtener)

/**
 * (Auditoría H13) Solo una parte del estado de la voz: el componente se vuelve a pintar cuando ESA parte cambia,
 * no con cada `timeupdate` (unas 4 veces por segundo mientras suena). `elegir` debe devolver un valor simple
 * (texto, número, booleano, null): se compara con `Object.is`.
 */
export function useVozSel<T extends string | number | boolean | null | undefined>(elegir: (e: EstadoVoz) => T): T {
  const leer = () => elegir(motor.obtener())
  return useSyncExternalStore(motor.suscribir, leer, leer)
}
