/*
 * 0.5.6 · TERMINAR UN LIBRO ESCUCHÁNDOLO ES EL 100 %.
 *
 * Por qué «no se marcaba como leído» (base de producción, 2026-12-11): el % de la voz se medía sobre TODO el
 * archivo, también lo que la voz se salta (capítulos apartados con `enVoz: false`, páginas sin palabras) y lo que
 * va detrás de la historia. Al acabar el último capítulo con voz quedaba en 94 % (en un libro, 63 %), y si el aviso
 * de «terminado» se perdía (iOS congela la página), la red de seguridad del servidor (pide 98,5 %) no lo recogía.
 * Ahora se mide sobre lo que se oye y el fin del libro guarda 100.
 */
import type { CapituloResumen, EstadoAudioDTO, ProgresoDTO, ResultDTO, TiemposCapitulo } from '@tipos'
import { DependenciasMotor, FIN_CASI_SEG, MotorAudio, porcentajeDeVoz } from '@utils/motorAudio'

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
  error: { code: number; message: string } | null = null
  oyentes: Record<string, (() => void)[]> = {}
  addEventListener(t: string, f: () => void) {
    ;(this.oyentes[t] ??= []).push(f)
  }
  setAttribute() {}
  load() {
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
  object: { estado: 'LISTO', duracionSeg: 100, url1x: `/a/cap-${cap}.m4a`, url2x: null, urlTiempos: null },
})

const TIEMPOS: TiemposCapitulo = { capitulo: 0, vozId: 'v', duracion: 100, frases: [] }

/** Un libro como los de verdad: portada sin palabras, historia, y detrás agradecimientos y «sobre el autor». */
const CAPITULOS: CapituloResumen[] = [
  { indice: 0, titulo: 'Portada', minutos: 0, region: 'antes' },
  { indice: 1, titulo: 'Capítulo 1', minutos: 10, region: 'cuerpo' },
  { indice: 2, titulo: 'Notas del traductor', minutos: 4, region: 'cuerpo', enVoz: false },
  { indice: 3, titulo: 'Capítulo 2', minutos: 10, region: 'cuerpo' },
  { indice: 4, titulo: 'Agradecimientos', minutos: 3, region: 'despues', enVoz: false },
  { indice: 5, titulo: 'Sobre el autor', minutos: 2, region: 'despues', enVoz: false },
]

const esperar = async (n = 4) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0))
}

function montar(o: Partial<DependenciasMotor> = {}) {
  const el = new AudioFalso()
  const guardados: ProgresoDTO[] = []
  let reloj = 1_000_000
  const deps: DependenciasMotor = {
    crearAudio: () => el as unknown as HTMLAudioElement,
    pedirEstado: jest.fn(async (d) => listo(d.capitulo)),
    cargarTiempos: async () => TIEMPOS,
    guardarServidor: async (p: ProgresoDTO) => {
      guardados.push(p)
      return { correct: true }
    },
    guardarLocal: async () => undefined,
    resolverUrl: (r) => r,
    dispositivo: () => 'iPhone',
    ahora: () => reloj,
    vigilarCadaMs: 0,
    enLinea: () => true,
    origenWeb: () => 'https://web.casa:7050',
    conServiceWorker: () => true,
    ...o,
  }
  const motor = new MotorAudio(deps)
  return { motor, el, guardados, avanzar: (ms: number) => (reloj += ms) }
}

const libro = () => ({
  ejemplarId: 'e1',
  titulo: 'El faro',
  autores: ['Biblioteca AH'],
  portadaUrl: null,
  capitulos: CAPITULOS,
})

