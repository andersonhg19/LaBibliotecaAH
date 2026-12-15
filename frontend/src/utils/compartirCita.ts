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

/**
 * 0.7.1: guardar el cuaderno como archivo (.md). En el teléfono, la hoja de compartir del sistema con el ARCHIVO
 * (Guardar en Archivos, Notas, correo…) si el navegador sabe compartir archivos; si no (o en el PC), se descarga.
 * Cancelar la hoja de compartir no es un error: devuelve 'cancelada'.
 */
export async function descargarTexto(
  nombre: string,
  texto: string,
  tipo = 'text/markdown',
): Promise<'compartida' | 'descargada' | 'cancelada' | false> {
  const nav = typeof navigator !== 'undefined' ? navigator : null
  const blob = new Blob([texto], { type: `${tipo};charset=utf-8` })
  try {
    if (nav?.share && nav.canShare && typeof File !== 'undefined' && /Mobi|Android|iPhone|iPad/i.test(nav.userAgent)) {
      const archivo = new File([blob], nombre, { type: tipo })
      if (nav.canShare({ files: [archivo] })) {
        await nav.share({ files: [archivo], title: nombre })
        return 'compartida'
      }
    }
  } catch (e) {
    if ((e as { name?: string })?.name === 'AbortError') return 'cancelada'
    console.warn('[notas] no se pudo compartir el archivo; se descarga', e)
  }
  try {
    if (typeof document === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) return false
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = nombre
    a.rel = 'noopener'
    a.style.display = 'none'
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 30_000)
    return 'descargada'
  } catch (e) {
    console.warn('[notas] no se pudo descargar', e)
    return false
  }
}
