import type { ModoLector, PasoDePagina } from '@contextos/PreferenciasContext'

/*
 * 0.6.3 — PASAR PÁGINA COMO UN CUADERNO ARGOLLADO.
 *
 * Se lee siempre la página de la derecha: al pasar, una hoja de papel (del
 * color del tema, sin copia del texto) gira sobre las argollas del borde
 * izquierdo y el cambio real de página ocurre DEBAJO, a mitad del giro, sin el
 * deslizamiento de foliate. Hacia atrás, la hoja vuelve desde la izquierda,
 * cubre, se cambia debajo y se retira.
 *
 * Solo transform y opacity (el navegador lo compone en GPU y el iframe del
 * libro no se repinta). Nunca bloquea: un pase nuevo corta el giro en curso,
 * que termina su cambio de página al instante, y se encadena detrás; así una
 * ráfaga de 5 toques son exactamente 5 páginas y la hoja no se queda pegada.
 */

/** Duración total del giro (ms). */
export const DURACION_HOJA = 320
/** Parte del giro (hacia delante) en que la hoja cubre la página antes de cambiarla. */
export const CUBRIR_ADELANTE = 0.3
/** Parte del giro (hacia atrás) en que la hoja vuelve y cubre antes de cambiar. */
export const CUBRIR_ATRAS = 0.55
/** Si foliate tarda más que esto en cambiar de página (cargar el capítulo siguiente), la hoja sigue igualmente. */
export const ESPERA_MAXIMA_CAMBIO = 1200
/** Hasta dónde gira la hoja al irse (pasados los 90° no se ve: backface-visibility). */
export const GIRO_FINAL = -100

export interface CondicionesPase {
  preferido: PasoDePagina
  reducirMovimiento: boolean
  modo: ModoLector
  dosColumnas: boolean
}

/**
 * El efecto que toca AHORA. La hoja solo tiene sentido leyendo a una página:
 * en Hojas (desplazamiento) y en el libro abierto a dos columnas del PC se
 * desliza como siempre; con «reducir movimiento» del sistema, nada.
 */
export function efectoDePase(c: CondicionesPase): PasoDePagina {
  if (c.reducirMovimiento || c.preferido === 'nada') return 'nada'
  if (c.preferido === 'hoja' && (c.modo !== 'paginado' || c.dosColumnas)) return 'deslizar'
  return c.preferido
}

/** Lo mínimo de un elemento del DOM que se anima (en las pruebas, un doble). */
export interface Animable {
  animate: (k: Keyframe[], o: KeyframeAnimationOptions) => Animation
  style: { visibility: string; willChange: string }
}

const esperar = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

const terminada = (a: Animation | null): Promise<void> =>
  a
    ? a.finished.then(
        () => undefined,
        () => undefined, // cancelada por un pase nuevo: se sigue igual
      )
    : Promise.resolve()

export interface HojaQueGira {
  /**
   * Pasa la página con el giro; `cambiar` hace el cambio real (foliate) y se llama SIEMPRE una vez.
   * `hayPagina` (opcional) dice, justo antes de girar, si queda página en esa dirección: en la última
   * página del libro (o en la primera, hacia atrás) no hay hoja que pasar y no se anima nada.
   */
  pasar: (dir: 1 | -1, cambiar: () => Promise<unknown>, hayPagina?: () => boolean | Promise<boolean>) => Promise<void>
  /** Corta lo que esté en marcha y esconde la hoja (al desmontar o cambiar de libro): lo pendiente ya no gira. */
  cortar: () => void
}

