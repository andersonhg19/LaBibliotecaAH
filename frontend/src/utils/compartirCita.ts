/*
 * Copiar o compartir una cita (o un cuaderno entero): en el teléfono, la hoja de compartir del sistema; en el PC, el
 * portapapeles. Lo usan «Mis notas» y la pestaña Notas de la ficha (0.6.2).
 */

/** Copiar (o compartir, en el teléfono) una cita. Devuelve si se pudo. */
export async function compartirCita(texto: string): Promise<'compartida' | 'copiada' | false> {
  try {
    const nav = typeof navigator !== 'undefined' ? navigator : null
    if (nav?.share && /Mobi|Android|iPhone/i.test(nav.userAgent)) {
      await nav.share({ text: texto })
      return 'compartida'
    }
    if (nav?.clipboard?.writeText) {
      await nav.clipboard.writeText(texto)
      return 'copiada'
    }
  } catch (e) {
    console.warn('[notas] no se pudo compartir', e)
  }
  return false
}
