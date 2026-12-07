/*
 * EL REPRODUCTOR 0.5.2: la pausa con la pantalla bloqueada del iPhone (guardia), las pausas «sin razón» (la del
 * cambio de fuente, la sesión de audio interrumpida, el atasco con la página oculta), el ▶ tras terminar el libro
 * con la cinta y el libro que se marca como leído al terminarlo escuchando.
 * Con el mismo <audio> de mentira y reloj propio que las pruebas de la 0.5.0.
 */
import type { CapituloResumen, EstadoAudioDTO, ResultDTO, TiemposCapitulo } from '@tipos'
import type { DatosDiario } from '@utils/diario'
import type { GuardiaPausa } from '@utils/guardiaPausa'
import { GUARDIA_MS } from '@utils/guardiaPausa'
import { ATASCO_MS, DependenciasMotor, LatidoVoz, MAX_RECUPERACIONES, MotorAudio, TEXTOS_VOZ } from '@utils/motorAudio'

class AudioFalso {
  src = ''
  currentTime = 0
  duration = 100
  playbackRate = 1
  defaultPlaybackRate = 1
  volume = 1
  paused = true
  ended = false
  readyState = 4
  networkState = 1
  preload = ''
  cargas = 0
  error: { code: number; message: string } | null = null
  oyentes: Record<string, (() => void)[]> = {}
  addEventListener(t: string, f: () => void) {
    ;(this.oyentes[t] ??= []).push(f)
  }
  setAttribute() {}
  load() {
    this.cargas++
    // Como el navegador: load() olvida el error anterior y vuelve a pedir la fuente.
    this.error = null
    this.networkState = 1
    this.emitir('loadedmetadata')
  }
  emitir(t: string) {
    ;(this.oyentes[t] ?? []).forEach((f) => f())
  }
  play() {
    if (!this.paused) return Promise.resolve()
    this.paused = false
    this.emitir('play')
    return Promise.resolve()
  }
  pause() {
    if (this.paused) return
    this.paused = true
    this.emitir('pause')
  }
}

const listo = (cap: number): ResultDTO<EstadoAudioDTO> => ({
  correct: true,
  message: 'OK',
  errorCode: 0,
  object: {
    estado: 'LISTO',
    duracionSeg: 100,
    url1x: `/a/cap-${cap}.m4a`,
    url2x: `/a/cap-${cap}-2x.m4a`,
    urlTiempos: `/a/cap-${cap}.tiempos.json`,
  },
})

const TIEMPOS: TiemposCapitulo = { capitulo: 0, vozId: 'v', duracion: 100, frases: [] }

const caps = (n = 3): CapituloResumen[] =>
  Array.from({ length: n }, (_, i) => ({ indice: i, titulo: `Cap ${i}`, minutos: 2 }))

const libro = (portadaUrl: string | null = null) => ({
  ejemplarId: 'e1',
  titulo: 'El guardián',
  autores: ['Biblioteca AH'],
  portadaUrl,
  capitulos: caps(),
})

const esperar = async (n = 4) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0))
}

type Anotado = { tipo: string } & DatosDiario

function montar(o: Partial<DependenciasMotor> & { red?: { hay: boolean } } = {}) {
  const el = new AudioFalso()
  let reloj = 1_000_000
  const diario: Anotado[] = []
  const latidos: { d: LatidoVoz; alSalir: boolean }[] = []
  let visibilidad: ((v: boolean) => void) | null = null
  const red = o.red ?? { hay: true }
  const deps: DependenciasMotor = {
    crearAudio: () => el as unknown as HTMLAudioElement,
    pedirEstado: jest.fn(async (d) => listo(d.capitulo)),
    cargarTiempos: async () => TIEMPOS,
    guardarServidor: async () => ({ correct: true }),
    guardarLocal: async () => undefined,
    resolverUrl: (r) => r,
    dispositivo: () => 'iPhone',
    ahora: () => reloj,
    latido: async (d, op) => latidos.push({ d, alSalir: !!op?.alSalir }),
    nuevoId: () => 'sesion-1',
    vigilarCadaMs: 0,
    diario: (tipo, d) => diario.push({ tipo: String(tipo), ...d }),
    alCambiarVisibilidad: (fn) => {
      visibilidad = fn
      return () => {}
    },
    enLinea: () => red.hay,
    origenWeb: () => 'https://web.casa:7050',
    conServiceWorker: () => true,
    ...o,
  }
  const motor = new MotorAudio(deps)
  return {
    motor,
    el,
    deps,
    diario,
    latidos,
    red,
    tipos: () => diario.map((x) => x.tipo),
    avanzarReloj: (ms: number) => (reloj += ms),
    verse: (v: boolean) => visibilidad?.(v),
  }
}

