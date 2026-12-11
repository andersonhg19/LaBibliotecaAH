import { esWeb, reducirMovimiento } from '@tema/web'

/*
 * TRANSICIÓN DE VISTA (View Transitions API; magia de la UI, documentación/magia-ui.md).
 *
 * Al pasar de «Biblioteca de noche» a «Sala de día» (o al revés) la página no
 * salta de golpe: el navegador fotografía la vista vieja, se pinta la nueva y
 * se funden en 450 ms (CSS `::view-transition-*` en estilosGlobales), como
 * cuando se enciende la lámpara de la sala.
 *
 * `document.startViewTransition` está en Chrome 111+, Safari/iOS 18+ y Firefox
 * 144+. Sin ella, sin web o con «Reducir movimiento», el cambio es inmediato.
 * El cambio de React tiene que estar pintado DENTRO de la llamada: por eso
 * `flushSync` (react-dom, solo se carga en la web).
 */

type DocConTransicion = { startViewTransition?: (fn: () => void) => unknown }

export interface DepsTransicion {
  doc?: DocConTransicion | null
  flushSync?: (fn: () => void) => void
  reducir?: () => boolean
}

const porDefecto = (): DepsTransicion => ({
  doc: esWeb && typeof document !== 'undefined' ? (document as unknown as DocConTransicion) : null,
  reducir: reducirMovimiento,
})

/** Aplica `cambio` con una transición de vista si se puede. Devuelve si hubo transición. */
export function conTransicion(cambio: () => void, deps: DepsTransicion = porDefecto()): boolean {
  const doc = deps.doc
  if (!doc || typeof doc.startViewTransition !== 'function' || deps.reducir?.()) {
    cambio()
    return false
  }
  const pintar = deps.flushSync ?? (require('react-dom') as { flushSync: (fn: () => void) => void }).flushSync
  try {
    doc.startViewTransition(() => pintar(cambio))
    return true
  } catch {
    cambio()
    return false
  }
}
