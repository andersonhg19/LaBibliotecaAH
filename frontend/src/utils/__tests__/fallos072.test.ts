/*
 * 0.7.2 · LOS FALLOS DE LA WEB, AL DIARIO: lo que captura un ErrorBoundary y lo que nadie atendió (window 'error',
 * 'unhandledrejection'), sin datos personales, sin ruido, sin repetir y con tope por página.
 */
import {
  MAX_FALLOS_POR_PAGINA,
  anotarFallo,
  detalleDeFallo,
  limpiarTextoDeFallo,
  olvidarFallosAnotados,
  primeraLineaDePila,
  vigilarFallosGlobales,
} from '@utils/fallos'

describe('0.7.2 · fallos de la web al diario', () => {
  beforeEach(() => olvidarFallosAnotados())

  it('limpia tokens, correos y servidores del texto', () => {
    expect(limpiarTextoDeFallo('GET https://casa.x:7051/v1/a?t=eyJabc.def&b=1 de pepe@correo.com Bearer eyJ.x.y')).toBe(
      'GET /v1/a?t=…&b=1 de …@… Bearer …',
    )
  })

  it('revisión 0.7.2: un JWT suelto, sin «Bearer» delante, tampoco sale', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJ1c2VySWQiOjF9.c2lnbmF0dXJhX2RlX3BydWViYQ'
    expect(limpiarTextoDeFallo(`no se pudo leer ${jwt} del almacén`)).toBe('no se pudo leer …jwt… del almacén')
    expect(limpiarTextoDeFallo(`{"token":"${jwt}"}`)).toBe('{"token":"…jwt…"}')
    // Lo que solo se parece (versiones, nombres de archivo) se queda.
    expect(limpiarTextoDeFallo('chunk app.1a2b.js v1.2.3')).toBe('chunk app.1a2b.js v1.2.3')
  })

  it('de la pila toma la primera línea con un sitio (no el mensaje)', () => {
    const pila = 'TypeError: x is null\n    at View.load (https://casa:7050/foliate/paginator.js:262:30)\n    at otra'
    expect(primeraLineaDePila(pila)).toBe('at View.load (/foliate/paginator.js:262:30)')
    expect(primeraLineaDePila(null)).toBeNull()
  })

  it('el detalle dice dónde, qué tipo de error y el mensaje; el ruido conocido no se anota', () => {
    const e = new TypeError("Cannot read properties of null (reading 'style')")
    expect(detalleDeFallo({ tipo: 'fallo-pantalla', donde: 'Lector', error: e })).toMatch(
      /^Lector: TypeError: Cannot read properties of null \(reading 'style'\)/,
    )
    expect(detalleDeFallo({ tipo: 'fallo-global', donde: 'error', error: 'ResizeObserver loop limit exceeded' })).toBe(
      null,
    )
    const abort = Object.assign(new Error('The operation was aborted'), { name: 'AbortError' })
    expect(detalleDeFallo({ tipo: 'fallo-global', donde: 'promesa', error: abort })).toBeNull()
    expect(detalleDeFallo({ tipo: 'fallo-global', donde: 'promesa', error: new Error('Network Error') })).toBeNull()
  })

  it('no repite el mismo fallo y no pasa del tope por página', () => {
    const anotados: { tipo: string; detalle?: string | null }[] = []
    const anotar = (tipo: string, d: { detalle?: string | null }) => anotados.push({ tipo, ...d })
    anotarFallo({ tipo: 'fallo-pantalla', donde: 'Ficha', error: new Error('uno') }, anotar)
    anotarFallo({ tipo: 'fallo-pantalla', donde: 'Ficha', error: new Error('uno') }, anotar)
    expect(anotados).toHaveLength(1)
    expect(anotados[0].tipo).toBe('fallo-pantalla')
    for (let i = 0; i < MAX_FALLOS_POR_PAGINA + 5; i++)
      anotarFallo({ tipo: 'fallo-global', donde: 'error', error: new Error(`otro ${i}`) }, anotar)
    expect(anotados).toHaveLength(MAX_FALLOS_POR_PAGINA)
  })

  it('escucha error y unhandledrejection una sola vez y deja de escuchar al quitarlo', () => {
    const oyentes: Record<string, ((e: unknown) => void)[]> = {}
    const objetivo = {
      addEventListener: (t: string, f: (e: unknown) => void) => (oyentes[t] ??= []).push(f),
      removeEventListener: (t: string, f: (e: unknown) => void) => {
        oyentes[t] = (oyentes[t] ?? []).filter((x) => x !== f)
      },
    } as unknown as Window
    const quitar = vigilarFallosGlobales(objetivo)
    const otra = vigilarFallosGlobales(objetivo)
    expect(oyentes.error).toHaveLength(1)
    expect(oyentes.unhandledrejection).toHaveLength(1)
    otra()
    quitar()
    expect(oyentes.error).toHaveLength(0)
  })
})
