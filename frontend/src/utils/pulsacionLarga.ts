/*
 * 0.6.2 · MANTENER PULSADO en la web (el Text de react-native-web no tiene onLongPress): con los eventos de puntero.
 * Se cancela si el dedo se mueve (era un desplazamiento) o se suelta antes; tras una pulsación larga, el clic que la
 * sigue no cuenta como toque (si no, guardar una frase también llevaría la voz a ella).
 */

/** Lo que hay que mantener el dedo (ms): lo habitual en iOS y Android. */
export const PULSACION_LARGA_MS = 550
/** Lo que se puede mover el dedo sin que deje de ser una pulsación (px). */
const TOLERANCIA_PX = 10

export interface PulsacionLarga {
  inicio: (id: string, x: number, y: number) => void
  mover: (x: number, y: number) => void
  fin: () => void
  /** true si el clic que llega es el final de una pulsación larga (y se debe ignorar). */
  consumirClic: () => boolean
}

export function crearPulsacionLarga(alMantener: (id: string) => void, ms = PULSACION_LARGA_MS): PulsacionLarga {
  let reloj: ReturnType<typeof setTimeout> | null = null
  let origen: { x: number; y: number } | null = null
  let disparada = false
  const cancelar = () => {
    if (reloj) clearTimeout(reloj)
    reloj = null
    origen = null
  }
  return {
    inicio(id, x, y) {
      cancelar()
      disparada = false
      origen = { x, y }
      reloj = setTimeout(() => {
        reloj = null
        disparada = true
        alMantener(id)
      }, ms)
    },
    mover(x, y) {
      if (origen && Math.hypot(x - origen.x, y - origen.y) > TOLERANCIA_PX) cancelar()
    },
    fin: cancelar,
    consumirClic() {
      const d = disparada
      disparada = false
      return d
    },
  }
}
