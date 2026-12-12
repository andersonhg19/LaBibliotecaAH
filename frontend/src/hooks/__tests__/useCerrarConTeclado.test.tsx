import { Platform } from 'react-native'

import { renderHook } from '@testing-library/react-native'

import { useAtrasCierra, useEscape } from '@hooks/useCerrarConTeclado'

/*
 * 0.5.6 · En el PC la ficha es un panel lateral: «Atrás» del navegador lo cierra (antes sacaba de la biblioteca),
 * Esc también, y el foco vuelve adonde estaba. Esc cierra además la guía y sale de «Elegir». Si hay una Hoja
 * abierta encima, el Esc es de la Hoja.
 */

type Oyente = (e?: unknown) => void

const montarNavegador = () => {
  const oyentes: Record<string, Oyente[]> = {}
  const pila: unknown[] = [{ id: 'nav-1' }]
  const foco = { focus: jest.fn(), isConnected: true }
  let modal: object | null = null
  const on = (t: string, f: Oyente) => (oyentes[t] = [...(oyentes[t] ?? []), f])
  const off = (t: string, f: Oyente) => (oyentes[t] = (oyentes[t] ?? []).filter((x) => x !== f))
  const lanzar = (t: string, e?: unknown) => (oyentes[t] ?? []).forEach((f) => f(e))
  const history = {
    get state() {
      return pila[pila.length - 1]
    },
    pushState: jest.fn((s: unknown) => pila.push(s)),
    back: jest.fn(() => {
      pila.pop()
      lanzar('popstate')
    }),
  }
  Object.assign(globalThis, {
    window: { history, addEventListener: on, removeEventListener: off },
    document: {
      addEventListener: on,
      removeEventListener: off,
      querySelector: () => modal,
      activeElement: foco,
    },
  })
  return {
    pila,
    history,
    foco,
    tecla: (key: string) => lanzar('keydown', { key, defaultPrevented: false }),
    atras: () => history.back(),
    conModal: (si: boolean) => (modal = si ? {} : null),
  }
}

const antes = Platform.OS
const g = globalThis as { window?: unknown; document?: unknown }
const originales = { window: g.window, document: g.document }
afterEach(() => {
  Platform.OS = antes
  Object.assign(globalThis, originales)
})

describe('Esc', () => {
  it('cierra lo que esté activo, pero no si hay una Hoja abierta encima', () => {
    Platform.OS = 'web'
    const n = montarNavegador()
    const cerrar = jest.fn()
    const { rerender } = renderHook(({ activo }: { activo: boolean }) => useEscape(activo, cerrar), {
      initialProps: { activo: true },
    })
    n.tecla('Enter')
    expect(cerrar).not.toHaveBeenCalled()
    n.conModal(true)
    n.tecla('Escape')
    expect(cerrar).not.toHaveBeenCalled()
    n.conModal(false)
    n.tecla('Escape')
    expect(cerrar).toHaveBeenCalledTimes(1)
    rerender({ activo: false })
    n.tecla('Escape')
    expect(cerrar).toHaveBeenCalledTimes(1)
  })
  it('revisión 0.5.6: un Esc cierra solo lo de más arriba (lo último que se abrió), no todo a la vez', () => {
    Platform.OS = 'web'
    const n = montarNavegador()
    const salirDeElegir = jest.fn()
    const cerrarPanel = jest.fn()
    const elegir = renderHook(({ activo }: { activo: boolean }) => useEscape(activo, salirDeElegir), {
      initialProps: { activo: true },
    })
    const panel = renderHook(({ activo }: { activo: boolean }) => useEscape(activo, cerrarPanel), {
      initialProps: { activo: true },
    })
    n.tecla('Escape')
    expect(cerrarPanel).toHaveBeenCalledTimes(1)
    expect(salirDeElegir).not.toHaveBeenCalled()
    panel.rerender({ activo: false }) // el panel ya se cerró
    n.tecla('Escape')
    expect(salirDeElegir).toHaveBeenCalledTimes(1)
    elegir.unmount()
    panel.unmount()
  })

  it('revisión 0.5.6: con la pantalla tapada por otra (activo incluye «enfocada»), su Esc no cierra nada', () => {
    Platform.OS = 'web'
    const n = montarNavegador()
    const cerrarPanel = jest.fn()
    const { rerender, unmount } = renderHook(
      ({ enfocada }: { enfocada: boolean }) => useEscape(true && enfocada, cerrarPanel),
      { initialProps: { enfocada: false } },
    )
    n.tecla('Escape')
    expect(cerrarPanel).not.toHaveBeenCalled()
    rerender({ enfocada: true })
    n.tecla('Escape')
    expect(cerrarPanel).toHaveBeenCalledTimes(1)
    unmount()
  })
})

describe('«Atrás» cierra el panel', () => {
  it('al abrir deja una entrada (con el id de la navegación) y «Atrás» lo cierra sin salir de la pantalla', () => {
    Platform.OS = 'web'
    const n = montarNavegador()
    const cerrar = jest.fn()
    renderHook(() => useAtrasCierra(true, cerrar))
    expect(n.pila).toHaveLength(2)
    expect(n.history.state).toEqual({ id: 'nav-1', bahPanel: true })
    n.atras()
    expect(cerrar).toHaveBeenCalledTimes(1)
    expect(n.pila).toEqual([{ id: 'nav-1' }])
  })

  it('cerrado con su botón quita la entrada y devuelve el foco adonde estaba', () => {
    Platform.OS = 'web'
    const n = montarNavegador()
    const cerrar = jest.fn()
    const { rerender } = renderHook(({ abierto }: { abierto: boolean }) => useAtrasCierra(abierto, cerrar), {
      initialProps: { abierto: true },
    })
    rerender({ abierto: false })
    expect(n.pila).toEqual([{ id: 'nav-1' }])
    expect(cerrar).not.toHaveBeenCalled()
    expect(n.foco.focus).toHaveBeenCalled()
  })

  it('si se navegó a otra pantalla con el panel abierto, no toca el historial', () => {
    Platform.OS = 'web'
    const n = montarNavegador()
    const { unmount } = renderHook(() => useAtrasCierra(true, jest.fn()))
    n.pila.push({ id: 'nav-2' })
    unmount()
    expect(n.history.back).not.toHaveBeenCalled()
  })

  it('fuera de la web no hace nada', () => {
    Platform.OS = 'ios'
    const cerrar = jest.fn()
    expect(() => renderHook(() => useAtrasCierra(true, cerrar))).not.toThrow()
  })
})