/** Abre el libro y lo deja sonando en `pos`, con el reloj ya lejos del último cambio de fuente. */
async function sonando(m: ReturnType<typeof montar>, pos = 30, capitulo = 0) {
  m.motor.abrir(libro(), { capitulo, posicion: pos, vozId: 'v', velocidad: 1 })
  await esperar()
  m.el.currentTime = pos
  m.el.emitir('timeupdate')
  m.avanzarReloj(2_000)
  expect(m.motor.obtener().fase).toBe('reproduciendo')
}

/** Una Media Session de mentira: guarda las acciones, los metadatos y las posiciones. */
function conMediaSession() {
  const nav = globalThis.navigator as unknown as Record<string, unknown>
  const antes = nav.mediaSession
  const MMantes = (globalThis as Record<string, unknown>).MediaMetadata
  const acciones: Record<string, ((d?: { seekTime?: number; seekOffset?: number }) => void) | null> = {}
  const metadatos: { title: string; artwork: { src: string }[] }[] = []
  const posiciones: (MediaPositionState | undefined)[] = []
  nav.mediaSession = {
    set metadata(x: { title: string; artwork: { src: string }[] } | null) {
      if (x) metadatos.push(x)
    },
    setActionHandler(a: string, f: (d?: { seekTime?: number }) => void) {
      acciones[a] = f
    },
    setPositionState(p?: MediaPositionState) {
      posiciones.push(p)
    },
    playbackState: 'none',
  }
  ;(globalThis as Record<string, unknown>).MediaMetadata = class {
    title: string
    artwork: { src: string }[]
    constructor(o: { title: string; artwork: { src: string }[] }) {
      this.title = o.title
      this.artwork = o.artwork
    }
  }
  return {
    acciones,
    metadatos,
    posiciones,
    restaurar: () => {
      if (antes === undefined) delete nav.mediaSession
      else nav.mediaSession = antes
      ;(globalThis as Record<string, unknown>).MediaMetadata = MMantes
    },
  }
}

beforeEach(() => {
  jest.spyOn(console, 'error').mockImplementation(() => {})
  jest.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  jest.useRealTimers()
  jest.restoreAllMocks()
})

/** Una guardia de mentira: cuenta lo que se le pide y en qué orden respecto al <audio> de la voz. */
function guardiaFalsa(orden: string[] = []) {
  const g = {
    activa: false,
    armadas: 0,
    soltadas: 0,
    desbloqueos: 0,
    alPerderse: null as ((m: string) => void) | null,
    armar() {
      g.armadas++
      g.activa = true
      orden.push('guardia-arma')
      return true
    },
    soltar() {
      if (!g.activa) return
      g.soltadas++
      g.activa = false
      orden.push('guardia-suelta')
    },
    desbloquear() {
      g.desbloqueos++
    },
  }
  return g
}

const conGuardia = (g: ReturnType<typeof guardiaFalsa>) => ({ guardia: () => g as unknown as GuardiaPausa })

