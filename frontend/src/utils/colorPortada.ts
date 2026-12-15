import { useEffect, useState } from 'react'

import { urlPortada } from '@servicios/archivos'
import { esWeb } from '@tema/web'

/*
 * EL COLOR DE LA PORTADA (magia de la UI, documentación/magia-ui.md).
 *
 * El reproductor toma el color de la tapa del libro que suena y lo deja como
 * un resplandor detrás de la portada, mezclado con la luz de la lámpara: cada
 * libro tiñe un poco su sala (como Apple Music o Spotify con la carátula).
 *
 * Cómo: la portada se pide con `fetch` (misma URL que la <img>, así que el
 * service worker la sirve de su caché), se dibuja en un lienzo de 16×16 y se
 * promedian los píxeles dando más peso a los de color vivo y quitando los casi
 * blancos y casi negros (márgenes, letras). Luego se acota la luminosidad para
 * que el resplandor nunca deslumbre ni desaparezca. El texto NUNCA va sobre
 * este color: solo la portada; el contraste de la sala no cambia.
 *
 * Una vez por portada y página (caché en memoria). Si algo falla (sin web, sin
 * lienzo, una portada que no carga), null: queda la lámpara de siempre.
 */

export interface Rgb {
  r: number
  g: number
  b: number
}

const LADO = 16

function rgbAHsl({ r, g, b }: Rgb): { h: number; s: number; l: number } {
  const R = r / 255
  const G = g / 255
  const B = b / 255
  const max = Math.max(R, G, B)
  const min = Math.min(R, G, B)
  const l = (max + min) / 2
  if (max === min) return { h: 0, s: 0, l }
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h: number
  if (max === R) h = (G - B) / d + (G < B ? 6 : 0)
  else if (max === G) h = (B - R) / d + 2
  else h = (R - G) / d + 4
  return { h: h / 6, s, l }
}

function hslARgb(h: number, s: number, l: number): Rgb {
  if (s === 0) {
    const v = Math.round(l * 255)
    return { r: v, g: v, b: v }
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  const canal = (t0: number) => {
    let t = t0
    if (t < 0) t += 1
    if (t > 1) t -= 1
    if (t < 1 / 6) return p + (q - p) * 6 * t
    if (t < 1 / 2) return q
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6
    return p
  }
  return {
    r: Math.round(canal(h + 1 / 3) * 255),
    g: Math.round(canal(h) * 255),
    b: Math.round(canal(h - 1 / 3) * 255),
  }
}

/**
 * El color que representa una portada, de sus píxeles RGBA. Los de color vivo
 * pesan más; los casi blancos, casi negros o transparentes no cuentan (salvo
 * que no haya otros: una tapa en blanco y negro da su gris). Pura.
 */
export function colorRepresentativo(px: ArrayLike<number>): Rgb | null {
  let r = 0
  let g = 0
  let b = 0
  let peso = 0
  let rT = 0
  let gT = 0
  let bT = 0
  let n = 0
  for (let i = 0; i + 3 < px.length; i += 4) {
    if (px[i + 3] < 128) continue
    const c = { r: px[i], g: px[i + 1], b: px[i + 2] }
    rT += c.r
    gT += c.g
    bT += c.b
    n++
    const { s, l } = rgbAHsl(c)
    if (l > 0.92 || l < 0.06) continue
    const w = 0.15 + s * s
    r += c.r * w
    g += c.g * w
    b += c.b * w
    peso += w
  }
  if (peso > 0) return { r: Math.round(r / peso), g: Math.round(g / peso), b: Math.round(b / peso) }
  if (n > 0) return { r: Math.round(rT / n), g: Math.round(gT / n), b: Math.round(bT / n) }
  return null
}

/** El color, con la luminosidad acotada para la sala (más luz de noche, menos de día) y algo más de viveza. */
export function colorParaSala(c: Rgb, oscuro: boolean): Rgb {
  const { h, s, l } = rgbAHsl(c)
  const [min, max] = oscuro ? [0.42, 0.62] : [0.38, 0.55]
  return hslARgb(h, Math.min(0.85, s * 1.15), Math.max(min, Math.min(max, l)))
}

/** El resplandor que va detrás de la portada (CSS). */
export function resplandor(c: Rgb, oscuro: boolean): string {
  const { r, g, b } = colorParaSala(c, oscuro)
  const a = oscuro ? 0.5 : 0.34
  return `radial-gradient(ellipse 62% 58% at 50% 48%, rgba(${r},${g},${b},${a}) 0%, rgba(${r},${g},${b},${a * 0.35}) 45%, rgba(${r},${g},${b},0) 72%)`
}

/* ------------------------------------------------------------ lectura de la imagen (solo web) */

export interface DepsColor {
  /** Devuelve los píxeles RGBA de la imagen de `url` reducida a LADO×LADO. */
  pixeles: (url: string) => Promise<ArrayLike<number> | null>
}

async function pixelesWeb(url: string): Promise<ArrayLike<number> | null> {
  if (!esWeb || typeof document === 'undefined' || typeof fetch !== 'function') return null
  /* 0.7.2 (QA W-07): al navegar, WebKit corta la petición («…due to access control checks»): sin color, sin más. */
  const r = await fetch(url).catch(() => null)
  if (!r?.ok) return null
  const enlace = URL.createObjectURL(await r.blob())
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = enlace
    await img.decode()
    const lienzo = document.createElement('canvas')
    lienzo.width = LADO
    lienzo.height = LADO
    const ctx = lienzo.getContext('2d', { willReadFrequently: true })
    if (!ctx) return null
    ctx.drawImage(img, 0, 0, LADO, LADO)
    return ctx.getImageData(0, 0, LADO, LADO).data
  } finally {
    URL.revokeObjectURL(enlace)
  }
}

const cache = new Map<string, Promise<Rgb | null>>()

/** Para las pruebas. */
export const olvidarColores = () => cache.clear()

/** El color de la portada del archivo `archivoId` (una vez por página). Nunca lanza. */
export function colorDePortada(archivoId: string, deps: DepsColor = { pixeles: pixelesWeb }): Promise<Rgb | null> {
  const ya = cache.get(archivoId)
  if (ya) return ya
  const p = deps
    .pixeles(urlPortada(archivoId))
    .then((px) => (px ? colorRepresentativo(px) : null))
    .catch((e) => {
      console.warn('[portada] no se pudo leer su color', e)
      return null
    })
  cache.set(archivoId, p)
  return p
}

/** El color de la portada de un libro con portada (null mientras llega o si no tiene). */
export function useColorPortada(
  libro: { archivoId?: string | null; tienePortada?: boolean } | null,
  deps?: DepsColor,
): Rgb | null {
  const id = libro?.tienePortada && libro.archivoId ? libro.archivoId : null
  const [color, setColor] = useState<Rgb | null>(null)
  useEffect(() => {
    setColor(null)
    if (!id || (!esWeb && !deps)) return
    let vivo = true
    void colorDePortada(id, deps).then((c) => {
      if (vivo) setColor(c)
    })
    return () => {
      vivo = false
    }
  }, [id, deps])
  return color
}
