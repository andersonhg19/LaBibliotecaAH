import { API_URL, BIBLIOTECA_PREFIJO, MODO_DEMO } from '@config'
import { tokenActual } from '@servicios/api'
import { progresoService } from '@servicios/bibliotecaService'
import type { ProgresoDTO } from '@tipos'

/*
 * EL ÚLTIMO PROGRESO AL CERRAR U OCULTAR LA PÁGINA (auditoría 2026-12-05, H20).
 *
 * axios (XHR) no sobrevive a una página que se cierra: el último punto se perdía en el servidor (el del
 * dispositivo sí quedaba). Como el latido de las sesiones (sesionesService), va con `fetch` y `keepalive`, que
 * sí sobrevive y lleva la cabecera Authorization (un `sendBeacon` no la lleva y daría 401).
 *
 * Si el fetch falla con la página aún viva (sin red, p. ej. al bloquear el teléfono en modo avión), se manda
 * por axios: así entra en la cola sin red de api.ts y sale sola al volver la red. Nunca lanza.
 */
export function guardarProgresoAlSalir(p: ProgresoDTO): void {
  const porAxios = () => {
    progresoService.guardar(p).catch((e) => console.warn('[progreso] al salir', e))
  }
  const token = tokenActual()
  if (MODO_DEMO || typeof fetch !== 'function' || !token) {
    porAxios()
    return
  }
  try {
    fetch(`${API_URL}${BIBLIOTECA_PREFIJO}/progreso/save`, {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(p),
    }).catch(porAxios)
  } catch {
    porAxios()
  }
}