describe('0.5.2 · la pausa con la pantalla bloqueada del iPhone (guardia)', () => {
  it('pausar desde la pantalla de bloqueo arma la guardia en la misma orden; el ▶ de ahí la suelta ANTES de sonar', async () => {
    const ms = conMediaSession()
    try {
      const orden: string[] = []
      const g = guardiaFalsa(orden)
      const m = montar(conGuardia(g))
      await sonando(m, 30)
      expect(g.desbloqueos).toBe(1) // en el primer toque, con el <audio> de la voz
      const play = m.el.play.bind(m.el)
      m.el.play = () => {
        orden.push('voz-play')
        return play()
      }
      m.verse(false)
      ms.acciones.pause?.()
      expect(m.motor.obtener().fase).toBe('pausado')
      expect(g.activa).toBe(true)
      expect(m.diario.find((x) => x.tipo === 'guardia')?.detalle).toBe('arma (pausa con la página oculta)')
      m.avanzarReloj(60_000)
      ms.acciones.play?.()
      expect(orden).toEqual(['guardia-arma', 'guardia-suelta', 'voz-play'])
      expect(m.el.paused).toBe(false)
      expect(m.el.currentTime).toBe(30) // donde iba
      expect(m.motor.obtener().fase).toBe('reproduciendo')
      expect(m.tipos()).toEqual(expect.arrayContaining(['pausa-usuario', 'guardia', 'reanuda']))
      expect(m.diario.filter((x) => x.tipo === 'guardia').map((x) => x.detalle)).toEqual([
        'arma (pausa con la página oculta)',
        'suelta: reanuda',
      ])
    } finally {
      ms.restaurar()
    }
  })

  it('con la app delante, pausar no la arma; si se bloquea el teléfono al poco, sí; si la pausa es vieja, no', async () => {
    const g = guardiaFalsa()
    const m = montar(conGuardia(g))
    await sonando(m)
    m.motor.pausar()
    expect(g.armadas).toBe(0)
    m.avanzarReloj(30_000)
    m.verse(false)
    expect(g.armadas).toBe(1)
    expect(m.diario.find((x) => x.tipo === 'guardia')?.detalle).toBe('arma (al ocultar la página)')
    // Volver a la app la suelta (con la app delante iOS no suspende la página).
    m.verse(true)
    expect(g.activa).toBe(false)
    // Una pausa de hace más de 2 min: abrir la app un momento y salir no la arma.
    m.avanzarReloj(3 * 60_000)
    m.verse(false)
    expect(g.armadas).toBe(1)
  })

  it('la pausa que manda otra pestaña (una sola voz) o el sistema no la arma', async () => {
    const g = guardiaFalsa()
    const m = montar(conGuardia(g))
    await sonando(m)
    m.verse(false)
    m.motor.pausar({ otraVoz: true })
    expect(g.armadas).toBe(0)
    m.motor.reproducir()
    m.avanzarReloj(5_000)
    m.el.pause() // la hace iOS (llamada)
    expect(m.tipos()).toContain('pausa-sistema')
    expect(g.armadas).toBe(0)
  })

  it(`tiene tope: a los ${GUARDIA_MS / 60_000} min se suelta sola (el teléfono puede dormir)`, async () => {
    const g = guardiaFalsa()
    const m = montar(conGuardia(g))
    await sonando(m)
    jest.useFakeTimers()
    m.verse(false)
    m.motor.pausar()
    expect(g.activa).toBe(true)
    jest.advanceTimersByTime(GUARDIA_MS - 1)
    expect(g.activa).toBe(true)
    jest.advanceTimersByTime(1)
    expect(g.activa).toBe(false)
    expect(m.diario.filter((x) => x.tipo === 'guardia').pop()?.detalle).toBe('suelta: tope de 10 min')
  })

  it('si el sistema la para (otra app suena) se anota; cerrar el libro la suelta', async () => {
    const g = guardiaFalsa()
    const m = montar(conGuardia(g))
    await sonando(m)
    m.verse(false)
    m.motor.pausar()
    g.activa = false
    g.alPerderse?.('interrumpida por el sistema')
    expect(m.diario.filter((x) => x.tipo === 'guardia').pop()?.detalle).toBe('se pierde: interrumpida por el sistema')
    g.activa = true
    m.motor.detener({ servidor: false })
    expect(g.activa).toBe(false)
  })

  it('sin guardia (fuera del iPhone) todo sigue como antes', async () => {
    const m = montar()
    await sonando(m)
    m.verse(false)
    m.motor.pausar()
    m.motor.reproducir()
    expect(m.el.paused).toBe(false)
    expect(m.tipos()).not.toContain('guardia')
  })
})

