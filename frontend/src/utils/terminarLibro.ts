import { librosService } from '@servicios/bibliotecaService'
import type { EjemplarDTO, ResultDTO } from '@tipos'

/*
 * TERMINAR UN LIBRO LO MARCA COMO LEÍDO (0.5.2; 0.5.4 a prueba de iPhone y a la vista).
 *
 * Al llegar la voz al final del libro (el último capítulo con voz acaba solo) o al llegar leyendo a la última página,
 * el libro pasa a «Leído» por el MISMO camino que «Ya lo terminé» de la ficha: `/libros/save` con `estado: LEIDO`.
 * El servidor pone entonces la fecha de fin y cuenta una lectura más (LibroServiceImpl.cambiarEstado), y un progreso
 * posterior nunca lo devuelve a «Leyendo». Solo libros (no documentos ni deseos) y solo si no estaba ya leído.
 *
 * 0.5.4 — por qué «no se marcaba» (diario y base de producción, 2026-12-09): el servidor SÍ lo marcó 0,7 s después
 * del fin del libro, pero la app no se enteró: con el iPhone bloqueado nada se refrescaba, no hubo aviso, el libro
 * seguía en «Leyendo» en pantalla (y su copia sin conexión), y al volver a la app se marcó otra vez a mano. Además
 * un fallo con la página oculta solo se reintentaba con el evento `online`, que no llega si la red nunca se fue
 * (iOS suspende la página a mitad de la petición): se perdía. Ahora:
 *  1. Lo pendiente se apunta en el dispositivo ANTES de pedir nada y se reintenta al volver la red, al volver a la
 *     app y al abrirla (`vigilarTerminados`).
 *  2. Marcado (aquí o por la red de seguridad del servidor, `revisarTerminados`), se avisa a quien escuche
 *     (`alMarcarLeido`): la app lo dice, ajusta las copias sin conexión y refresca la biblioteca y la ficha.
 */

type LibroBreve = Pick<EjemplarDTO, 'id' | 'tipo' | 'estado' | 'titulo'>

export interface DepsTerminar {
  detalle: (id: string) => Promise<ResultDTO<LibroBreve>>
  guardar: (d: { id: string; estado: 'LEIDO' }) => Promise<ResultDTO<unknown>>
  /** La red de seguridad del servidor: marca y devuelve los terminados que se quedaron sin marcar. */
  terminados: () => Promise<ResultDTO<LibroBreve[]>>
  /** Dónde se apuntan los pendientes (localStorage en la web); null = solo en memoria. */
  almacen: () => Pick<Storage, 'getItem' | 'setItem'> | null
}

const almacenDelNavegador = (): Pick<Storage, 'getItem' | 'setItem'> | null => {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage ?? null
  } catch {
    return null
  }
}

const porDefecto = (): DepsTerminar => ({
  detalle: (id) => librosService.detalle(id),
  guardar: (d) => librosService.guardar(d),
  terminados: () => librosService.terminados(),
  almacen: almacenDelNavegador,
})

/** Un libro que acaba de pasar a «Leído». `origen`: al terminarlo aquí, o la revisión del servidor. */
export interface LibroTerminado {
  id: string
  titulo: string | null
  origen: 'al-terminar' | 'revision'
}

const oyentes = new Set<(l: LibroTerminado) => void>()

/** Avisa cada vez que un libro pasa a «Leído» solo. Devuelve la función que deja de escuchar. */
export function alMarcarLeido(fn: (l: LibroTerminado) => void): () => void {
  oyentes.add(fn)
  return () => {
    oyentes.delete(fn)
  }
}

function avisar(l: LibroTerminado) {
  oyentes.forEach((fn) => {
    try {
      fn(l)
    } catch (e) {
      console.error('[libro] un oyente de «terminado» falló', e)
    }
  })
}

/* ------------------------------------------------------------------ pendientes en el dispositivo */

export const CLAVE_PENDIENTES = 'bah.terminados-pendientes'
/** Un pendiente más viejo que esto ya no se reintenta (lo recoge la red de seguridad, si toca). */
const PENDIENTE_CADUCA_MS = 30 * 24 * 3600 * 1000

type Pendientes = Record<string, number>
let enMemoria: Pendientes = {}

function leerPendientes(deps: DepsTerminar): Pendientes {
  try {
    const g = deps.almacen()?.getItem(CLAVE_PENDIENTES)
    const p = g ? (JSON.parse(g) as unknown) : null
    if (p && typeof p === 'object' && !Array.isArray(p)) {
      enMemoria = Object.fromEntries(
        Object.entries(p as Record<string, unknown>).filter(([, v]) => typeof v === 'number'),
      ) as Pendientes
    }
  } catch {
    /* lo guardado no se entiende: vale lo de memoria */
  }
  return enMemoria
}

function fijarPendientes(deps: DepsTerminar, p: Pendientes) {
  enMemoria = p
  try {
    deps.almacen()?.setItem(CLAVE_PENDIENTES, JSON.stringify(p))
  } catch {
    /* sin almacenamiento: queda en memoria */
  }
}

const apuntar = (deps: DepsTerminar, id: string) => fijarPendientes(deps, { ...leerPendientes(deps), [id]: Date.now() })
const tachar = (deps: DepsTerminar, id: string) => {
  const { [id]: _fuera, ...resto } = leerPendientes(deps)
  fijarPendientes(deps, resto)
}

/** Los libros terminados que aún no se pudieron marcar (para las pruebas y el diagnóstico). */
export const terminadosPendientes = (deps: DepsTerminar = porDefecto()): string[] => Object.keys(leerPendientes(deps))

