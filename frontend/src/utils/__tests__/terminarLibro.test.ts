/*
 * TERMINAR UN LIBRO LO MARCA COMO LEÍDO (0.5.2): por el mismo camino que «Ya lo terminé» (/libros/save con
 * estado LEIDO, que pone la fecha de fin en el servidor), solo libros, solo si no estaba leído, una vez.
 */
import { DepsTerminar, marcarLeidoAlTerminar, olvidarTerminados } from '@utils/terminarLibro'

const ok = <T>(object: T) => ({ correct: true, message: 'OK', errorCode: 0, object })

function deps(libro: { tipo: string; estado: string } | null, o: { guardarFalla?: boolean } = {}) {
  const alVolver: (() => void)[] = []
  const d = {
    detalle: jest.fn(async (id: string) =>
      libro ? ok({ id, ...libro }) : { correct: false, message: 'No existe', errorCode: 404, object: null },
    ),
    guardar: jest.fn(async () => {
      if (o.guardarFalla) throw new Error('sin red')
      return ok({})
    }),
    alVolverLaRed: (fn: () => void) => alVolver.push(fn),
  }
  return { d: d as unknown as DepsTerminar & typeof d, alVolver }
}

beforeEach(() => {
  olvidarTerminados()
  jest.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => jest.restoreAllMocks())

describe('Terminar un libro lo marca como leído', () => {
  it('un libro en «Leyendo» pasa a «Leído» por /libros/save (el servidor pone la fecha de fin)', async () => {
    const { d } = deps({ tipo: 'LIBRO', estado: 'LEYENDO' })
    expect(await marcarLeidoAlTerminar('e1', d)).toBe('marcado')
    expect(d.guardar).toHaveBeenCalledWith({ id: 'e1', estado: 'LEIDO' })
  })

  it('ya leído: no se toca (no se pisa la fecha en que se terminó ni se cuenta otra lectura)', async () => {
    const { d } = deps({ tipo: 'LIBRO', estado: 'LEIDO' })
    expect(await marcarLeidoAlTerminar('e1', d)).toBe('ya-leido')
    expect(d.guardar).not.toHaveBeenCalled()
  })

  it('un documento no se marca (los leídos son libros)', async () => {
    const { d } = deps({ tipo: 'DOCUMENTO', estado: 'LEYENDO' })
    expect(await marcarLeidoAlTerminar('e1', d)).toBe('no-es-libro')
    expect(d.guardar).not.toHaveBeenCalled()
  })

  it('una vez por libro: el segundo aviso no vuelve a preguntar', async () => {
    const { d } = deps({ tipo: 'LIBRO', estado: 'LEYENDO' })
    await marcarLeidoAlTerminar('e1', d)
    expect(await marcarLeidoAlTerminar('e1', d)).toBe('repetido')
    expect(d.detalle).toHaveBeenCalledTimes(1)
  })

  it('sin red no se pierde: se reintenta al volver la red', async () => {
    const { d, alVolver } = deps({ tipo: 'LIBRO', estado: 'POR_LEER' }, { guardarFalla: true })
    expect(await marcarLeidoAlTerminar('e1', d)).toBe('fallo')
    expect(alVolver).toHaveLength(1)
    d.guardar.mockImplementation(async () => ok({}))
    alVolver[0]()
    await new Promise((r) => setTimeout(r, 0))
    expect(d.guardar).toHaveBeenCalledTimes(2)
    expect(d.guardar).toHaveBeenLastCalledWith({ id: 'e1', estado: 'LEIDO' })
  })
})
