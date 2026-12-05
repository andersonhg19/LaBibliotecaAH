import { useCallback, useEffect, useRef, useState } from 'react'

import { urlFrasesCapitulo } from '@servicios/archivos'

/*
 * EL TEXTO DEL CAPÍTULO QUE SUENA, frase a frase (contratos §5,
 * `frases/cap-NNN.json`). Lo usa el panel «Ver texto» del reproductor.
 *
 * Caché en memoria por archivo y capítulo: abrir y cerrar el panel, o volver a
 * un capítulo ya visto, no vuelve a descargar nada. Solo se cachea lo que llegó
 * bien; un fallo se puede reintentar.
 */

export interface FraseDeTexto {
  id: string
  texto: string
  finParrafo?: boolean
  esTitulo?: boolean
}

export interface EstadoFrases {
  frases: FraseDeTexto[] | null
  cargando: boolean
  error: string | null
  reintentar: () => void
}

export const TEXTOS_PANEL = {
  error: 'No se pudo cargar el texto de este capítulo.',
}

const cache = new Map<string, FraseDeTexto[]>()
/**
 * Capítulos que se recuerdan (auditoría H24): sin tope, el mapa crecía toda la sesión (un libro largo escuchado
 * de punta a punta). Se olvida el que lleva más tiempo sin usarse.
 */
export const MAX_CAPITULOS_EN_CACHE = 12

/** Lee de la caché y marca el capítulo como recién usado. */
const deCache = (clave: string): FraseDeTexto[] | undefined => {
  const f = cache.get(clave)
  if (f) {
    cache.delete(clave)
    cache.set(clave, f)
  }
  return f
}

const aCache = (clave: string, frases: FraseDeTexto[]) => {
  cache.delete(clave)
  cache.set(clave, frases)
  while (cache.size > MAX_CAPITULOS_EN_CACHE) {
    const masViejo = cache.keys().next().value
    if (masViejo === undefined) break
    cache.delete(masViejo)
  }
}

/** Para las pruebas: cuántos capítulos hay en la caché. */
export const capitulosEnCache = () => cache.size

/**
 * D10: un fallo no deja el panel en «No se pudo cargar…» para siempre. Mientras
 * esté abierto se vuelve a intentar solo (3, 6, 12… s, como mucho cada 30 s) y
 * en cuanto vuelve la red (evento `online`). El botón «Reintentar» sigue ahí.
 */
export const REINTENTO_TEXTO_MS = 3_000
const REINTENTO_TEXTO_MAX_MS = 30_000

/** Para las pruebas. */
export const olvidarFrasesEnCache = () => cache.clear()

export async function cargarFrasesCapitulo(archivoId: string, capitulo: number): Promise<FraseDeTexto[]> {
  const clave = `${archivoId}:${capitulo}`
  const guardadas = deCache(clave)
  if (guardadas) return guardadas
  const r = await fetch(urlFrasesCapitulo(archivoId, capitulo))
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  const datos = (await r.json()) as { frases?: FraseDeTexto[] }
  const frases = Array.isArray(datos?.frases) ? datos.frases.filter((f) => f && typeof f.id === 'string') : []
  aCache(clave, frases)
  return frases
}

/** Carga las frases solo mientras `activo` (el panel abierto). */
export function useFrasesCapitulo(archivoId: string | null, capitulo: number, activo: boolean): EstadoFrases {
  const [estado, setEstado] = useState<{ clave: string; frases: FraseDeTexto[] | null; error: string | null }>({
    clave: '',
    frases: null,
    error: null,
  })
  const [intento, setIntento] = useState(0)
  /** Fallos seguidos del capítulo abierto (para espaciar los reintentos solos). */
  const fallos = useRef(0)
  const clave = archivoId ? `${archivoId}:${capitulo}` : ''

  useEffect(() => {
    if (!activo || !archivoId) return
    let vivo = true
    const enCache = deCache(clave)
    if (enCache) {
      setEstado({ clave, frases: enCache, error: null })
      return
    }
    setEstado({ clave, frases: null, error: null })
    cargarFrasesCapitulo(archivoId, capitulo)
      .then((frases) => {
        fallos.current = 0
        if (vivo) setEstado({ clave, frases, error: null })
      })
      .catch((e: unknown) => {
        console.error('[voz] no se pudo cargar el texto del capítulo', e)
        fallos.current++
        if (vivo) setEstado({ clave, frases: null, error: TEXTOS_PANEL.error })
      })
    return () => {
      vivo = false
    }
  }, [activo, archivoId, capitulo, clave, intento])

  const reintentar = useCallback(() => setIntento((n) => n + 1), [])
  const actual = estado.clave === clave
  const enError = activo && actual && !!estado.error

  /* D10: en error y con el panel abierto, se reintenta solo (con espera creciente) y al volver la red. */
  useEffect(() => {
    if (!enError) return
    const espera = Math.min(REINTENTO_TEXTO_MAX_MS, REINTENTO_TEXTO_MS * 2 ** Math.max(0, fallos.current - 1))
    const t = setTimeout(reintentar, espera)
    const w = typeof window !== 'undefined' ? window : null
    const alVolver = () => reintentar()
    if (typeof w?.addEventListener === 'function') w.addEventListener('online', alVolver)
    return () => {
      clearTimeout(t)
      if (typeof w?.removeEventListener === 'function') w.removeEventListener('online', alVolver)
    }
  }, [enError, reintentar])

  useEffect(() => {
    fallos.current = 0
  }, [clave])

  return {
    frases: actual ? estado.frases : null,
    cargando: activo && !!archivoId && (!actual || (!estado.frases && !estado.error)),
    error: actual ? estado.error : null,
    reintentar,
  }
}

/** Agrupa las frases en párrafos: se cierra uno en cada fin de párrafo y alrededor de cada título. */
export function enParrafos(frases: readonly FraseDeTexto[]): { titulo: boolean; frases: FraseDeTexto[] }[] {
  const salida: { titulo: boolean; frases: FraseDeTexto[] }[] = []
  let actual: FraseDeTexto[] = []
  const cerrar = (titulo = false) => {
    if (actual.length) salida.push({ titulo, frases: actual })
    actual = []
  }
  for (const f of frases) {
    if (f.esTitulo) {
      cerrar()
      actual.push(f)
      cerrar(true)
      continue
    }
    actual.push(f)
    if (f.finParrafo) cerrar()
  }
  cerrar()
  return salida
}
