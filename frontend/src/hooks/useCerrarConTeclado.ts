import { useEffect, useRef } from 'react'

import { Platform } from 'react-native'

/*
 * 0.5.6: cerrar lo que no es una Hoja (las Hojas ya cierran con Esc por ser
 * un Modal) con el teclado y con el «Atrás» del navegador. Solo en la web.
 */

const esWeb = () => Platform.OS === 'web' && typeof window !== 'undefined' && typeof document !== 'undefined'

/** ¿Hay una ventana modal (una Hoja) abierta? Entonces el Esc es suyo. */
const hayModalAbierto = () => !!document.querySelector('[aria-modal="true"]')

/** Mientras `activo`, la tecla Esc llama a `alPulsar` (salvo que la tenga una Hoja abierta encima). */
export function useEscape(activo: boolean, alPulsar: () => void) {
  const ref = useRef(alPulsar)
  ref.current = alPulsar
  useEffect(() => {
    if (!activo || !esWeb()) return
    const alTecla = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || hayModalAbierto()) return
      ref.current()
    }
    document.addEventListener('keydown', alTecla)
    return () => document.removeEventListener('keydown', alTecla)
  }, [activo])
}

const MARCA = 'bahPanel'

/**
 * Un panel abierto deja una entrada en el historial: «Atrás» lo cierra en vez
 * de salir de la pantalla. La entrada conserva el estado de la navegación (su
 * id), así que para React Navigation sigue siendo la misma pantalla. Cerrarlo
 * con su botón o con Esc quita esa entrada. Además, al abrir guarda dónde estaba
 * el foco y lo devuelve al cerrar.
 */
export function useAtrasCierra(abierto: boolean, cerrar: () => void) {
  const ref = useRef(cerrar)
  ref.current = cerrar
  useEffect(() => {
    if (!abierto || !esWeb()) return
    const foco = document.activeElement as HTMLElement | null
    window.history.pushState({ ...(window.history.state ?? {}), [MARCA]: true }, '')
    let porAtras = false
    const alVolver = () => {
      if (window.history.state?.[MARCA]) return
      porAtras = true
      ref.current()
    }
    window.addEventListener('popstate', alVolver)
    return () => {
      window.removeEventListener('popstate', alVolver)
      /* Solo se deshace la entrada si seguimos en ella (si se navegó a otra pantalla, no se toca). */
      if (!porAtras && window.history.state?.[MARCA]) window.history.back()
      if (foco && foco.isConnected) foco.focus({ preventScroll: true })
    }
  }, [abierto])
}