describe('0.5.2 · pausas «sin razón aparente»', () => {
  it('un «pause» tardío con la voz ya sonando otra vez no deja la app «en pausa»', async () => {
    const m = montar()
    await sonando(m)
    m.el.emitir('pause') // llega después del play() del cambio de fuente
    expect(m.motor.obtener().fase).toBe('reproduciendo')
    expect(m.tipos()).not.toContain('pausa-sistema')
  })

  it('la pausa del propio cambio de fuente, queriendo sonar, no se queda en pausa: vuelve a sonar sola', async () => {
    const m = montar()
    m.motor.abrir(libro(), { capitulo: 0, vozId: 'v', velocidad: 1 })
    await esperar()
    m.el.pause() // el navegador para al recargar la fuente, justo después del ▶
    expect(m.motor.obtener().fase).toBe('cargando')
    expect(m.tipos()).toContain('pausa-cambio')
    await esperar()
    expect(m.el.paused).toBe(false)
    expect(m.motor.obtener().fase).toBe('reproduciendo')
    expect(m.tipos()).not.toContain('pausa-sistema')
  })

  it('con la sesión de audio interrumpida (llamada, otra app) no hay atasco ni error, por mucho que dure', async () => {
    const sesion = { estado: 'interrupted' as string | null }
    const m = montar({ estadoSesionAudio: () => sesion.estado })
    await sonando(m)
    m.motor.vigilar()
    const cargas = m.el.cargas
    for (let i = 0; i < MAX_RECUPERACIONES + 3; i++) {
      m.avanzarReloj(ATASCO_MS)
      m.motor.vigilar()
    }
    expect(m.tipos()).not.toContain('atasco')
    expect(m.tipos().filter((t) => t === 'interrupcion')).toHaveLength(1)
    expect(m.el.cargas).toBe(cargas)
    expect(m.motor.obtener().fase).toBe('reproduciendo')
    // Acaba la interrupción pero sigue quieta: el vigilante de siempre.
    sesion.estado = 'active'
    m.avanzarReloj(ATASCO_MS)
    m.motor.vigilar()
    expect(m.tipos()).toContain('atasco')
  })

  it('con la página oculta y el <audio> con datos, no se recarga ni se rinde (no se para la voz); al verse, sí', async () => {
    const m = montar()
    await sonando(m)
    m.verse(false)
    m.motor.vigilar()
    const cargas = m.el.cargas
    for (let i = 0; i < MAX_RECUPERACIONES + 3; i++) {
      m.avanzarReloj(ATASCO_MS)
      m.motor.vigilar()
    }
    expect(m.el.cargas).toBe(cargas)
    expect(m.motor.obtener().fase).toBe('reproduciendo')
    expect(m.el.paused).toBe(false)
    expect(m.diario.filter((x) => x.tipo === 'atasco').map((x) => x.detalle?.slice(0, 26))).toEqual([
      'oculta: se espera a volver',
    ])
    // Al verse la página, el vigilante de siempre con sus 3 intentos enteros: a los 8 s, primera recuperación.
    m.verse(true)
    m.avanzarReloj(ATASCO_MS)
    m.motor.vigilar()
    expect(m.el.cargas).toBe(cargas + 1)
    expect(m.diario.filter((x) => x.tipo === 'atasco').pop()?.detalle).toMatch(/^1\/3/)
  })

  it('con la página a la vista sigue todo igual: tras 3 recuperaciones, error con «Reintentar»', async () => {
    const m = montar()
    await sonando(m)
    m.motor.vigilar()
    for (let i = 0; i <= MAX_RECUPERACIONES; i++) {
      m.avanzarReloj(ATASCO_MS)
      m.motor.vigilar()
    }
    expect(m.motor.obtener().mensaje).toBe(TEXTOS_VOZ.atascada)
  })
})

