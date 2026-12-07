import { librosService } from '@servicios/bibliotecaService'
import type { EjemplarDTO, ResultDTO } from '@tipos'

/*
 * TERMINAR UN LIBRO LO MARCA COMO LEÍDO (0.5.2).
 *
 * Al llegar la voz al final del libro (el último capítulo con voz acaba solo) o al llegar leyendo a la última página,
 * el libro pasa a «Leído» por el MISMO camino que «Ya lo terminé» de la ficha: `/libros/save` con `estado: LEIDO`.
 * El servidor pone entonces la fecha de fin (la de «Leídos», ordenados por cuándo se terminaron) y cuenta una
 * lectura más (LibroServiceImpl.cambiarEstado). Nada nuevo en el servidor.
 *
 * Solo libros (no documentos ni deseos) y solo si no estaba ya leído: así no se pisa la fecha en que se terminó ni
 * se cuenta dos veces. Una vez por libro y sesión de la página. Sin red, se reintenta al volver la red.
 */

export interface DepsTerminar {
  detalle: (id: string) => Promise<ResultDTO<Pick<EjemplarDTO, 'id' | 'tipo' | 'estado'>>>
  guardar: (d: { id: string; estado: 'LEIDO' }) => Promise<ResultDTO<unknown>>
  /** Avisa cuando vuelve la red (una vez). */
  alVolverLaRed?: (fn: () => void) => void
}

const porDefecto = (): DepsTerminar => ({
  detalle: (id) => librosService.detalle(id),
  guardar: (d) => librosService.guardar(d),
  alVolverLaRed: (fn) => {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return
    window.addEventListener('online', fn, { once: true })
  },
})

/** Libros ya marcados (o en camino) en esta sesión de la página. */
const hechos = new Set<string>()

/** Para las pruebas. */
export function olvidarTerminados() {
  hechos.clear()
}

export type ResultadoTerminar = 'marcado' | 'ya-leido' | 'no-es-libro' | 'repetido' | 'fallo'

/** Marca el libro como leído si hace falta. Nunca lanza. */
export async function marcarLeidoAlTerminar(
  ejemplarId: string,
  deps: DepsTerminar = porDefecto(),
): Promise<ResultadoTerminar> {
  if (!ejemplarId || hechos.has(ejemplarId)) return 'repetido'
  hechos.add(ejemplarId)
  try {
    const d = await deps.detalle(ejemplarId)
    const libro = d.correct ? d.object : null
    if (!libro) throw new Error(d.message || 'sin detalle')
    if (libro.tipo !== 'LIBRO') return 'no-es-libro'
    if (libro.estado === 'LEIDO') return 'ya-leido'
    const r = await deps.guardar({ id: ejemplarId, estado: 'LEIDO' })
    if (!r.correct) throw new Error(r.message || 'no se guardó')
    return 'marcado'
  } catch (e) {
    console.warn('[libro] no se pudo marcar como leído al terminar; se reintentará al volver la red', e)
    hechos.delete(ejemplarId)
    deps.alVolverLaRed?.(() => void marcarLeidoAlTerminar(ejemplarId, deps))
    return 'fallo'
  }
}
