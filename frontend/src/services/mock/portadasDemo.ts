/*
 * 0.7.0 · DEMO: las portadas propias elegidas en «Buscar datos» (en el servidor viven en /datos/portadas). Se guardan
 * como data: en memoria y en localStorage, para que la demostración las recuerde al recargar.
 */

const CLAVE = 'bah_demo_portadas_v1'
let portadas: Record<string, string> | null = null

const leer = (): Record<string, string> => {
  if (portadas) return portadas
  try {
    portadas = JSON.parse(globalThis.localStorage?.getItem(CLAVE) ?? '{}') as Record<string, string>
  } catch {
    portadas = {}
  }
  return portadas
}

export const portadaDemo = (ejemplarId: string): string | null => leer()[ejemplarId] ?? null

export function guardarPortadaDemo(ejemplarId: string, dataUri: string): void {
  const todas = leer()
  todas[ejemplarId] = dataUri
  try {
    globalThis.localStorage?.setItem(CLAVE, JSON.stringify(todas))
  } catch {
    /* Sin localStorage (o lleno), la demo la recuerda solo hasta recargar. */
  }
}