describe('0.5.6 · el % escuchando cuenta solo lo que se oye', () => {
  it('lo apartado de la voz y lo de detrás de la historia no cuenta: a mitad del capítulo 2 es el 75 %', () => {
    // Se oyen 10 + 10 minutos; a mitad del segundo van 15 de 20.
    expect(porcentajeDeVoz(CAPITULOS, 3, 0.5)).toBeCloseTo(75, 5)
    // Antes se dividía entre los 29 minutos del archivo: 51,7 %.
  })

  it('al acabar el último capítulo con voz es el 100 % (antes 72 % en este libro)', () => {
    expect(porcentajeDeVoz(CAPITULOS, 3, 1)).toBe(100)
  })

  it('sube sin retroceder escuchando de corrido de principio a fin', () => {
    const puntos: number[] = []
    for (const cap of [1, 3]) for (let f = 0; f <= 1.0001; f += 0.1) puntos.push(porcentajeDeVoz(CAPITULOS, cap, f))
    for (let i = 1; i < puntos.length; i++) expect(puntos[i]).toBeGreaterThanOrEqual(puntos[i - 1])
  })

  it('un capítulo apartado que se eligió a mano sí cuenta mientras suena', () => {
    const p = porcentajeDeVoz(CAPITULOS, 2, 0.5)
    expect(p).toBeGreaterThan(porcentajeDeVoz(CAPITULOS, 1, 1) - 1e-9)
    expect(p).toBeLessThan(100)
  })

  it('los minutos que lee de verdad la voz (`minutosVoz`) mandan sobre los del texto', () => {
    const caps: CapituloResumen[] = [
      { indice: 0, titulo: 'A', minutos: 10, minutosVoz: 5 },
      { indice: 1, titulo: 'B', minutos: 10, minutosVoz: 15 },
    ]
    expect(porcentajeDeVoz(caps, 1, 0)).toBeCloseTo(25, 5)
  })

  it('sin minutos no se inventa nada (0), y una fracción rara no da NaN', () => {
    expect(porcentajeDeVoz([], 0, 0.5)).toBe(0)
    expect(porcentajeDeVoz(CAPITULOS, 1, Number.NaN)).toBe(0)
  })
})

describe('0.5.6 · el motor guarda 100 al terminar el libro', () => {
  it('al acabar el último capítulo con voz se guarda 100 % aunque detrás vengan anexos', async () => {
    const alTerminarLibro = jest.fn()
    const m = montar({ alTerminarLibro })
    m.motor.abrir(libro(), { capitulo: 3, posicion: 99, vozId: 'v', velocidad: 1 })
    await esperar()
    m.el.currentTime = 99.9
    m.el.emitir('ended')
    await esperar()
    expect(alTerminarLibro).toHaveBeenCalledWith('e1')
    expect(m.guardados.at(-1)?.porcentaje).toBe(100)
    expect(m.motor.progresoActual()?.porcentaje).toBe(100)
  })

  it('con el temporizador «al final del capítulo» en el último capítulo con voz también es 100 %', async () => {
    const m = montar({ alTerminarLibro: jest.fn() })
    m.motor.abrir(libro(), { capitulo: 3, posicion: 99, vozId: 'v', velocidad: 1 })
    await esperar()
    m.motor.setTemporizador('capitulo')
    m.el.emitir('ended')
    expect(m.guardados.at(-1)?.porcentaje).toBe(100)
  })

  it('«Siguiente» en los últimos segundos del último capítulo con voz termina el libro (antes no hacía nada)', async () => {
    const alTerminarLibro = jest.fn()
    const m = montar({ alTerminarLibro })
    m.motor.abrir(libro(), { capitulo: 3, posicion: 95, vozId: 'v', velocidad: 1 })
    await esperar()
    m.el.currentTime = 95
    m.motor.capituloSiguiente()
    expect(alTerminarLibro).toHaveBeenCalledWith('e1')
    expect(m.motor.obtener().finDelLibro).toBe(true)
    expect(m.guardados.at(-1)?.porcentaje).toBe(100)
  })

  it('en un capítulo corto «los últimos segundos» son su último décimo: a 25 s del final de 100 s no termina', async () => {
    const alTerminarLibro = jest.fn()
    const m = montar({ alTerminarLibro })
    m.motor.abrir(libro(), { capitulo: 3, posicion: 100 - FIN_CASI_SEG + 5, vozId: 'v', velocidad: 1 })
    await esperar()
    m.el.currentTime = 100 - FIN_CASI_SEG + 5
    m.motor.capituloSiguiente()
    expect(alTerminarLibro).not.toHaveBeenCalled()
    expect(m.motor.obtener().finDelLibro).toBe(false)
  })

  it('«Siguiente» lejos del final del último capítulo no da el libro por terminado', async () => {
    const alTerminarLibro = jest.fn()
    const m = montar({ alTerminarLibro })
    m.motor.abrir(libro(), { capitulo: 3, posicion: 20, vozId: 'v', velocidad: 1 })
    await esperar()
    m.el.currentTime = 20
    m.motor.capituloSiguiente()
    expect(alTerminarLibro).not.toHaveBeenCalled()
    expect(m.motor.obtener().finDelLibro).toBe(false)
  })
})
