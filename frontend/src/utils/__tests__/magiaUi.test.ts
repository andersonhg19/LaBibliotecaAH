import AsyncStorage from '@react-native-async-storage/async-storage'
import { renderHook, waitFor } from '@testing-library/react-native'

import { frenar, valorEn } from '@componentes/atoms/CifraViva'
import { hayFundido, olvidarFundido, textoTemporizador } from '@componentes/reproductor/estadoVoz'
import {
  colorDePortada,
  colorParaSala,
  colorRepresentativo,
  olvidarColores,
  resplandor,
  useColorPortada,
} from '@utils/colorPortada'
import { cuandoSeVea, lanzarConfeti } from '@utils/confeti'
import { guardarMeta, leerMeta, tocaCelebrarMeta } from '@utils/metaGuardada'
import { conTransicion } from '@utils/transicionVista'

/*
 * LA MAGIA DE LA UI (documentación/magia-ui.md): color de la portada, transición
 * de vista, cifras que cuentan, el temporizador que no promete un fundido que el
 * iPhone no puede hacer, la meta guardada y el confeti que espera a verse.
 */

const pixel = (r: number, g: number, b: number, a = 255) => [r, g, b, a]

describe('el color de la portada', () => {
  beforeEach(() => olvidarColores())

  it('pesan los píxeles con color; los casi blancos y casi negros no cuentan', () => {
    const px = [...pixel(255, 255, 255), ...pixel(250, 250, 250), ...pixel(5, 5, 5), ...pixel(160, 40, 40)]
    expect(colorRepresentativo(px)).toEqual({ r: 160, g: 40, b: 40 })
  })
  it('los transparentes no cuentan', () => {
    expect(colorRepresentativo([...pixel(0, 0, 255, 0), ...pixel(30, 120, 60)])).toEqual({ r: 30, g: 120, b: 60 })
  })
  it('una tapa en blanco y negro da su gris medio', () => {
    expect(colorRepresentativo([...pixel(255, 255, 255), ...pixel(0, 0, 0)])).toEqual({ r: 128, g: 128, b: 128 })
  })
  it('sin píxeles, ninguno', () => {
    expect(colorRepresentativo([])).toBeNull()
    expect(colorRepresentativo(pixel(9, 9, 9, 0))).toBeNull()
  })
  it('la luminosidad se acota para la sala: ni deslumbra ni desaparece', () => {
    const casiNegro = colorParaSala({ r: 20, g: 10, b: 10 }, true)
    const casiBlanco = colorParaSala({ r: 250, g: 240, b: 240 }, false)
    const luz = (c: { r: number; g: number; b: number }) => (Math.max(c.r, c.g, c.b) + Math.min(c.r, c.g, c.b)) / 510
    expect(luz(casiNegro)).toBeGreaterThanOrEqual(0.41)
    expect(luz(casiBlanco)).toBeLessThanOrEqual(0.56)
    expect(casiNegro.r).toBeGreaterThan(casiNegro.g)
  })
  it('el resplandor es un degradado radial que se apaga hacia el borde', () => {
    const css = resplandor({ r: 160, g: 40, b: 40 }, true)
    expect(css.startsWith('radial-gradient(')).toBe(true)
    expect(css).toContain(',0) 72%)')
  })
  it('se lee una vez por portada y un fallo queda en null', async () => {
    const pixeles = jest.fn(async () => [...pixel(30, 120, 60)])
    expect(await colorDePortada('a1', { pixeles })).toEqual({ r: 30, g: 120, b: 60 })
    expect(await colorDePortada('a1', { pixeles })).toEqual({ r: 30, g: 120, b: 60 })
    expect(pixeles).toHaveBeenCalledTimes(1)
    const aviso = jest.spyOn(console, 'warn').mockImplementation(() => {})
    expect(await colorDePortada('a2', { pixeles: async () => Promise.reject(new Error('sin red')) })).toBeNull()
    expect(await colorDePortada('a3', { pixeles: async () => null })).toBeNull()
    expect(aviso).toHaveBeenCalledTimes(1)
    aviso.mockRestore()
  })
})

