/*
 * EL REPRODUCTOR BLINDADO (0.5.0, contrato C13) Y SU DIARIO (C9): vigilante de atascos,
 * pausa del sistema frente a la del usuario, cambio de capítulo por todas las vías,
 * Media Session al día con artwork del propio origen, y lo que se anota en el diario.
 * Con un <audio> de mentira y un reloj propio (el vigilante se llama a mano: `vigilar()`).
 *
 * 0.5.2 (al final): la pausa con la pantalla bloqueada del iPhone (guardia), las pausas «sin razón» (la del cambio
 * de fuente, la sesión de audio interrumpida, el atasco con la página oculta), el ▶ tras terminar el libro con la
 * cinta y el libro que se marca como leído al terminarlo escuchando.
 */
import type { CapituloResumen, EstadoAudioDTO, ResultDTO, TiemposCapitulo } from '@tipos'
import type { DatosDiario } from '@utils/diario'
import { GUARDIA_MS, type GuardiaPausa } from '@utils/guardiaPausa'
import {
  ATASCO_MS,
  DependenciasMotor,
  INTERRUPCION_A_LA_VEZ_MS,
  LatidoVoz,
  MAX_RECUPERACIONES,
  MotorAudio,
  PAUSA_REPETIDA_MS,
  REANUDAR_TRAS_INTERRUPCION_MS,
  TEXTOS_VOZ,
} from '@utils/motorAudio'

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

/**
 * Una cinta de mentira (iPhone). Con `saltoLento`, el salto (irA) se aplica después, como la de verdad (añade el
 * trozo y luego mueve el <audio>).
 */
function cintaDeMentira(el0: AudioFalso, o: { saltoLento?: boolean } = {}) {
  const cargas: [string, number][] = []
  const contar = { soltadas: 0 }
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
      cargas.push([url, t])
      el0.src = 'blob:cinta'
      this.actual = { clave: url, inicio: 0, fin: 100 }
      el0.currentTime = t
      return this.actual
    },
    encolar: async () => null,
    olvidarSiguientes() {},
    avanzar: () => null,
    irA(t: number) {
      const mover = () => {
        el0.currentTime = t
      }
      if (o.saltoLento) saltos.push(mover)
      else mover()
    },
    bomba() {},
    soltar() {
      contar.soltadas++
      this.actual = null
      el0.src = ''
    },
  }
  return { cinta, cargas, contar, aplicarSaltos: () => saltos.splice(0).forEach((f) => f()) }
}

