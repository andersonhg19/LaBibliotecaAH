import { esSoloRegistro, sePuedeLeer } from '@logica/formato'
import { masReciente } from '@logica/progreso'
import type { EjemplarDTO, ModoProgreso, ProgresoDTO } from '@tipos'

/*
 * 0.6.0 · UN TOQUE PARA RETOMAR. En la entrada, tocar un libro del atril ya no
 * lleva a la ficha (y de ahí a «Seguir leyendo»): lleva directo a donde lo
 * dejaste. Lo que se usó la última vez manda: si fue la voz, al reproductor; si
 * fue leer, al lector. Un libro «solo registro» (C11), o uno que aún no se puede
 * abrir (en conversión, con error), va a su ficha, que explica qué le pasa.
 */
export type DondeRetomar = 'Escuchar' | 'Leer' | 'Libro'

type LibroRetomable = Pick<EjemplarDTO, 'id' | 'sinArchivo' | 'tipo' | 'archivoId' | 'estadoConversion'>

export function dondeRetomar(
  libro: LibroRetomable,
  o: {
    /** El libro que tiene cargado el reproductor ahora mismo (sonando o en pausa). */
    enElReproductor?: string | null
    /** El modo del último progreso guardado; null/undefined = sin progreso o no se supo. */
    modo?: ModoProgreso | null
  },
): DondeRetomar {
  if (esSoloRegistro(libro) || !sePuedeLeer(libro)) return 'Libro'
  if (o.enElReproductor === libro.id) return 'Escuchar'
  return o.modo === 'VOZ' ? 'Escuchar' : 'Leer'
}

/** Lo que tarda como mucho el servidor en decir el modo antes de decidir sin él. */
export const ESPERA_MODO_MS = 1500

/**
 * Decide adónde retomar con lo que se sepa a tiempo: el progreso del dispositivo (está siempre, también sin
 * conexión: lo guardan el lector y la voz) y el del servidor si llega antes de `esperaMs`. Gana el más reciente;
 * así quien escucha sin conexión vuelve al reproductor y no al lector.
 */
export async function decidirRetomar(
  libro: LibroRetomable,
  o: {
    enElReproductor?: string | null
    local: () => Promise<ProgresoDTO | null>
    servidor: () => Promise<ProgresoDTO | null>
    esperaMs?: number
  },
): Promise<DondeRetomar> {
  const sinModo = dondeRetomar(libro, { enElReproductor: o.enElReproductor })
  if (sinModo !== 'Leer') return sinModo
  let reloj: ReturnType<typeof setTimeout> | undefined
  const espera = new Promise<null>((r) => {
    reloj = setTimeout(() => r(null), o.esperaMs ?? ESPERA_MODO_MS)
  })
  const [local, remoto] = await Promise.all([
    o.local().catch(() => null),
    Promise.race([o.servidor().catch(() => null), espera]),
  ])
  clearTimeout(reloj)
  return dondeRetomar(libro, { enElReproductor: o.enElReproductor, modo: masReciente(local, remoto)?.modo ?? null })
}