describe('el color de la portada, en el reproductor', () => {
  beforeEach(() => olvidarColores())
  it('llega el color del libro con portada; sin portada, ninguno', async () => {
    const deps = { pixeles: jest.fn(async () => [...pixel(160, 40, 40)]) }
    const { result, rerender } = renderHook(
      (l: { archivoId: string | null; tienePortada: boolean } | null) => useColorPortada(l, deps),
      { initialProps: { archivoId: 'p1', tienePortada: true } },
    )
    await waitFor(() => expect(result.current).toEqual({ r: 160, g: 40, b: 40 }))
    rerender({ archivoId: 'p1', tienePortada: false })
    await waitFor(() => expect(result.current).toBeNull())
    rerender(null)
    expect(result.current).toBeNull()
    expect(deps.pixeles).toHaveBeenCalledTimes(1)
  })
  it('fuera de la web, sin lector de píxeles, no lo intenta', () => {
    const { result } = renderHook(() => useColorPortada({ archivoId: 'p2', tienePortada: true }))
    expect(result.current).toBeNull()
  })
})

describe('la transición de vista (noche ↔ día)', () => {
  it('con View Transitions, el cambio se pinta dentro de la transición', () => {
    const orden: string[] = []
    const doc = { startViewTransition: jest.fn((fn: () => void) => fn()) }
    const flushSync = jest.fn((fn: () => void) => {
      orden.push('flush')
      fn()
    })
    expect(conTransicion(() => orden.push('cambio'), { doc, flushSync, reducir: () => false })).toBe(true)
    expect(doc.startViewTransition).toHaveBeenCalledTimes(1)
    expect(orden).toEqual(['flush', 'cambio'])
  })
  it('sin la API, sin documento o con «Reducir movimiento», al instante', () => {
    const cambio = jest.fn()
    expect(conTransicion(cambio, { doc: {}, reducir: () => false })).toBe(false)
    expect(conTransicion(cambio, { doc: null })).toBe(false)
    const doc = { startViewTransition: jest.fn() }
    expect(conTransicion(cambio, { doc, reducir: () => true, flushSync: (f) => f() })).toBe(false)
    expect(doc.startViewTransition).not.toHaveBeenCalled()
    expect(cambio).toHaveBeenCalledTimes(3)
  })
  it('si la transición falla, el cambio se hace igual', () => {
    const cambio = jest.fn()
    const doc = {
      startViewTransition: () => {
        throw new Error('ocupado')
      },
    }
    expect(conTransicion(cambio, { doc, flushSync: (f) => f(), reducir: () => false })).toBe(false)
    expect(cambio).toHaveBeenCalledTimes(1)
  })
  it('en la app de verdad (nativo en las pruebas) no hay transición', () => {
    const cambio = jest.fn()
    expect(conTransicion(cambio)).toBe(false)
    expect(cambio).toHaveBeenCalledTimes(1)
  })
})

describe('las cifras que cuentan', () => {
  it('empiezan en 0, frenan al final y acaban en su valor', () => {
    expect(frenar(0)).toBe(0)
    expect(frenar(1)).toBe(1)
    expect(frenar(2)).toBe(1)
    expect(valorEn(0, 120)).toBe(0)
    expect(valorEn(400, 120)).toBe(105)
    expect(valorEn(800, 120)).toBe(120)
    expect(valorEn(5000, 120)).toBe(120)
  })
})

describe('el temporizador dice la verdad sobre el fundido', () => {
  beforeEach(() => olvidarFundido())
  it('donde el volumen se puede bajar, promete el fundido', () => {
    expect(hayFundido(() => ({ volume: 1 }))).toBe(true)
    expect(textoTemporizador(240, false, true)).toBe('Se apaga en 4:00 (con un fundido de 10 s).')
  })
  it('en el iPhone (volumen de solo lectura) no lo promete', () => {
    const audioIos = {
      get volume() {
        return 1
      },
      set volume(_v: number) {
        /* iOS lo ignora */
      },
    }
    expect(hayFundido(() => audioIos)).toBe(false)
    expect(textoTemporizador(240, false, false)).toBe('Se apaga en 4:00.')
  })
  it('se mira una sola vez; sin <audio>, no hay fundido', () => {
    expect(hayFundido(() => null)).toBe(false)
    expect(hayFundido(() => ({ volume: 1 }))).toBe(false)
  })
  it('en pausa dice lo que queda', () => {
    expect(textoTemporizador(90, true, true)).toBe('En pausa: quedan 1:30 (cuenta solo mientras suena).')
  })
})