beforeEach(() => {
  jest.spyOn(console, 'error').mockImplementation(() => {})
  jest.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => jest.restoreAllMocks())

describe('C13 · vigilante de atascos', () => {
  it('8 s sin avanzar queriendo sonar: anota «atasco» y recarga en la MISMA posición; al avanzar, «recuperado»', async () => {
    const m = montar()
    await sonando(m, 30)
    m.motor.vigilar() // línea de base
    m.avanzarReloj(ATASCO_MS - 1)
    m.motor.vigilar()
    expect(m.tipos()).not.toContain('atasco')
    const cargasAntes = m.el.cargas
    m.avanzarReloj(1)
    m.motor.vigilar()
    expect(m.tipos()).toContain('atasco')
    expect(m.diario.find((x) => x.tipo === 'atasco')?.detalle).toMatch(/^1\/3 8 s sin avanzar rs=4/)
    expect(m.el.cargas).toBe(cargasAntes + 1)
    expect(m.el.currentTime).toBe(30)
    expect(m.motor.obtener().fase).toBe('reproduciendo')
    m.el.currentTime = 33
    m.motor.vigilar()
    expect(m.tipos()).toContain('atasco-recuperado')
  })

  it(`tras ${MAX_RECUPERACIONES} recuperaciones sin éxito: error visible con «Reintentar», y ▶ vuelve a pedirlo`, async () => {
    const m = montar()
    await sonando(m, 30)
    m.motor.vigilar()
    for (let i = 0; i < MAX_RECUPERACIONES; i++) {
      m.avanzarReloj(ATASCO_MS)
      m.motor.vigilar()
      expect(m.motor.obtener().fase).toBe('reproduciendo')
    }
    m.avanzarReloj(ATASCO_MS)
    m.motor.vigilar()
    const e = m.motor.obtener()
    expect([e.fase, e.tipoError, e.mensaje]).toEqual(['error', 'audio', TEXTOS_VOZ.atascada])
    expect(m.tipos().filter((t) => t === 'atasco')).toHaveLength(MAX_RECUPERACIONES + 1)
    expect(m.el.paused).toBe(true)
    const pedir = m.deps.pedirEstado as jest.Mock
    const antes = pedir.mock.calls.length
    m.motor.reproducir()
    await esperar()
    expect(pedir.mock.calls.length).toBe(antes + 1)
    expect(m.motor.obtener().fase).toBe('reproduciendo')
    expect(m.el.currentTime).toBe(30)
  })

  it('H08 · con la red lenta (esperando datos que SÍ llegan) no es atasco ni se recarga; si dejan de llegar, sí', async () => {
    const m = montar()
    await sonando(m, 30)
    let bajado = 31
    const el = m.el as unknown as { readyState: number; networkState: number; buffered: unknown }
    el.readyState = 2 // sin datos para seguir
    el.networkState = 2 // bajando
    el.buffered = { length: 1, end: () => bajado }
    m.motor.vigilar()
    const cargas = m.el.cargas
    for (let i = 0; i < 4; i++) {
      bajado += 1
      m.avanzarReloj(ATASCO_MS)
      m.motor.vigilar()
    }
    expect(m.tipos()).not.toContain('atasco')
    expect(m.el.cargas).toBe(cargas)
    // Dejan de llegar datos: a los 8 s es un atasco como siempre.
    m.avanzarReloj(ATASCO_MS)
    m.motor.vigilar()
    expect(m.tipos()).toContain('atasco')
  })

  it('en pausa del usuario no hay atasco por mucho que pase el tiempo', async () => {
    const m = montar()
    await sonando(m)
    m.motor.pausar()
    m.motor.vigilar()
    m.avanzarReloj(60_000)
    m.motor.vigilar()
    expect(m.tipos()).not.toContain('atasco')
  })

  it('quieto justo al final del capítulo sin «ended» (iOS suspendido): pasa al siguiente y suena', async () => {
    const m = montar()
    await sonando(m, 99.8)
    m.motor.vigilar()
    m.avanzarReloj(ATASCO_MS)
    m.motor.vigilar()
    await esperar()
    expect(m.motor.obtener().capitulo).toBe(1)
    expect(m.el.src).toBe('/a/cap-1.m4a')
    expect(m.motor.obtener().fase).toBe('reproduciendo')
  })

  it('con la cinta, el atasco la rehace en la misma posición', async () => {
    const el0 = new AudioFalso()
    const { cinta, cargas, contar } = cintaDeMentira(el0)
    const m = montar({ crearAudio: () => el0 as unknown as HTMLAudioElement, cinta: () => cinta as never })
    m.motor.abrir(libro(), { capitulo: 0, posicion: 40, vozId: 'v', velocidad: 1 })
    await esperar()
    expect(m.motor.obtener().fase).toBe('reproduciendo')
    m.avanzarReloj(2_000)
    m.motor.vigilar()
    m.avanzarReloj(ATASCO_MS)
    m.motor.vigilar()
    await esperar()
    expect(contar.soltadas).toBe(1)
    expect(cargas).toEqual([
      ['/a/cap-0.m4a', 40],
      ['/a/cap-0.m4a', 40],
    ])
    expect(m.diario.find((x) => x.tipo === 'atasco')?.cinta).toBe(true)
  })

  it('una espera larga del <audio> (waiting > 3 s) va al diario; una corta, no', async () => {
    const m = montar()
    await sonando(m)
    m.el.emitir('waiting')
    m.avanzarReloj(1_000)
    m.el.emitir('playing')
    expect(m.tipos()).not.toContain('espera-larga')
    m.el.emitir('stalled')
    m.el.emitir('suspend')
    m.avanzarReloj(4_200)
    m.el.emitir('playing')
    expect(m.diario.find((x) => x.tipo === 'espera-larga')?.detalle).toBe('stalled+suspend 4.2 s')
  })
})

describe('C13 · pausa del sistema frente a pausa del usuario', () => {
  it('una pausa que no pidió el usuario (llamada, Siri) es «pausa-sistema» y al volver la página se reanuda sola', async () => {
    const m = montar()
    await sonando(m)
    m.el.pause() // la hace iOS, no el motor
    expect(m.tipos()).toContain('pausa-sistema')
    expect(m.motor.obtener().fase).toBe('pausado')
    m.verse(false)
    expect(m.el.paused).toBe(true)
    m.verse(true)
    expect(m.el.paused).toBe(false)
    expect(m.motor.obtener().fase).toBe('reproduciendo')
    expect(m.tipos()).toEqual(expect.arrayContaining(['oculta', 'visible', 'reanuda']))
  })

  it('H24 · volver a la página (visibilitychange y focus a la vez) anota «visible» una sola vez', async () => {
    const m = montar()
    await sonando(m)
    m.verse(false)
    m.verse(true)
    m.verse(true)
    expect(m.tipos().filter((t) => t === 'visible')).toHaveLength(1)
    expect(m.tipos().filter((t) => t === 'oculta')).toHaveLength(1)
  })

  it('una pausa del sistema de hace más de 15 min no se reanuda sola (auriculares fuera, teléfono en la mesa)', async () => {
    const m = montar()
    await sonando(m)
    m.el.pause()
    m.avanzarReloj(16 * 60_000)
    m.verse(true)
    expect(m.el.paused).toBe(true)
    // ▶ sigue funcionando como siempre.
    m.motor.reproducir()
    expect(m.el.paused).toBe(false)
  })

  it('la pausa del usuario NO se reanuda al volver', async () => {
    const m = montar()
    await sonando(m)
    m.motor.pausar()
    expect(m.tipos()).toContain('pausa-usuario')
    expect(m.tipos()).not.toContain('pausa-sistema')
    m.verse(true)
    expect(m.el.paused).toBe(true)
    expect(m.motor.obtener().fase).toBe('pausado')
  })

  it('la pausa del final del archivo (antes de «ended») y la de recargar la fuente no son del sistema', async () => {
    const m = montar()
    await sonando(m)
    m.el.ended = true
    m.el.pause()
    expect(m.tipos()).not.toContain('pausa-sistema')
    const m2 = montar()
    m2.motor.abrir(libro(), { capitulo: 0, vozId: 'v', velocidad: 1 })
    await esperar()
    m2.el.pause() // en el mismo instante del cambio de src
    expect(m2.tipos()).not.toContain('pausa-sistema')
  })

  it('tras una pausa del sistema, el ▶ de la pantalla de bloqueo suena', async () => {
    const ms = conMediaSession()
    try {
      const m = montar()
      await sonando(m)
      m.el.pause()
      ms.acciones.play?.()
      expect(m.el.paused).toBe(false)
      expect(m.motor.obtener().fase).toBe('reproduciendo')
    } finally {
      ms.restaurar()
    }
  })
})

describe('C13 · cambio de capítulo por todas las vías deja sonando el capítulo correcto', () => {
  const sonandoCap = (m: ReturnType<typeof montar>, cap: number) => {
    const e = m.motor.obtener()
    expect([e.capitulo, e.fase, m.el.src, m.el.paused]).toEqual([cap, 'reproduciendo', `/a/cap-${cap}.m4a`, false])
  }

  it('botón «siguiente»', async () => {
    const m = montar()
    await sonando(m)
    m.motor.capituloSiguiente()
    await esperar()
    sonandoCap(m, 1)
    expect(m.diario.filter((x) => x.tipo === 'cambio-capitulo').pop()?.detalle).toBe('0→1 via boton sonar=true')
  })

  it('hoja de capítulos', async () => {
    const m = montar()
    await sonando(m)
    m.motor.irACapitulo(2)
    await esperar()
    sonandoCap(m, 2)
    expect(m.diario.filter((x) => x.tipo === 'cambio-capitulo').pop()?.detalle).toContain('via hoja')
  })

  it('fin de capítulo', async () => {
    const m = montar()
    await sonando(m)
    m.el.emitir('ended')
    await esperar()
    sonandoCap(m, 1)
    expect(m.tipos()).toContain('fin-capitulo')
    expect(m.diario.filter((x) => x.tipo === 'cambio-capitulo').pop()?.detalle).toContain('via fin')
  })

  it('Media Session: siguiente, anterior y seekto', async () => {
    const ms = conMediaSession()
    try {
      const m = montar()
      await sonando(m)
      ms.acciones.nexttrack?.()
      await esperar()
      sonandoCap(m, 1)
      expect(m.diario.filter((x) => x.tipo === 'cambio-capitulo').pop()?.detalle).toContain('via media-session')
      ms.acciones.previoustrack?.() // al principio del capítulo: el anterior
      await esperar()
      sonandoCap(m, 0)
      ms.acciones.seekto?.({ seekTime: 42 })
      expect(m.el.currentTime).toBe(42)
      expect(ms.posiciones[ms.posiciones.length - 1]).toEqual({ duration: 100, playbackRate: 1, position: 42 })
      ms.acciones.seekto?.({ seekTime: Number.NaN })
      expect(m.el.currentTime).toBe(42)
    } finally {
      ms.restaurar()
    }
  })

  it('H09 · en el primer capítulo CON VOZ, «anterior» vuelve al principio y no pide uno apartado de la voz', async () => {
    const m = montar()
    const conPortadilla = { ...libro(), capitulos: caps().map((c) => (c.indice === 0 ? { ...c, enVoz: false } : c)) }
    m.motor.abrir(conPortadilla, { capitulo: 1, posicion: 3, vozId: 'v', velocidad: 1 })
    await esperar()
    m.el.currentTime = 3
    m.el.emitir('timeupdate')
    m.avanzarReloj(2_000)
    const pedidos = (m.deps.pedirEstado as jest.Mock).mock.calls.length
    m.motor.capituloAnterior()
    await esperar()
    expect(m.motor.obtener().capitulo).toBe(1)
    expect(m.el.currentTime).toBe(0)
    expect((m.deps.pedirEstado as jest.Mock).mock.calls.slice(pedidos).map((c) => c[0].capitulo)).not.toContain(0)
  })

  it('dos cambios seguidos antes de que conteste el servidor: suena el ÚLTIMO pedido', async () => {
    const pendientes: { cap: number; r: (v: ResultDTO<EstadoAudioDTO>) => void }[] = []
    const m = montar({
      pedirEstado: jest.fn(
        (d) =>
          new Promise<ResultDTO<EstadoAudioDTO>>((r) => {
            if (d.capitulo === 0) r(listo(0))
            else pendientes.push({ cap: d.capitulo, r })
          }),
      ),
    })
    await sonando(m)
    m.motor.irACapitulo(1)
    m.motor.irACapitulo(2)
    // Contesta primero el 2 y luego, tarde, el 1: no debe pisarlo.
    pendientes.find((p) => p.cap === 2)?.r(listo(2))
    await esperar()
    pendientes.find((p) => p.cap === 1)?.r(listo(1))
    await esperar()
    sonandoCap(m, 2)
  })

  it('QA 0.5.0 (fallo A): tras un error de carga del audio, «Reintentar» vuelve a pedir la MISMA URL y suena', async () => {
    const m = montar()
    await sonando(m, 12)
    const src = m.el.src
    m.el.error = { code: 4, message: 'MEDIA_ERR_SRC_NOT_SUPPORTED' }
    m.el.networkState = 3
    m.el.emitir('error')
    expect(m.motor.obtener().tipoError).toBe('audio')
    const cargas = m.el.cargas
    m.motor.reproducir()
    await esperar()
    expect(m.el.src).toBe(src)
    expect(m.el.cargas).toBeGreaterThan(cargas)
    expect(m.el.error).toBeNull()
    expect(m.motor.obtener().fase).toBe('reproduciendo')
  })

  it('con el audio roto (error de audio), «siguiente» va al siguiente en vez de repetir el que falla', async () => {
    const m = montar()
    await sonando(m)
    m.el.error = { code: 4, message: 'MEDIA_ERR_SRC_NOT_SUPPORTED' }
    m.el.emitir('error')
    expect(m.motor.obtener().tipoError).toBe('audio')
    expect(m.diario.find((x) => x.tipo === 'error-audio')?.detalle).toMatch(/^media 4 MEDIA_ERR_SRC_NOT_SUPPORTED/)
    m.motor.capituloSiguiente()
    await esperar()
    sonandoCap(m, 1)
  })

  it('tras una pausa del sistema, «siguiente» desde el centro de control sigue sonando en el nuevo', async () => {
    const ms = conMediaSession()
    try {
      const m = montar()
      await sonando(m)
      m.el.pause()
      ms.acciones.nexttrack?.()
      await esperar()
      sonandoCap(m, 1)
    } finally {
      ms.restaurar()
    }
  })
})

describe('C13 · Media Session al día y artwork del propio origen', () => {
  it('setPositionState con la duración, la posición y la velocidad; se limpia al cambiar de capítulo', async () => {
    const ms = conMediaSession()
    try {
      const m = montar()
      await sonando(m, 30)
      expect(ms.posiciones[ms.posiciones.length - 1]).toEqual({ duration: 100, playbackRate: 1, position: 30 })
      m.motor.setVelocidad(1.5)
      expect(ms.posiciones[ms.posiciones.length - 1]).toEqual({ duration: 100, playbackRate: 1.5, position: 30 })
      const n = ms.posiciones.length
      m.motor.irACapitulo(1)
      // Mientras llega el capítulo nuevo (sin duración), la barra del anterior se quita.
      expect(ms.posiciones.slice(n)).toContain(undefined)
      await esperar()
      expect(ms.posiciones[ms.posiciones.length - 1]).toMatchObject({ duration: 100, position: 0 })
    } finally {
      ms.restaurar()
    }
  })

  it('la portada de la API se sirve por el service worker desde el origen de la web; sin él, el icono', async () => {
    const api = 'https://casa.ejemplo:7051/BIBLIOTECA-SERVICE/biblioteca/v1/archivos/a1/portada.jpg?t=tok'
    const m = montar()
    m.motor.abrir(libro(api), { capitulo: 0, vozId: 'v', velocidad: 1, reproducir: false })
    const art = m.motor.artwork()
    expect(art[0].src).toBe(`https://web.casa:7050/__bah/portada?u=${encodeURIComponent(api)}`)
    expect(art.every((a) => a.src.startsWith('https://web.casa:7050/'))).toBe(true)
    const sinSw = montar({ conServiceWorker: () => false })
    sinSw.motor.abrir(libro(api), { capitulo: 0, vozId: 'v', velocidad: 1, reproducir: false })
    expect(sinSw.motor.artwork()).toEqual([
      { src: 'https://web.casa:7050/iconos/icono-512.png', sizes: '512x512', type: 'image/png' },
    ])
    const relativa = montar()
    relativa.motor.abrir(libro('/demo/libros/x/portada.svg'), { capitulo: 0, vozId: 'v', velocidad: 1 })
    expect(relativa.motor.artwork()[0]).toEqual({
      src: 'https://web.casa:7050/demo/libros/x/portada.svg',
      sizes: '600x900',
      type: 'image/svg+xml',
    })
  })
})

describe('C9 · lo que el motor anota en el diario', () => {
  it('inicio, fin de capítulo y fin del libro, con libro, capítulo y posición', async () => {
    const m = montar()
    m.motor.abrir(libro(), { capitulo: 2, posicion: 12, vozId: 'v', velocidad: 1.5 })
    await esperar()
    expect(m.diario[0]).toMatchObject({ tipo: 'inicio', ejemplarId: 'e1', capitulo: 2, posicion: 12 })
    m.el.currentTime = 99.9
    m.el.emitir('ended')
    expect(m.tipos()).toEqual(expect.arrayContaining(['fin-capitulo', 'fin-libro']))
  })

  it('sin red: «error-red» una sola vez por racha (no en cada reintento)', async () => {
    let red = false
    const m = montar({
      pedirEstado: jest.fn(async (d) => {
        if (!red) throw new Error('Network Error')
        return listo(d.capitulo)
      }),
    })
    m.motor.abrir(libro(), { capitulo: 0, vozId: 'v', velocidad: 1 })
    await esperar()
    m.motor.reintentar()
    await esperar()
    m.motor.reintentar()
    await esperar()
    expect(m.tipos().filter((t) => t === 'error-red')).toHaveLength(1)
    red = true
    m.motor.reintentar()
    await esperar()
    expect(m.motor.obtener().fase).toBe('reproduciendo')
  })

  it('un capítulo LISTO sin red es «sin-conexion-uso» (lo sirvió la copia del dispositivo)', async () => {
    const m = montar({ red: { hay: false } })
    m.motor.abrir(libro(), { capitulo: 1, vozId: 'v', velocidad: 1 })
    await esperar()
    expect(m.diario.find((x) => x.tipo === 'sin-conexion-uso')).toMatchObject({ capitulo: 1 })
    expect(m.motor.obtener().fase).toBe('reproduciendo')
  })

  it('un diario que revienta no para la voz', async () => {
    const m = montar({
      diario: () => {
        throw new Error('diario roto')
      },
    })
    await sonando(m)
    m.el.pause()
    m.verse(true)
    m.motor.capituloSiguiente()
    await esperar()
    expect(m.motor.obtener().capitulo).toBe(1)
    expect(m.el.paused).toBe(false)
  })

  it('sin red, el latido «al salir» va por la vía normal (que lo deja en la cola sin red)', async () => {
    const m = montar({ red: { hay: false } })
    await sonando(m)
    for (let i = 0; i < 20; i++) {
      m.avanzarReloj(250)
      m.el.currentTime += 0.25
      m.el.emitir('timeupdate')
    }
    m.motor.latir(false, true)
    await esperar()
    expect(m.latidos.pop()?.alSalir).toBe(false)
    m.red.hay = true
    for (let i = 0; i < 20; i++) {
      m.avanzarReloj(250)
      m.el.currentTime += 0.25
      m.el.emitir('timeupdate')
    }
    m.motor.latir(false, true)
    await esperar()
    expect(m.latidos.pop()?.alSalir).toBe(true)
  })
})

describe('Auditoría 2026-12-05 · el progreso que se guarda', () => {
  it('H19 · si el servidor tenía un punto más reciente (otro dispositivo), el sello NO dice «Guardado»', async () => {
    const m = montar({
      guardarServidor: async (p) => ({
        correct: true,
        message: 'Ya hay un progreso más reciente',
        errorCode: 0,
        object: { ...p, capitulo: 9, dispositivo: 'PC', actualizadoEn: new Date(2_000_000_000_000).toISOString() },
      }),
    })
    await sonando(m)
    m.motor.guardar(true)
    await esperar()
    expect(m.motor.obtener().guardado?.estado).toBe('otro')
  })

  it('H19 · si lo guardó, «ok» como siempre', async () => {
    const m = montar({ guardarServidor: async (p) => ({ correct: true, message: 'OK', errorCode: 0, object: p }) })
    await sonando(m)
    m.motor.guardar(true)
    await esperar()
    expect(m.motor.obtener().guardado?.estado).toBe('ok')
  })

  it('H20 · al cerrar u ocultar la página, el progreso va por el envío que sobrevive a la página', async () => {
    const alSalir = jest.fn()
    const m = montar({ guardarServidorAlSalir: alSalir })
    await sonando(m)
    const normal = jest.spyOn(m.deps, 'guardarServidor')
    m.motor.guardar(true, true)
    expect(alSalir).toHaveBeenCalledWith(expect.objectContaining({ ejemplarId: 'e1', capitulo: 0, modo: 'VOZ' }))
    expect(normal).not.toHaveBeenCalled()
  })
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

  it('0.5.3: con la guardia sonando, el ⏸ de la pantalla de bloqueo reanuda el libro en UN toque', async () => {
    const ms = conMediaSession()
    try {
      const g = guardiaFalsa()
      const m = montar(conGuardia(g))
      await sonando(m, 30)
      m.verse(false)
      ms.acciones.pause?.()
      expect(g.activa).toBe(true)
      m.avanzarReloj(60_000)
      // iOS ve sonar la guardia y manda «pause», no «play».
      ms.acciones.pause?.()
      expect(g.activa).toBe(false)
      expect(m.el.paused).toBe(false)
      expect(m.el.currentTime).toBe(30)
      expect(m.motor.obtener().fase).toBe('reproduciendo')
      expect(m.diario.filter((x) => x.tipo === 'guardia').map((x) => x.detalle)).toEqual([
        'arma (pausa con la página oculta)',
        '⏸ con la guardia: se toma como ▶',
        'suelta: reanuda',
      ])
      // Y el siguiente ⏸, con el libro sonando, vuelve a pausar.
      ms.acciones.pause?.()
      expect(m.motor.obtener().fase).toBe('pausado')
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
    try {
      m.verse(false)
      m.motor.pausar()
      expect(g.activa).toBe(true)
      jest.advanceTimersByTime(GUARDIA_MS - 1)
      expect(g.activa).toBe(true)
      jest.advanceTimersByTime(1)
      expect(g.activa).toBe(false)
      expect(m.diario.filter((x) => x.tipo === 'guardia').pop()?.detalle).toBe('suelta: tope de 10 min')
    } finally {
      jest.useRealTimers()
    }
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
    const { cinta, aplicarSaltos } = cintaDeMentira(el0, { saltoLento: true })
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

describe('0.7.1 · «siguiente» de los audífonos puede guardar la frase', () => {
  const capituloSonando = (m: ReturnType<typeof montar>) => {
    const e = m.motor.obtener()
    return [e.capitulo, e.fase, m.el.src, m.el.paused]
  }
  it('sin acción propia (ajuste apagado) pasa de capítulo como siempre y registra los mismos botones', async () => {
    const ms = conMediaSession()
    try {
      const m = montar()
      m.motor.ponerAccionSiguiente(null)
      await sonando(m)
      expect(Object.keys(ms.acciones).sort()).toEqual(
        ['nexttrack', 'pause', 'play', 'previoustrack', 'seekbackward', 'seekforward', 'seekto'].sort(),
      )
      ms.acciones.nexttrack?.()
      await esperar()
      expect(capituloSonando(m)).toEqual([1, 'reproduciendo', '/a/cap-1.m4a', false])
    } finally {
      ms.restaurar()
    }
  })

  it('con la acción puesta, «siguiente» la llama, no cambia de capítulo ni pausa, y los botones son los mismos', async () => {
    const ms = conMediaSession()
    try {
      const m = montar()
      const guardar = jest.fn()
      m.motor.ponerAccionSiguiente(guardar)
      await sonando(m)
      const botones = Object.keys(ms.acciones).sort()
      const cambios = m.tipos().filter((x) => x === 'cambio-capitulo').length
      ms.acciones.nexttrack?.()
      await esperar()
      expect(guardar).toHaveBeenCalledTimes(1)
      expect(m.motor.obtener().capitulo).toBe(0)
      expect(m.motor.obtener().fase).toBe('reproduciendo')
      expect(m.tipos().filter((x) => x === 'cambio-capitulo')).toHaveLength(cambios)
      expect(capituloSonando(m)).toEqual([0, 'reproduciendo', '/a/cap-0.m4a', false])
      expect(Object.keys(ms.acciones).sort()).toEqual(botones)
      // Al quitarla (se apaga el ajuste), vuelve a pasar de capítulo.
      m.motor.ponerAccionSiguiente(null)
      ms.acciones.nexttrack?.()
      await esperar()
      expect(capituloSonando(m)).toEqual([1, 'reproduciendo', '/a/cap-1.m4a', false])
    } finally {
      ms.restaurar()
    }
  })

  it('el aviso en la pantalla bloqueada cambia el título unos segundos y vuelve al capítulo', async () => {
    const ms = conMediaSession()
    try {
      const m = montar()
      await sonando(m)
      const antes = ms.metadatos[ms.metadatos.length - 1].title
      m.motor.avisoEnPantallaBloqueada('✓ Frase guardada', 30)
      expect(ms.metadatos[ms.metadatos.length - 1].title).toBe('✓ Frase guardada')
      expect(m.el.paused).toBe(false)
      await new Promise((r) => setTimeout(r, 60))
      expect(ms.metadatos[ms.metadatos.length - 1].title).toBe(antes)
    } finally {
      ms.restaurar()
    }
  })

  it('sin libro abierto el aviso no hace nada', () => {
    const ms = conMediaSession()
    try {
      const m = montar()
      m.motor.avisoEnPantallaBloqueada('✓ Frase guardada')
      expect(ms.metadatos).toHaveLength(0)
    } finally {
      ms.restaurar()
    }
  })
})

describe('0.7.2 · las pausas «sin razón» del iPhone (diario del 12-14 y el 12-15)', () => {
  /** Una sesión de audio de mentira (navigator.audioSession): su estado y su 'statechange'. */
  const sesionDeMentira = () => {
    const s = { estado: 'active' as string | null, oyente: null as ((e: string | null) => void) | null }
    return {
      s,
      deps: {
        estadoSesionAudio: () => s.estado,
        alCambiarSesionAudio: (fn: (e: string | null) => void) => {
          s.oyente = fn
          return () => {}
        },
      },
      cambiar: (e: string) => {
        s.estado = e
        s.oyente?.(e)
      },
    }
  }
  /** El sistema para el <audio> sin que nadie lo pida (lo que el diario anota como «pausa-sistema»). */
  const elSistemaPara = (m: ReturnType<typeof montar>) => m.el.pause()

  it('dos ⏸ seguidos (el mismo toque repetido) dejan el libro en pausa: el segundo no se toma como ▶', async () => {
    const ms = conMediaSession()
    try {
      const g = guardiaFalsa()
      const m = montar(conGuardia(g))
      await sonando(m, 30)
      m.verse(false)
      ms.acciones.pause?.()
      m.avanzarReloj(300)
      ms.acciones.pause?.() // el diario: «arma», «pausa-usuario» y «⏸ con la guardia: se toma como ▶» en el mismo segundo
      expect(m.motor.obtener().fase).toBe('pausado')
      expect(m.el.paused).toBe(true)
      expect(g.activa).toBe(true)
      expect(m.diario.filter((x) => x.tipo === 'guardia').map((x) => x.detalle)).toEqual([
        'arma (pausa con la página oculta)',
        '⏸ repetido: se ignora',
      ])
      // Pasado el margen, el ⏸ con la guardia sonando sí es un ▶ (0.5.3).
      m.avanzarReloj(PAUSA_REPETIDA_MS)
      ms.acciones.pause?.()
      expect(m.motor.obtener().fase).toBe('reproduciendo')
    } finally {
      ms.restaurar()
    }
  })

  it('el <audio> se para solo y enseguida llega un ⏸ del sistema: audífonos desconectados, se queda en pausa y lo dice', async () => {
    const ms = conMediaSession()
    try {
      const m = montar()
      await sonando(m, 30)
      m.verse(false)
      m.avanzarReloj(60_000)
      elSistemaPara(m)
      m.avanzarReloj(800)
      ms.acciones.pause?.()
      expect(m.motor.obtener().fase).toBe('pausado')
      expect(m.diario.find((x) => x.tipo === 'pausa-sistema')?.detalle).toMatch(/sesion=n\/d oculta=60s$/)
      expect(m.diario.find((x) => x.tipo === 'causa-pausa')?.detalle).toMatch(/^audífonos o Bluetooth desconectados/)
      // En la pantalla bloqueada, el porqué en el título.
      expect(ms.metadatos[ms.metadatos.length - 1].title).toBe(TEXTOS_VOZ.bloqueoPorRuta)
      // Al volver a la app NO suena sola (sonaría por el altavoz) y se dice por qué.
      m.avanzarReloj(5 * 60_000)
      m.verse(true)
      expect(m.el.paused).toBe(true)
      expect(m.motor.obtener().mensaje).toBe(TEXTOS_VOZ.pausaPorRuta)
      // ▶ lo quita.
      m.motor.reproducir()
      await esperar()
      expect(m.motor.obtener().mensaje).toBeNull()
    } finally {
      ms.restaurar()
    }
  })

  it('una pausa del usuario normal (sin pausa del sistema antes) no se explica como desconexión', async () => {
    const ms = conMediaSession()
    try {
      const m = montar()
      await sonando(m, 30)
      m.verse(false)
      ms.acciones.pause?.()
      m.verse(true)
      expect(m.tipos()).not.toContain('causa-pausa')
      expect(m.motor.obtener().mensaje).toBeNull()
    } finally {
      ms.restaurar()
    }
  })

  it('una interrupción breve (llamada, Siri) se sigue sola al acabar, aunque la pantalla siga bloqueada', async () => {
    const ms = conMediaSession()
    try {
      const ses = sesionDeMentira()
      const m = montar(ses.deps)
      await sonando(m, 30)
      m.verse(false)
      ses.cambiar('interrupted')
      elSistemaPara(m)
      expect(m.diario.find((x) => x.tipo === 'pausa-sistema')?.detalle).toMatch(/sesion=interrupted/)
      expect(m.diario.find((x) => x.tipo === 'causa-pausa')?.detalle).toMatch(/^sesión de audio interrumpida/)
      m.avanzarReloj(40_000)
      ses.cambiar('active')
      await esperar()
      expect(m.el.paused).toBe(false)
      expect(m.motor.obtener().fase).toBe('reproduciendo')
      expect(m.diario.find((x) => x.tipo === 'reanuda')?.detalle).toBe('tras pausa del sistema')
    } finally {
      ms.restaurar()
    }
  })

  it('si la interrupción dura mucho, o el usuario pausó entre tanto, NO se reanuda sola', async () => {
    const ses = sesionDeMentira()
    const m = montar(ses.deps)
    await sonando(m, 30)
    m.verse(false)
    ses.cambiar('interrupted')
    elSistemaPara(m)
    m.avanzarReloj(REANUDAR_TRAS_INTERRUPCION_MS + 1)
    ses.cambiar('active')
    expect(m.el.paused).toBe(true)

    const ses2 = sesionDeMentira()
    const m2 = montar(ses2.deps)
    await sonando(m2, 30)
    m2.verse(false)
    ses2.cambiar('interrupted')
    elSistemaPara(m2)
    m2.motor.pausar()
    ses2.cambiar('active')
    expect(m2.el.paused).toBe(true)
  })

  it('revisión: audífonos fuera y, al minuto, un aviso o Siri: sigue en pausa (no suena por el altavoz)', async () => {
    const ms = conMediaSession()
    try {
      const ses = sesionDeMentira()
      const m = montar(ses.deps)
      await sonando(m, 30)
      m.verse(false)
      elSistemaPara(m)
      m.avanzarReloj(500)
      ms.acciones.pause?.() // ⏸ del sistema justo tras la pausa: audífonos desconectados
      m.avanzarReloj(60_000)
      ses.cambiar('interrupted')
      m.avanzarReloj(5_000)
      ses.cambiar('active')
      await esperar()
      expect(m.el.paused).toBe(true)
      expect(m.diario.filter((x) => x.tipo === 'causa-pausa').map((x) => x.detalle)).toEqual([
        expect.stringMatching(/^audífonos o Bluetooth desconectados/),
      ])
    } finally {
      ms.restaurar()
    }
  })

  it('revisión: una pausa del sistema de hace rato que coincide con una interrupción no se reanuda sola', async () => {
    const ses = sesionDeMentira()
    const m = montar(ses.deps)
    await sonando(m, 30)
    m.verse(false)
    elSistemaPara(m)
    m.avanzarReloj(INTERRUPCION_A_LA_VEZ_MS + 5_000)
    ses.cambiar('interrupted')
    m.avanzarReloj(10_000)
    ses.cambiar('active')
    await esperar()
    expect(m.el.paused).toBe(true)
    expect(m.tipos()).not.toContain('causa-pausa')
  })

  it('una sesión de audio que cambia sin pausa del sistema (o sin libro) no hace sonar nada', async () => {
    const ses = sesionDeMentira()
    const m = montar(ses.deps)
    ses.cambiar('active') // sin libro: nada
    await sonando(m, 30)
    m.motor.pausar()
    ses.cambiar('interrupted')
    ses.cambiar('active')
    expect(m.el.paused).toBe(true)
    expect(m.tipos()).not.toContain('causa-pausa')
  })
})
