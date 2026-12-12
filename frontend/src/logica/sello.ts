/*
 * 0.6.1: EL SELLO DE LACRE de un libro leído. Un leído lleva en su ficha un
 * sello burdeos «Leído · oct 2026»: es información (cuándo se terminó), no
 * adorno, y por eso es permanente. Se estampa con un golpe breve la primera
 * vez que se ve en este dispositivo; después ya está puesto.
 */

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'] as const

export interface Sello {
  mes: string
  anio: string
}

/** El sello de un libro: solo si está LEÍDO y se sabe cuándo se terminó. */
export function selloDeLeido(l: { estado?: string | null; fechaFin?: string | null }): Sello | null {
  if (l.estado !== 'LEIDO' || !l.fechaFin) return null
  const m = /^(\d{4})-(\d{2})/.exec(l.fechaFin)
  if (!m) return null
  const mes = Number(m[2])
  if (mes < 1 || mes > 12) return null
  return { mes: MESES[mes - 1], anio: m[1] }
}

const CLAVE = 'bah-sellos-estampados'

/** ¿Hay que estampar el sello (primera vez que se ve en este dispositivo)? Lo deja anotado. */
export function estamparPrimeraVez(id: string, almacen: Pick<Storage, 'getItem' | 'setItem'> | null = almacenWeb()) {
  if (!almacen) return false
  try {
    const vistos: string[] = JSON.parse(almacen.getItem(CLAVE) || '[]')
    if (vistos.includes(id)) return false
    /* Solo los últimos 200: es una cortesía visual, no un registro. */
    almacen.setItem(CLAVE, JSON.stringify([...vistos, id].slice(-200)))
    return true
  } catch {
    return false
  }
}

function almacenWeb(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}
