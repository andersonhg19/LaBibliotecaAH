import { API_URL, BIBLIOTECA_PREFIJO, MODO_DEMO } from '@config'
import { tokenActual } from '@servicios/api'
import { portadaDemo } from '@servicios/mock/portadasDemo'

/*
 * URL DE LOS BINARIOS (contratos §9, excepción documentada).
 *
 * El <audio> y el lector piden los archivos solos, sin poder mandar cabeceras.
 * Por eso los binarios van por GET y llevan el token en `?t=`.
 *
 * Las rutas que devuelve el servidor (url1x, url2x, urlTiempos) pueden venir
 * absolutas, con el prefijo del gateway o solo como `/v1/...`: aquí se
 * normalizan todas a una URL completa con su token.
 */

const conToken = (url: string, token: string | null = tokenActual()): string => {
  if (!token || MODO_DEMO) return url
  if (/[?&]t=/.test(url)) return url
  return `${url}${url.includes('?') ? '&' : '?'}t=${encodeURIComponent(token)}`
}

/**
 * 0.6.2 · DEMO: el audio de un capítulo pedido como lo pide el servidor (`/v1/archivos/{id}/audio/{voz}/cap-NNN…`,
 * p. ej. al guardar el libro sin conexión) se sirve de los archivos de la demo (`/demo/libros/{id}/audio/cap-NNN…`,
 * en wav). Antes iba a `localhost:9920` y fallaba. Fuera de ese patrón, null.
 */
export function rutaDeDemo(ruta: string): string | null {
  const m = /^\/v1\/archivos\/([^/]+)\/audio\/[^/]+\/(cap-\d{3,})(-2x)?(\.tiempos\.json|\.m4a)$/.exec(ruta)
  if (!m) return null
  const [, archivo, cap, doble, ext] = m
  return `/demo/libros/${archivo}/audio/${cap}${doble ?? ''}${ext === '.m4a' ? '.wav' : ext}`
}

/** Convierte cualquier ruta de binario que dé el servidor en una URL absoluta con token. */
export const urlBinaria = (ruta: string | null | undefined, token: string | null = tokenActual()): string | null => {
  if (!ruta) return null
  if (/^(https?:|blob:|data:)/i.test(ruta)) return conToken(ruta, token)
  if (MODO_DEMO && ruta.startsWith('/demo/')) return ruta
  if (MODO_DEMO) {
    const demo = rutaDeDemo(ruta)
    if (demo) return demo
  }
  let absoluta: string
  if (ruta.startsWith('/BIBLIOTECA-SERVICE/')) absoluta = `${API_URL}${ruta}`
  else if (ruta.startsWith('/biblioteca/v1/')) absoluta = `${API_URL}/BIBLIOTECA-SERVICE${ruta}`
  else if (ruta.startsWith('/v1/')) absoluta = `${API_URL}/BIBLIOTECA-SERVICE/biblioteca${ruta}`
  else absoluta = `${API_URL}${BIBLIOTECA_PREFIJO}/${ruta.replace(/^\/+/, '')}`
  return conToken(absoluta, token)
}

const base = (archivoId: string) => `${API_URL}${BIBLIOTECA_PREFIJO}/archivos/${encodeURIComponent(archivoId)}`

/** El EPUB normalizado (con un id por frase) que abre el lector. */
export const urlLibro = (archivoId: string): string =>
  MODO_DEMO ? `/demo/libros/${archivoId}/libro.epub` : conToken(`${base(archivoId)}/libro.epub`)

/** La portada (si `tienePortada`). */
export const urlPortada = (archivoId: string): string =>
  MODO_DEMO ? `/demo/libros/${archivoId}/portada.svg` : conToken(`${base(archivoId)}/portada.jpg`)

/** 0.7.0: la portada propia de un libro (la elegida en «Buscar datos»), por ejemplar: va con la obra, no con el archivo. */
export const urlPortadaPropia = (ejemplarId: string, version?: number | null): string =>
  MODO_DEMO
    ? (portadaDemo(ejemplarId) ?? '')
    : conToken(
        `${API_URL}${BIBLIOTECA_PREFIJO}/portadas/${encodeURIComponent(ejemplarId)}.jpg` +
          /* Revisión 0.7.1: al aplicar otra portada la URL cambia (y la caché del SW, que guarda sin el token). */
          (version ? `?v=${version}` : ''),
      )

/**
 * 0.7.0: la portada que se ve de un libro: la propia si la tiene (manda), si no la del archivo, o null (se pinta la
 * tapa generada). Un solo sitio para la estantería, el color de la lámpara y la pantalla bloqueada.
 */
export const fuentePortada = (
  libro: {
    id: string
    archivoId?: string | null
    tienePortada?: boolean
    portadaPropia?: boolean
    portadaVersion?: number | null
  } | null,
): string | null => {
  if (!libro) return null
  if (libro.portadaPropia) return urlPortadaPropia(libro.id, libro.portadaVersion) || null
  return libro.tienePortada && libro.archivoId ? urlPortada(libro.archivoId) : null
}

/** (v1.6) Una hoja de cálculo ya leída por el taller (hoja.json), para el visor de hojas. */
export const urlHoja = (archivoId: string): string =>
  MODO_DEMO ? `/demo/libros/${archivoId}/hoja.json` : conToken(`${base(archivoId)}/hoja.json`)

/** La muestra de una voz (10 s). */
export const urlMuestraVoz = (vozId: string): string =>
  MODO_DEMO
    ? '/demo/voces/muestra.wav'
    : conToken(`${API_URL}${BIBLIOTECA_PREFIJO}/voces/${encodeURIComponent(vozId)}/muestra.mp3`)

/** Índice de capítulo con tres dígitos, como en los nombres de archivo (cap-007). */
export const nnn = (n: number) => String(n).padStart(3, '0')

/**
 * El texto de un capítulo frase a frase (`frases/cap-NNN.json`, contratos §5):
 * lo usa el panel «Ver texto» del reproductor para seguir la voz.
 */
export const urlFrasesCapitulo = (archivoId: string, capitulo: number): string =>
  MODO_DEMO
    ? `/demo/libros/${archivoId}/frases/cap-${nnn(capitulo)}.json`
    : conToken(`${base(archivoId)}/frases/cap-${nnn(capitulo)}.json`)
