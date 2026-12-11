import { useEffect } from 'react'

import { useToast } from '@contextos/ToastContext'
import { sincronizarLeyendo } from '@logica/leyendo'
import { MENSAJES } from '@utils/mensajes'
import { alMarcarLeido } from '@utils/terminarLibro'

/*
 * 0.5.4 · Un libro que pasa a «Leído» solo (al terminar de escucharlo o leerlo, o por la revisión al volver a la
 * app) se DICE: antes el servidor lo marcaba pero en pantalla seguía en «Leyendo», y se volvía a marcar a mano. Y
 * como sale de «Leyendo», las copias sin conexión se ajustan (la suya se borra del dispositivo).
 */
export function useAvisoDeTerminados(): void {
  const { showToast } = useToast()
  useEffect(
    () =>
      alMarcarLeido((l) => {
        showToast('success', '¡Libro terminado!', MENSAJES.terminadoSolo(l.titulo))
        sincronizarLeyendo()
      }),
    [showToast],
  )
}
