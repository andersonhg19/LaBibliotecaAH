import { esSoloRegistro } from '@logica/formato'
import type { EjemplarDTO, ModoProgreso } from '@tipos'

/*
 * 0.6.0 · UN TOQUE PARA RETOMAR. En la entrada, tocar un libro del atril ya no
 * lleva a la ficha (y de ahí a «Seguir leyendo»): lleva directo a donde lo
 * dejaste. Lo que se usó la última vez manda: si fue la voz, al reproductor; si
 * fue leer, al lector. Un libro «solo registro» (C11) no se lee: su ficha.
 */
export type DondeRetomar = 'Escuchar' | 'Leer' | 'Libro'

export function dondeRetomar(
  libro: Pick<EjemplarDTO, 'id' | 'sinArchivo' | 'tipo' | 'archivoId'>,
  o: {
    /** El libro que tiene cargado el reproductor ahora mismo (sonando o en pausa). */
    enElReproductor?: string | null
    /** El modo del último progreso guardado; null/undefined = sin progreso o no se supo. */
    modo?: ModoProgreso | null
  },
): DondeRetomar {
  if (esSoloRegistro(libro) || !libro.archivoId) return 'Libro'
  if (o.enElReproductor === libro.id) return 'Escuchar'
  return o.modo === 'VOZ' ? 'Escuchar' : 'Leer'
}