/** Una cinta de mentira (iPhone) cuyo salto (irA) se aplica después, como la de verdad (añade el trozo y luego mueve). */
function cintaLenta(el0: AudioFalso) {
  const saltos: (() => void)[] = []
  const cinta = {
    actual: null as null | { clave: string; inicio: number; fin: number },
    get puesta() {
      return el0.src === 'blob:cinta'
    },
    siguienteDe: () => null,
    tiempo() {
      return this.actual ? el0.currentTime - this.actual.inicio : 0
    },
    async cargar(url: string, t: number) {
      el0.src = 'blob:cinta'
      this.actual = { clave: url, inicio: 0, fin: 100 }
      el0.currentTime = t
      return this.actual
    },
    encolar: async () => null,
    olvidarSiguientes() {},
    avanzar: () => null,
    irA(t: number) {
      saltos.push(() => {
        el0.currentTime = t
      })
    },
    bomba() {},
    soltar() {
      this.actual = null
      el0.src = ''
    },
  }
  return { cinta, aplicarSaltos: () => saltos.splice(0).forEach((f) => f()) }
}

describe('0.5.2 · terminar el libro', () => {
  const unCapitulo = () => ({ ...libro(), capitulos: caps(1) })

  it('al acabar el último capítulo se avisa para marcarlo leído (una vez); al acabar uno intermedio, no', async () => {
    const alTerminarLibro = jest.fn()
    const m = montar({ alTerminarLibro })
    m.motor.abrir(libro(), { capitulo: 1, posicion: 99, vozId: 'v', velocidad: 1 })
    await esperar()
    m.el.emitir('ended')
    await esperar()
    expect(alTerminarLibro).not.toHaveBeenCalled()
    expect(m.motor.obtener().capitulo).toBe(2)
    m.el.currentTime = 99.9
    m.el.emitir('ended')
    expect(alTerminarLibro).toHaveBeenCalledTimes(1)
    expect(alTerminarLibro).toHaveBeenCalledWith('e1')
    expect(m.motor.obtener().finDelLibro).toBe(true)
  })

  it('con el temporizador «al final del capítulo» en el ÚLTIMO capítulo, el libro se terminó igual: se marca', async () => {
    const alTerminarLibro = jest.fn()
    const m = montar({ alTerminarLibro })
    m.motor.abrir(unCapitulo(), { capitulo: 0, posicion: 99, vozId: 'v', velocidad: 1 })
    await esperar()
    m.motor.setTemporizador('capitulo')
    m.el.emitir('ended')
    expect(m.motor.obtener().fase).toBe('pausado')
    expect(alTerminarLibro).toHaveBeenCalledWith('e1')
    // En un capítulo intermedio, el temporizador para sin marcar nada.
    const otro = jest.fn()
    const m2 = montar({ alTerminarLibro: otro })
    m2.motor.abrir(libro(), { capitulo: 0, posicion: 99, vozId: 'v', velocidad: 1 })
    await esperar()
    m2.motor.setTemporizador('capitulo')
    m2.el.emitir('ended')
    expect(otro).not.toHaveBeenCalled()
  })

  it('con la cinta (iPhone), ▶ tras «Has terminado el libro» vuelve al principio y NO da otra vez «fin del libro»', async () => {
    const el0 = new AudioFalso()
    const { cinta, aplicarSaltos } = cintaLenta(el0)
    const alTerminarLibro = jest.fn()
    const m = montar({
      crearAudio: () => el0 as unknown as HTMLAudioElement,
      cinta: () => cinta as never,
      alTerminarLibro,
    })
    m.motor.abrir(unCapitulo(), { capitulo: 0, posicion: 99, vozId: 'v', velocidad: 1 })
    await esperar()
    el0.currentTime = 99.95
    el0.emitir('waiting') // en la cinta no hay 'ended': se queda sin datos al final
    expect(m.tipos().filter((t) => t === 'fin-libro')).toHaveLength(1)
    expect(m.motor.obtener().finDelLibro).toBe(true)
    m.avanzarReloj(5_000)
    m.motor.reproducir()
    el0.emitir('waiting') // el <audio> aún está al final: el salto no se ha aplicado
    expect(m.tipos().filter((t) => t === 'fin-libro')).toHaveLength(1)
    aplicarSaltos()
    el0.emitir('timeupdate')
    expect(m.motor.obtener().posicion).toBe(0)
    expect(m.motor.obtener().fase).toBe('reproduciendo')
    expect(alTerminarLibro).toHaveBeenCalledTimes(1)
  })
})
