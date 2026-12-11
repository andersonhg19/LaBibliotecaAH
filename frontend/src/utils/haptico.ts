import { esWeb } from '@tema/web'

/*
 * HÁPTICOS (magia de la UI, documentación/magia-ui.md). Un golpecito en la mano
 * al tocar lo que importa: ▶/⏸, poner el temporizador, terminar un libro o
 * cumplir la meta del año. Antes había dos `navigator.vibrate` sueltos (botón y
 * libro del estante); ahora todo pasa por aquí.
 *
 * `navigator.vibrate` solo existe en Android (Chrome) y exige que la persona
 * haya tocado la página antes; el iPhone (Safari) NO lo tiene: allí no pasa nada.
 * Nunca lanza y nunca vibra con la página oculta (un temporizador que salta
 * con el teléfono en la mesilla no debe zumbar).
 */

export const PATRONES = {
  /** Un toque de botón. */
  toque: 8,
  /** Sacar algo del estante, elegir una opción con peso. */
  firme: 12,
  /** Logro: terminar un libro, cumplir la meta. Dos golpes cortos. */
  logro: [14, 70, 22],
} as const

export type Patron = keyof typeof PATRONES

type ConVibracion = { vibrate?: (p: number | readonly number[]) => boolean }

/** Vibra con el patrón si el dispositivo sabe. Devuelve si lo intentó. */
export function vibrar(patron: Patron = 'toque'): boolean {
  if (!esWeb || typeof navigator === 'undefined') return false
  try {
    const n = navigator as unknown as ConVibracion
    if (typeof n.vibrate !== 'function') return false
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return false
    n.vibrate(PATRONES[patron])
    return true
  } catch {
    return false
  }
}
