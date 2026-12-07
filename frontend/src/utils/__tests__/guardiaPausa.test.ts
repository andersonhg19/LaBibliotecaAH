/*
 * LA GUARDIA DE LA PAUSA (iPhone, 0.5.2): un segundo <audio> que repite silencio mientras el libro está en pausa
 * con la pantalla bloqueada, para que iOS no suelte la sesión de audio de la Biblioteca.
 */
import { crearGuardiaPausa, necesitaGuardia, silencioWav } from '@utils/guardiaPausa'

class AudioFalso {
  src = ''
  loop = false
  preload = ''
  currentTime = 5
  paused = true
  rechazar: Error | null = null
  oyentes: Record<string, (() => void)[]> = {}
  addEventListener(t: string, f: () => void) {
    ;(this.oyentes[t] ??= []).push(f)
  }
  setAttribute() {}
  play() {
    if (this.rechazar) return Promise.reject(this.rechazar)
    this.paused = false
    return Promise.resolve()
  }
  pause() {
    if (this.paused) return
    this.paused = true
    ;(this.oyentes.pause ?? []).forEach((f) => f())
  }
}

const esperar = () => new Promise((r) => setTimeout(r, 0))

afterEach(() => jest.restoreAllMocks())

describe('El silencio de la guardia', () => {
  it('es un WAV válido de 1 s (8 kHz, 8 bits, mono) y todo él silencio', () => {
    const uri = silencioWav(1)
    expect(uri.startsWith('data:audio/wav;base64,')).toBe(true)
    const bin = atob(uri.slice('data:audio/wav;base64,'.length))
    expect(bin.slice(0, 4)).toBe('RIFF')
    expect(bin.slice(8, 16)).toBe('WAVEfmt ')
    expect(bin.slice(36, 40)).toBe('data')
    expect(bin.length).toBe(44 + 8000)
    expect([...bin.slice(44)].every((c) => c.charCodeAt(0) === 0x80)).toBe(true)
  })
})

describe('La guardia de la pausa', () => {
  it('suena en bucle al armarla, se para al soltarla, y su propia parada no cuenta como pérdida', async () => {
    const el = new AudioFalso()
    const g = crearGuardiaPausa(() => el as unknown as HTMLAudioElement)
    const perdidas: string[] = []
    g.alPerderse = (m) => perdidas.push(m)
    expect(g.armar()).toBe(true)
    expect(el.loop).toBe(true)
    expect(el.src.startsWith('data:audio/wav')).toBe(true)
    expect(el.currentTime).toBe(0)
    expect(el.paused).toBe(false)
    expect(g.activa).toBe(true)
    expect(g.armar()).toBe(true) // ya armada: nada más
    g.soltar()
    expect(el.paused).toBe(true)
    expect(g.activa).toBe(false)
    await esperar()
    expect(perdidas).toEqual([])
  })

  it('si el sistema la para (otra app suena) avisa y deja de estar activa', () => {
    const el = new AudioFalso()
    const g = crearGuardiaPausa(() => el as unknown as HTMLAudioElement)
    const perdidas: string[] = []
    g.alPerderse = (m) => perdidas.push(m)
    g.armar()
    el.pause()
    expect(g.activa).toBe(false)
    expect(perdidas).toEqual(['interrumpida por el sistema'])
  })

  it('si el navegador no la deja sonar, avisa (y no se da por activa)', async () => {
    const el = new AudioFalso()
    el.rechazar = Object.assign(new Error('no'), { name: 'NotAllowedError' })
    const g = crearGuardiaPausa(() => el as unknown as HTMLAudioElement)
    const perdidas: string[] = []
    g.alPerderse = (m) => perdidas.push(m)
    g.armar()
    await esperar()
    expect(g.activa).toBe(false)
    expect(perdidas).toEqual(['play rechazado: NotAllowedError'])
  })

  it('desbloquear la hace sonar y la para al instante (el toque del usuario la deja lista)', async () => {
    const el = new AudioFalso()
    const g = crearGuardiaPausa(() => el as unknown as HTMLAudioElement)
    const perdidas: string[] = []
    g.alPerderse = (m) => perdidas.push(m)
    g.desbloquear()
    await esperar()
    expect(el.paused).toBe(true)
    expect(g.activa).toBe(false)
    expect(perdidas).toEqual([])
  })

  it('solo en iPhone/iPad (también el iPad que se anuncia como Mac); `bah.guardia` la apaga o la fuerza', () => {
    const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Safari/604.1'
    const ipad = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15'
    const android = 'Mozilla/5.0 (Linux; Android 14) Chrome/131.0 Mobile Safari/537.36'
    expect(necesitaGuardia(iphone, 5, null)).toBe(true)
    expect(necesitaGuardia(ipad, 5, null)).toBe(true)
    expect(necesitaGuardia(ipad, 0, null)).toBe(false) // un Mac de verdad
    expect(necesitaGuardia(android, 5, null)).toBe(false)
    expect(necesitaGuardia(iphone, 5, '0')).toBe(false)
    expect(necesitaGuardia(android, 5, '1')).toBe(true)
  })
})
