import { type DatosDiario, anotarDiario } from '@utils/diario'

/*
 * LOS FALLOS DE LA WEB, AL DIARIO (0.7.2).
 *
 * «Se pierde la sesión y sale un botón de recargar»: en el servidor no había ningún inicio de sesión nuevo, así que
 * la sesión seguía viva; lo que se veía era una pantalla de fallo («Algo salió mal… Reintentar») o un «No se pudo
 * cargar». Esos fallos solo iban a la consola del iPhone, que nadie ve. Ahora van al diario del reproductor (que
 * nunca sale de casa), para saber la próxima vez qué falló y dónde:
 *   · `fallo-pantalla`: lo que captura un ErrorBoundary (con el nombre de la pantalla);
 *   · `fallo-global`: window 'error' y 'unhandledrejection' que nadie atendió.
 * Sin datos personales: solo el tipo de error, el mensaje y la primera línea útil de la pila, sin URLs con token,
 * correos ni números largos. Con tope por página (un bucle de fallos no llena nada) y sin repetir el mismo.
 */

/** Fallos anotados como mucho por carga de la página. */
export const MAX_FALLOS_POR_PAGINA = 15

/** Ruido conocido que no es un fallo de la app (el navegador lo dice, pero no rompe nada). */
const RUIDO = [
  /ResizeObserver loop/i,
  /^Script error\.?$/i,
  // Un play() que otro src o pause() sustituyó: normal al cambiar de capítulo.
  /AbortError/,
  /The play\(\) request was interrupted/i,
  // Sin red: ya lo cuentan la cola sin red y «Sin conexión…».
  /^Network Error$/i,
  /Failed to fetch|Load failed|NetworkError when attempting/i,
  // 0.7.2 (QA W-07): WebKit llama así a una petición cortada al navegar, y al AudioContext de los sonidos ya parado.
  /due to access control checks/i,
  /^Context is stopped\.?$/i,
]

let anotados = 0
const vistos = new Set<string>()

/** Para las pruebas: vuelve a empezar la cuenta. */
export function olvidarFallosAnotados() {
  anotados = 0
  vistos.clear()
}

/** Quita lo que podría ser personal o secreto de un texto de error. */
export function limpiarTextoDeFallo(texto: string): string {
  return (
    texto
      .replace(/([?&](t|token)=)[^&\s)]+/gi, '$1…')
      .replace(/Bearer\s+[\w.-]+/gi, 'Bearer …')
      // Revisión 0.7.2: un JWT suelto (tres trozos base64url con puntos, sin «Bearer» delante) tampoco sale.
      .replace(/\beyJ[\w-]{4,}\.[\w-]{4,}\.[\w-]{4,}/g, '…jwt…')
      .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '…@…')
      .replace(/https?:\/\/[^/\s)]+/g, '')
      .replace(/\s+/g, ' ')
      .trim()
  )
}

/** La primera línea de la pila que no es del propio mensaje (dónde pasó), ya limpia. */
export function primeraLineaDePila(pila: string | undefined | null): string | null {
  if (!pila) return null
  const lineas = pila
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
  const donde = lineas.find((l) => /(?:^at\s)|@|(?:\.(?:js|tsx?|mjs):\d+)/.test(l) && !/^(\w*Error|Error):/.test(l))
  return donde ? limpiarTextoDeFallo(donde).slice(0, 160) : null
}

export interface Fallo {
  tipo: 'fallo-pantalla' | 'fallo-global'
  /** Dónde: la pantalla del ErrorBoundary o el origen (error, promesa). */
  donde: string
  error: unknown
}

/** Lo que va al detalle del diario (≤ 500), o null si es ruido o ya se anotó. */
export function detalleDeFallo(f: Fallo): string | null {
  const e = f.error as { name?: unknown; message?: unknown; stack?: unknown } | null | undefined
  const nombre = typeof e?.name === 'string' ? e.name : typeof f.error === 'string' ? 'Error' : 'Desconocido'
  const mensaje = limpiarTextoDeFallo(
    typeof e?.message === 'string' ? e.message : typeof f.error === 'string' ? f.error : String(f.error ?? ''),
  )
  if (RUIDO.some((r) => r.test(mensaje) || r.test(nombre))) return null
  const pila = primeraLineaDePila(typeof e?.stack === 'string' ? e.stack : null)
  return [`${f.donde}: ${nombre}: ${mensaje.slice(0, 240)}`, pila].filter(Boolean).join(' · ').slice(0, 500)
}

/** Anota un fallo en el diario (con tope y sin repetir). Nunca lanza. */
export function anotarFallo(f: Fallo, anotar: (tipo: string, d: DatosDiario) => void = anotarDiario): void {
  try {
    if (anotados >= MAX_FALLOS_POR_PAGINA) return
    const detalle = detalleDeFallo(f)
    if (!detalle) return
    // El mismo fallo desde otra línea (otro render) es el mismo fallo: la clave no lleva la pila.
    const clave = `${f.tipo}|${detalle.split(' · ')[0]}`
    if (vistos.has(clave)) return
    vistos.add(clave)
    anotados++
    anotar(f.tipo, { detalle })
  } catch {
    /* el diario nunca molesta */
  }
}

let instalado = false

/** Escucha los fallos que nadie atendió (una vez por página; fuera del navegador, nada). Devuelve cómo dejarlo. */
export function vigilarFallosGlobales(
  objetivo: Pick<Window, 'addEventListener' | 'removeEventListener'> | null = typeof window !== 'undefined'
    ? window
    : null,
): () => void {
  if (!objetivo || typeof objetivo.addEventListener !== 'function' || instalado) return () => {}
  instalado = true
  const alError = (ev: Event) => {
    const e = ev as ErrorEvent
    anotarFallo({ tipo: 'fallo-global', donde: 'error', error: e.error ?? e.message })
  }
  const alRechazo = (ev: Event) => {
    anotarFallo({ tipo: 'fallo-global', donde: 'promesa', error: (ev as PromiseRejectionEvent).reason })
  }
  objetivo.addEventListener('error', alError)
  objetivo.addEventListener('unhandledrejection', alRechazo)
  return () => {
    instalado = false
    objetivo.removeEventListener('error', alError)
    objetivo.removeEventListener('unhandledrejection', alRechazo)
  }
}
