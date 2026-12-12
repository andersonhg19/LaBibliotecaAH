import {
  Animable,
  CondicionesPase,
  DURACION_HOJA,
  ESPERA_MAXIMA_CAMBIO,
  crearHojaQueGira,
  efectoDePase,
} from '@componentes/lector/paseDeHoja'
import { PREFERENCIAS_INICIALES, leerPreferencias } from '@contextos/PreferenciasContext'

/* 0.6.3: pasar página como un cuaderno argollado. */

const base: CondicionesPase = { preferido: 'hoja', reducirMovimiento: false, modo: 'paginado', dosColumnas: false }

describe('Cuándo gira la hoja', () => {
  it('leyendo a una página, con la hoja elegida, gira', () => {
    expect(efectoDePase(base)).toBe('hoja')
  })

  it('con «reducir movimiento» del sistema no hay efecto, elija lo que elija', () => {
    expect(efectoDePase({ ...base, reducirMovimiento: true })).toBe('nada')
    expect(efectoDePase({ ...base, preferido: 'deslizar', reducirMovimiento: true })).toBe('nada')
  })

  it('en Hojas (desplazamiento) y a dos columnas se desliza como siempre', () => {
    expect(efectoDePase({ ...base, modo: 'continuo' })).toBe('deslizar')
    expect(efectoDePase({ ...base, modo: 'libro' })).toBe('deslizar')
    expect(efectoDePase({ ...base, dosColumnas: true })).toBe('deslizar')
  })

  it('«Deslizar» y «Sin efecto» se respetan', () => {
    expect(efectoDePase({ ...base, preferido: 'deslizar' })).toBe('deslizar')
    expect(efectoDePase({ ...base, preferido: 'nada' })).toBe('nada')
  })
})

describe('La preferencia «Pasar página»', () => {
  it('por defecto es la hoja', () => {
    expect(PREFERENCIAS_INICIALES.pasarPagina).toBe('hoja')
    expect(leerPreferencias(null).pasarPagina).toBe('hoja')
  })

  it('se guarda y se lee; un valor raro vuelve a la hoja', () => {
    expect(leerPreferencias(JSON.stringify({ pasarPagina: 'nada' })).pasarPagina).toBe('nada')
    expect(leerPreferencias(JSON.stringify({ pasarPagina: 'deslizar' })).pasarPagina).toBe('deslizar')
    expect(leerPreferencias(JSON.stringify({ pasarPagina: 'curl' })).pasarPagina).toBe('hoja')
  })
})

/* Un elemento de mentira: cada animación termina cuando el reloj llega a su duración, o se cancela. */
function dobles() {
  const animaciones: { k: Keyframe[]; cancelada: boolean }[] = []
  const hacer = (): Animable => ({
    style: { visibility: 'hidden', willChange: 'auto' },
    animate: (k, o) => {
      const reg = { k, cancelada: false }
      animaciones.push(reg)
      let rechazar: (e: unknown) => void = () => {}
      const finished = new Promise<void>((res, rej) => {
        rechazar = rej
        setTimeout(res, Number(o.duration))
      })
      finished.catch(() => undefined)
      return {
        finished,
        cancel: () => {
          reg.cancelada = true
          rechazar(new Error('cancelada'))
        },
      } as unknown as Animation
    },
  })
  return { capa: hacer(), sombra: hacer(), animaciones }
}