/* ------------------------------------------------------------------ marcar */

/**
 * Libros que se están marcando AHORA (dos avisos a la vez preguntan una sola vez). (0.5.6) Ya no recuerda los que
 * se marcaron: si después lo vuelves a poner en «Leyendo» y lo terminas otra vez (releerlo), se marca de nuevo. Un
 * aviso repetido de un libro ya leído lo resuelve el detalle del servidor ('ya-leido'), sin guardar nada.
 */
const hechos = new Set<string>()

/** Para las pruebas. */
export function olvidarTerminados() {
  hechos.clear()
  enMemoria = {}
  ultimaRevision = 0
}

/**
 * Al cerrar sesión (C12): los pendientes son de ESTA cuenta y no deben reintentarse con el token de otra. Lo que
 * se pierda aquí lo recoge la red de seguridad del servidor la próxima vez que esa cuenta entre.
 */
export function olvidarTerminadosDeLaCuenta(deps: DepsTerminar = porDefecto()) {
  olvidarTerminados()
  fijarPendientes(deps, {})
}

export type ResultadoTerminar = 'marcado' | 'ya-leido' | 'no-es-libro' | 'repetido' | 'fallo'

/** Marca el libro como leído si hace falta. Nunca lanza. Si falla, queda apuntado para reintentarlo. */
export async function marcarLeidoAlTerminar(
  ejemplarId: string,
  deps: DepsTerminar = porDefecto(),
): Promise<ResultadoTerminar> {
  if (!ejemplarId || hechos.has(ejemplarId)) return 'repetido'
  hechos.add(ejemplarId)
  // Primero se apunta: si iOS congela la página a mitad de la petición, al volver se sabe que falta.
  apuntar(deps, ejemplarId)
  try {
    const d = await deps.detalle(ejemplarId)
    const libro = d.correct ? d.object : null
    if (!libro) throw new Error(d.message || 'sin detalle')
    if (libro.tipo !== 'LIBRO' || libro.estado === 'LEIDO') {
      tachar(deps, ejemplarId)
      return libro.tipo !== 'LIBRO' ? 'no-es-libro' : 'ya-leido'
    }
    const r = await deps.guardar({ id: ejemplarId, estado: 'LEIDO' })
    if (!r.correct) throw new Error(r.message || 'no se guardó')
    tachar(deps, ejemplarId)
    avisar({ id: ejemplarId, titulo: libro.titulo ?? null, origen: 'al-terminar' })
    return 'marcado'
  } catch (e) {
    console.warn('[libro] no se pudo marcar como leído al terminar; queda pendiente', e)
    return 'fallo'
  } finally {
    hechos.delete(ejemplarId)
  }
}

/** Vuelve a intentar los pendientes (los muy viejos se olvidan). Devuelve cuántos quedaron marcados. */
export async function reintentarPendientes(deps: DepsTerminar = porDefecto()): Promise<number> {
  const ahora = Date.now()
  const p = leerPendientes(deps)
  const vivos = Object.entries(p).filter(([, en]) => ahora - en < PENDIENTE_CADUCA_MS)
  if (vivos.length !== Object.keys(p).length) fijarPendientes(deps, Object.fromEntries(vivos))
  let marcados = 0
  for (const [id] of vivos) {
    if ((await marcarLeidoAlTerminar(id, deps)) === 'marcado') marcados++
  }
  return marcados
}

/** Pide al servidor la red de seguridad: los terminados que se quedaron sin marcar pasan a «Leído». Nunca lanza. */
export async function revisarTerminados(deps: DepsTerminar = porDefecto()): Promise<LibroTerminado[]> {
  try {
    const r = await deps.terminados()
    if (!r.correct || !Array.isArray(r.object)) return []
    const marcados = r.object.map((l) => ({ id: l.id, titulo: l.titulo ?? null, origen: 'revision' as const }))
    marcados.forEach(avisar)
    return marcados
  } catch (e) {
    console.warn('[libro] no se pudo revisar los libros terminados', e)
    return []
  }
}

/* ------------------------------------------------------------------ vigilar */

/** La revisión del servidor, como mucho cada tanto (al volver a la app una y otra vez no se pregunta cada vez). */
export const REVISION_CADA_MS = 10 * 60 * 1000
let ultimaRevision = 0

/** Pendientes primero (marcan con la hora de ahora) y luego la red de seguridad. */
export async function ponerAlDia(deps: DepsTerminar = porDefecto(), forzar = false): Promise<void> {
  await reintentarPendientes(deps)
  const ahora = Date.now()
  if (!forzar && ahora - ultimaRevision < REVISION_CADA_MS) return
  ultimaRevision = ahora
  await revisarTerminados(deps)
}

/**
 * Con sesión: al entrar se pone al día, y otra vez al volver la red y al volver a la app (la página vuelve a verse).
 * Devuelve la función que deja de vigilar.
 */
export function vigilarTerminados(deps: DepsTerminar = porDefecto()): () => void {
  void ponerAlDia(deps, true)
  const w = typeof window !== 'undefined' && typeof window.addEventListener === 'function' ? window : null
  const d = typeof document !== 'undefined' && typeof document.addEventListener === 'function' ? document : null
  const alVolverLaRed = () => void ponerAlDia(deps)
  const alVerse = () => {
    if (d?.visibilityState === 'visible') void ponerAlDia(deps)
  }
  w?.addEventListener('online', alVolverLaRed)
  d?.addEventListener('visibilitychange', alVerse)
  return () => {
    w?.removeEventListener('online', alVolverLaRed)
    d?.removeEventListener('visibilitychange', alVerse)
  }
}
