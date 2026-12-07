/*
 * LA GUARDIA DE LA PAUSA (iPhone, 0.5.2).
 *
 * El fallo: en el iPhone, con la pantalla bloqueada, se pausa el libro desde la pantalla de bloqueo o el centro
 * de control y, pasados unos segundos, el ▶ de ahí ya no llega a la Biblioteca: iOS reanuda la última app que sonó
 * antes (WhatsApp, YouTube…), aunque siga enseñando la carátula del libro. El diario del reproductor lo confirma:
 * cada «pausa-usuario» con la página oculta va seguida de un «visible» + «reanuda» (hubo que abrir la app), nunca de
 * un «reanuda» con la pantalla bloqueada, salvo cuando la pausa duró 2–3 s.
 *
 * La causa es de la plataforma (WebKit 243258, abierto desde 2022; foro de Apple 762582): con NADA sonando y la
 * página en segundo plano, iOS suspende la página a los pocos segundos y suelta su sesión de audio; desde ese
 * momento las órdenes de la pantalla de bloqueo van a otra app. Desde JavaScript no se puede impedir la suspensión…
 * salvo que algo siga sonando.
 *
 * La guardia: mientras el libro está EN PAUSA POR EL USUARIO y la página no se ve, un segundo <audio> repite en
 * bucle un segundo de silencio. La página sigue «sonando» para iOS, no se suspende y la sesión de audio sigue
 * siendo nuestra, así que el ▶ de la pantalla de bloqueo llega al motor (Media Session) y el libro sigue donde iba.
 *   · Solo en iPhone/iPad (es donde pasa) y solo con la página oculta: con la app delante no hace falta.
 *   · Con tope (GUARDIA_MS): una pausa larga (te dormiste) suelta la guardia y deja dormir al teléfono.
 *   · Se suelta en cuanto se vuelve a sonar, se ve la página, se cierra el libro o el sistema la interrumpe (otra
 *     app que suena: entonces manda la otra app, como debe ser).
 *   · NUNCA suena a la vez que la voz: se para antes de dar ▶ al libro.
 *   · `localStorage['bah.guardia'] = '0'` la apaga (y '1' la fuerza fuera del iPhone, para probarla).
 *   · Su <audio> se «desbloquea» en el primer toque, junto con el de la voz (iOS solo deja sonar sin toque a un
 *     elemento que ya sonó con uno).
 * Lo que hace va al diario («guardia»): así se ve en el iPhone real si el ▶ de la pantalla de bloqueo llega.
 */

/** Cuánto aguanta la guardia una pausa: más, y se suelta (el teléfono puede dormir). */
export const GUARDIA_MS = 10 * 60 * 1000

/** Un segundo de silencio WAV (8 kHz, 8 bits, mono: 0x80 es el cero), hecho aquí para no servir un archivo. */
export function silencioWav(segundos = 1): string {
  const muestras = Math.max(1, Math.round(8000 * segundos))
  const cab = [
    ...'RIFF',
    ...le32(36 + muestras),
    ...'WAVEfmt ',
    ...le32(16),
    1,
    0, // PCM
    1,
    0, // mono
    ...le32(8000),
    ...le32(8000), // bytes por segundo
    1,
    0, // alineación
    8,
    0, // bits
    ...'data',
    ...le32(muestras),
  ].map((x) => (typeof x === 'string' ? x.charCodeAt(0) : x))
  let bin = ''
  for (const b of cab) bin += String.fromCharCode(b)
  bin += String.fromCharCode(0x80).repeat(muestras)
  return `data:audio/wav;base64,${btoa(bin)}`
}

function le32(n: number): number[] {
  return [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >> 24) & 0xff]
}

/** ¿Hace falta la guardia? En iPhone/iPad (también el iPad que se anuncia como Mac); `preferencia` '0' la apaga y '1' la fuerza. */
export function necesitaGuardia(ua: string, toques: number, preferencia: string | null): boolean {
  if (preferencia === '0') return false
  if (preferencia === '1') return true
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && toques > 1)
}

/** La guardia en este navegador (lee el agente y `localStorage['bah.guardia']`). */
export function guardiaDisponible(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false
  let pref: string | null = null
  try {
    pref = window.localStorage?.getItem('bah.guardia') ?? null
  } catch {
    /* sin almacenamiento: lo de por defecto */
  }
  return necesitaGuardia(navigator.userAgent || '', navigator.maxTouchPoints ?? 0, pref)
}

/**
 * play() SIEMPRE como promesa: un navegador viejo que no la devuelve o que lanza al momento queda como una promesa
 * cumplida o rechazada. El play() se llama YA (dentro del toque o de la orden de la pantalla de bloqueo, como pide
 * iOS), no en un turno posterior.
 */
export function sonar(a: HTMLAudioElement): Promise<void> {
  return new Promise<void>((resolver, rechazar) => {
    Promise.resolve(a.play()).then(resolver, rechazar)
  })
}

export interface GuardiaPausa {
  /** Empieza a sostener la sesión de audio (si no lo hace ya). Devuelve si se pidió sonar. */
  armar(): boolean
  /** Deja de sostenerla. */
  soltar(): void
  /** Se está sosteniendo. */
  readonly activa: boolean
  /** Llamar DENTRO de un toque del usuario (con el desbloqueo de la voz). */
  desbloquear(): void
  /** Avisa cuando el sistema la para (otra app suena) o el navegador se niega a sonarla. */
  alPerderse: ((motivo: string) => void) | null
}

export function crearGuardiaPausa(crearAudio: () => HTMLAudioElement | null): GuardiaPausa {
  let el: HTMLAudioElement | null = null
  let activa = false
  /** Se paró a propósito (soltar): ese 'pause' no es una pérdida. */
  let soltando = false
  const g: GuardiaPausa = {
    alPerderse: null,
    get activa() {
      return activa
    },
    desbloquear() {
      const a = audio()
      if (!a || activa) return
      // Suena y se para al instante: iOS ya lo da por activado por el usuario (sin `activa`, su 'pause' no cuenta).
      sonar(a)
        .then(() => {
          if (!activa) a.pause()
        })
        .catch(() => {
          /* algunos navegadores no lo necesitan */
        })
    },
    armar() {
      const a = audio()
      if (!a) return false
      if (activa) return true
      activa = true
      try {
        a.currentTime = 0
      } catch {
        /* nada */
      }
      sonar(a).catch((e: unknown) => {
        if (!activa) return
        activa = false
        g.alPerderse?.(`play rechazado: ${(e as { name?: string } | null)?.name ?? e}`)
      })
      return true
    },
    soltar() {
      if (!activa) return
      activa = false
      soltando = true
      try {
        el?.pause()
      } catch {
        /* nada */
      }
      soltando = false
    },
  }
  const audio = (): HTMLAudioElement | null => {
    if (el) return el
    const a = crearAudio()
    if (!a) return null
    a.loop = true
    a.preload = 'auto'
    a.src = silencioWav(1)
    ;(a as HTMLAudioElement & { playsInline?: boolean }).playsInline = true
    a.setAttribute?.('playsinline', '')
    // Que no se ofrezca para AirPlay ni se anuncie como contenido propio.
    ;(a as HTMLAudioElement & { disableRemotePlayback?: boolean }).disableRemotePlayback = true
    a.addEventListener('pause', () => {
      if (soltando || !activa) return
      // La paró el sistema (otra app suena, una llamada): la guardia ya no sostiene nada.
      activa = false
      g.alPerderse?.('interrumpida por el sistema')
    })
    el = a
    return a
  }
  return g
}