describe('La hoja que gira', () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  it('cambia la página una sola vez, a mitad del giro, y al final se esconde', async () => {
    const { capa, sombra } = dobles()
    const hoja = crearHojaQueGira(
      () => capa,
      () => sombra,
    )
    const cambiar = jest.fn(() => Promise.resolve())
    const fin = hoja.pasar(1, cambiar)
    expect(capa.style.visibility).toBe('hidden') // aún en la cadena
    await jest.advanceTimersByTimeAsync(10)
    expect(capa.style.visibility).toBe('visible')
    expect(cambiar).not.toHaveBeenCalled() // primero cubre
    await jest.advanceTimersByTimeAsync(DURACION_HOJA)
    await fin
    expect(cambiar).toHaveBeenCalledTimes(1)
    expect(capa.style.visibility).toBe('hidden')
    expect(capa.style.willChange).toBe('auto')
  })

  it('hacia atrás la hoja vuelve desde la izquierda (empieza girada) y luego se retira', async () => {
    const { capa, sombra, animaciones } = dobles()
    const hoja = crearHojaQueGira(
      () => capa,
      () => sombra,
    )
    const fin = hoja.pasar(-1, () => Promise.resolve())
    await jest.advanceTimersByTimeAsync(DURACION_HOJA + 20)
    await fin
    expect(String(animaciones[0].k[0].transform)).toContain('-100deg')
    expect(capa.style.visibility).toBe('hidden')
  })

  it('una ráfaga de 5 toques son exactamente 5 cambios, en orden, y la hoja no se queda pegada', async () => {
    const { capa, sombra } = dobles()
    const hoja = crearHojaQueGira(
      () => capa,
      () => sombra,
    )
    const orden: number[] = []
    const pases = [1, 2, 3, 4, 5].map((n) => hoja.pasar(1, () => Promise.resolve(orden.push(n))))
    await jest.advanceTimersByTimeAsync(DURACION_HOJA * 3)
    await Promise.all(pases)
    expect(orden).toEqual([1, 2, 3, 4, 5])
    expect(capa.style.visibility).toBe('hidden')
  })

  it('un pase nuevo corta el giro en curso: el anterior cambia ya su página', async () => {
    const { capa, sombra, animaciones } = dobles()
    const hoja = crearHojaQueGira(
      () => capa,
      () => sombra,
    )
    const primero = jest.fn(() => Promise.resolve())
    const segundo = jest.fn(() => Promise.resolve())
    const a = hoja.pasar(1, primero)
    await jest.advanceTimersByTimeAsync(20)
    const b = hoja.pasar(1, segundo)
    expect(animaciones[0].cancelada).toBe(true)
    await jest.advanceTimersByTimeAsync(5)
    expect(primero).toHaveBeenCalledTimes(1)
    await jest.advanceTimersByTimeAsync(DURACION_HOJA + 20)
    await Promise.all([a, b])
    expect(segundo).toHaveBeenCalledTimes(1)
    expect(capa.style.visibility).toBe('hidden')
  })

  it('si foliate no responde, la hoja no se queda tapando la página', async () => {
    const { capa, sombra } = dobles()
    const hoja = crearHojaQueGira(
      () => capa,
      () => sombra,
    )
    const fin = hoja.pasar(1, () => new Promise(() => {}))
    await jest.advanceTimersByTimeAsync(DURACION_HOJA + ESPERA_MAXIMA_CAMBIO + 20)
    await fin
    expect(capa.style.visibility).toBe('hidden')
  })

  it('en la última página (o la primera, hacia atrás) no gira: no hay hoja que pasar', async () => {
    const { capa, sombra, animaciones } = dobles()
    const hoja = crearHojaQueGira(
      () => capa,
      () => sombra,
    )
    const cambiar = jest.fn(() => Promise.resolve())
    const fin = hoja.pasar(1, cambiar, () => false)
    await jest.advanceTimersByTimeAsync(DURACION_HOJA + 20)
    await fin
    expect(animaciones).toHaveLength(0)
    expect(capa.style.visibility).toBe('hidden')
    expect(cambiar).toHaveBeenCalledTimes(1) // foliate decide (y rechaza en el final del libro)
  })

  it('si queda página, gira como siempre (la comprobación puede ser asíncrona)', async () => {
    const { capa, sombra, animaciones } = dobles()
    const hoja = crearHojaQueGira(
      () => capa,
      () => sombra,
    )
    const fin = hoja.pasar(
      -1,
      () => Promise.resolve(),
      () => Promise.resolve(true),
    )
    await jest.advanceTimersByTimeAsync(10)
    expect(capa.style.visibility).toBe('visible')
    await jest.advanceTimersByTimeAsync(DURACION_HOJA + 20)
    await fin
    expect(animaciones.length).toBeGreaterThan(0)
    expect(capa.style.visibility).toBe('hidden')
  })

  it('cortar (cerrar el lector o cambiar de libro) a mitad de giro esconde la hoja y lo pendiente ya no gira', async () => {
    const { capa, sombra, animaciones } = dobles()
    const hoja = crearHojaQueGira(
      () => capa,
      () => sombra,
    )
    const primero = jest.fn(() => Promise.resolve())
    const fin = hoja.pasar(1, primero)
    await jest.advanceTimersByTimeAsync(20)
    expect(capa.style.visibility).toBe('visible')
    hoja.cortar()
    expect(capa.style.visibility).toBe('hidden')
    const hechas = animaciones.length
    await jest.advanceTimersByTimeAsync(DURACION_HOJA + 20)
    await fin
    expect(primero).toHaveBeenCalledTimes(1) // el cambio de página no se pierde
    expect(animaciones).toHaveLength(hechas) // pero la hoja no vuelve a salir
    expect(capa.style.visibility).toBe('hidden')
  })

  it('sin capa (aún no montada) solo cambia la página', async () => {
    const hoja = crearHojaQueGira(
      () => null,
      () => null,
    )
    const cambiar = jest.fn(() => Promise.resolve())
    await hoja.pasar(1, cambiar)
    expect(cambiar).toHaveBeenCalledTimes(1)
  })
})