export function crearHojaQueGira(capa: () => Animable | null, sombra: () => Animable | null): HojaQueGira {
  let cadena: Promise<void> = Promise.resolve()
  let turno = 0
  let vivas: Animation[] = []

  const ocultar = () => {
    const c = capa()
    if (!c) return
    c.style.visibility = 'hidden'
    c.style.willChange = 'auto'
  }
  const detener = () => {
    for (const a of vivas)
      try {
        a.cancel()
      } catch {
        /* ya terminada */
      }
    vivas = []
    ocultar()
  }
  const animar = (el: Animable | null, k: Keyframe[], ms: number, easing: string): Animation | null => {
    if (!el) return null
    const a = el.animate(k, { duration: ms, easing, fill: 'forwards' })
    vivas.push(a)
    return a
  }
  const cambiarSinColgarse = (cambiar: () => Promise<unknown>) =>
    Promise.race([cambiar().catch(() => undefined), esperar(ESPERA_MAXIMA_CAMBIO)])

  const girar = async (
    mio: number,
    dir: 1 | -1,
    cambiar: () => Promise<unknown>,
    hayPagina?: () => boolean | Promise<boolean>,
  ) => {
    const queda = hayPagina ? await Promise.resolve(hayPagina()).catch(() => true) : true
    const c = mio === turno && queda ? capa() : null
    if (!c) {
      await cambiarSinColgarse(cambiar)
      return
    }
    c.style.willChange = 'transform, opacity'
    c.style.visibility = 'visible'
    const s = sombra()
    const adelante = dir === 1
    const cubrir = Math.round(DURACION_HOJA * (adelante ? CUBRIR_ADELANTE : CUBRIR_ATRAS))
    const irse = DURACION_HOJA - cubrir
    /* 1. La hoja cubre la página que se deja (delante: se levanta en su sitio; atrás: vuelve girando). */
    const tapa = adelante
      ? animar(
          c,
          [
            { transform: 'rotateY(0deg)', opacity: 0 },
            { transform: 'rotateY(-4deg)', opacity: 1 },
          ],
          cubrir,
          'ease-in',
        )
      : animar(
          c,
          [
            { transform: `rotateY(${GIRO_FINAL}deg)`, opacity: 1 },
            { transform: 'rotateY(0deg)', opacity: 1 },
          ],
          cubrir,
          'cubic-bezier(.3,.6,.4,1)',
        )
    animar(s, adelante ? [{ opacity: 0 }, { opacity: 0.15 }] : [{ opacity: 0.55 }, { opacity: 0 }], cubrir, 'linear')
    await terminada(tapa)
    /* 2. Debajo, la página cambia (sin el deslizamiento de foliate). Pase lo que pase, se cambia. */
    await cambiarSinColgarse(cambiar)
    if (mio !== turno) return // otro pase ya cortó este giro: la hoja está escondida
    /* 3. La hoja se va: delante gira sobre las argollas y revela la nueva; atrás se desvanece. */
    const fuera = adelante
      ? animar(
          c,
          [
            { transform: 'rotateY(-4deg)', opacity: 1 },
            { transform: `rotateY(${GIRO_FINAL}deg)`, opacity: 1 },
          ],
          irse,
          'cubic-bezier(.4,.1,.6,1)',
        )
      : animar(
          c,
          [
            { transform: 'rotateY(0deg)', opacity: 1 },
            { transform: 'rotateY(0deg)', opacity: 0 },
          ],
          irse,
          'ease-out',
        )
    animar(s, adelante ? [{ opacity: 0.15 }, { opacity: 0.6 }] : [{ opacity: 0 }, { opacity: 0 }], irse, 'ease-in')
    await terminada(fuera)
    if (mio === turno) detener()
  }

  const pasar = (
    dir: 1 | -1,
    cambiar: () => Promise<unknown>,
    hayPagina?: () => boolean | Promise<boolean>,
  ): Promise<void> => {
    const mio = ++turno
    detener() // el giro anterior termina ya: su cambio de página sigue en la cadena
    const hecho = cadena.then(() =>
      mio === turno ? girar(mio, dir, cambiar, hayPagina) : cambiarSinColgarse(cambiar).then(() => undefined),
    )
    cadena = hecho.catch(() => undefined)
    return hecho
  }

  const cortar = () => {
    turno++ // lo que quede en la cadena cambia de página sin volver a enseñar la hoja
    detener()
  }

  return { pasar, cortar }
}