describe('la meta guardada en el dispositivo', () => {
  const getItem = AsyncStorage.getItem as jest.Mock
  const setItem = AsyncStorage.setItem as jest.Mock
  beforeEach(() => jest.clearAllMocks())

  it('sin guardar, la de por defecto; guardada, acotada', async () => {
    getItem.mockResolvedValueOnce(null)
    expect(await leerMeta()).toBe(12)
    getItem.mockResolvedValueOnce('500')
    expect(await leerMeta()).toBe(365)
    getItem.mockRejectedValueOnce(new Error('sin almacenamiento'))
    expect(await leerMeta()).toBe(12)
    await guardarMeta(0)
    expect(setItem).toHaveBeenCalledWith('@biblioteca_ah_meta_anual', '1')
  })
  it('la celebración toca una vez por año', async () => {
    getItem.mockResolvedValueOnce(null)
    expect(await tocaCelebrarMeta(2026)).toBe(true)
    expect(setItem).toHaveBeenCalledWith('@biblioteca_ah_meta_celebrada_2026', '1')
    getItem.mockResolvedValueOnce('1')
    expect(await tocaCelebrarMeta(2026)).toBe(false)
    getItem.mockRejectedValueOnce(new Error('sin almacenamiento'))
    expect(await tocaCelebrarMeta(2027)).toBe(false)
  })
})

describe('el confeti', () => {
  it('fuera de la web no cae', () => {
    expect(lanzarConfeti()).toBe(false)
  })
  it('espera a que la página se vea (el iPhone bloqueado al acabar el libro)', () => {
    const oyentes: Record<string, () => void> = {}
    const doc = {
      visibilityState: 'hidden',
      addEventListener: jest.fn((t: string, f: () => void) => (oyentes[t] = f)),
      removeEventListener: jest.fn(),
    }
    const g = globalThis as { document?: unknown }
    const antes = g.document
    g.document = doc
    try {
      const fn = jest.fn()
      cuandoSeVea(fn)
      expect(fn).not.toHaveBeenCalled()
      oyentes.visibilitychange()
      expect(fn).not.toHaveBeenCalled()
      doc.visibilityState = 'visible'
      oyentes.visibilitychange()
      expect(fn).toHaveBeenCalledTimes(1)
      expect(doc.removeEventListener).toHaveBeenCalledTimes(1)
      const otra = jest.fn()
      cuandoSeVea(otra)
      expect(otra).toHaveBeenCalledTimes(1)
    } finally {
      g.document = antes
    }
  })
  it('se puede cancelar antes de verse', () => {
    const doc = { visibilityState: 'hidden', addEventListener: jest.fn(), removeEventListener: jest.fn() }
    const g = globalThis as { document?: unknown }
    const antes = g.document
    g.document = doc
    try {
      cuandoSeVea(jest.fn())()
      expect(doc.removeEventListener).toHaveBeenCalledWith('visibilitychange', expect.any(Function))
    } finally {
      g.document = antes
    }
  })
})

describe('los hápticos', () => {
  const g = globalThis as { navigator?: unknown; document?: unknown }
  const conGlobales = (navegador: unknown, documento: unknown, fn: () => void) => {
    const [nav, doc] = [g.navigator, g.document]
    Object.defineProperty(globalThis, 'navigator', { value: navegador, configurable: true, writable: true })
    g.document = documento
    try {
      fn()
    } finally {
      Object.defineProperty(globalThis, 'navigator', { value: nav, configurable: true, writable: true })
      g.document = doc
    }
  }
  const cargar = (): typeof import('@utils/haptico') => {
    let m: typeof import('@utils/haptico') | null = null
    jest.isolateModules(() => {
      jest.doMock('@tema/web', () => ({ esWeb: true, reducirMovimiento: () => false, web: (e: object) => e }))
      m = require('@utils/haptico')
    })
    return m as unknown as typeof import('@utils/haptico')
  }

  it('en la web vibran con su patrón (Android)', () => {
    const { vibrar } = cargar()
    const vibrate = jest.fn(() => true)
    conGlobales({ vibrate }, { visibilityState: 'visible' }, () => {
      expect(vibrar()).toBe(true)
      expect(vibrar('logro')).toBe(true)
    })
    expect(vibrate.mock.calls).toEqual([[8], [[14, 70, 22]]])
  })
  it('sin vibración (iPhone), con la página oculta o si falla, nada', () => {
    const { vibrar } = cargar()
    conGlobales({}, { visibilityState: 'visible' }, () => expect(vibrar('firme')).toBe(false))
    const vibrate = jest.fn()
    conGlobales({ vibrate }, { visibilityState: 'hidden' }, () => expect(vibrar()).toBe(false))
    expect(vibrate).not.toHaveBeenCalled()
    const rota = () => {
      throw new Error('no permitido')
    }
    conGlobales({ vibrate: rota }, { visibilityState: 'visible' }, () => expect(vibrar()).toBe(false))
  })
  it('fuera de la web (las pruebas corren como nativo) no hace nada', () => {
    const { vibrar } = jest.requireActual('@utils/haptico') as typeof import('@utils/haptico')
    expect(vibrar()).toBe(false)
  })
})
