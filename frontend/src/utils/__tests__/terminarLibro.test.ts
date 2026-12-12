/*
 * TERMINAR UN LIBRO LO MARCA COMO LEÍDO (0.5.2): por el mismo camino que «Ya lo terminé» (/libros/save con
 * estado LEIDO, que pone la fecha de fin en el servidor), solo libros, solo si no estaba leído, una vez.
 *
 * 0.5.4: lo que hacía que «no se marcara» en el iPhone: el fallo con la página oculta solo se reintentaba con el
 * evento `online` (que no llega si la red nunca se fue) y, marcado, nadie se enteraba en pantalla.
 */
import {
  CLAVE_PENDIENTES,
  DepsTerminar,
  LibroTerminado,
  REVISION_CADA_MS,
  alMarcarLeido,
  marcarLeidoAlTerminar,
  olvidarTerminados,
  olvidarTerminadosDeLaCuenta,
  ponerAlDia,
  reintentarPendientes,
  revisarTerminados,
  terminadosPendientes,
  vigilarTerminados,
} from '@utils/terminarLibro'

const ok = <T>(object: T) => ({ correct: true, message: 'OK', errorCode: 0, object })

/** Un localStorage de mentira (lo que sobrevive a que iOS congele o recargue la página). */
function almacen() {
  const m = new Map<string, string>()
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    m,
  }
}

function deps(
  libro: { tipo: string; estado: string; titulo?: string } | null,
  o: { guardarFalla?: boolean; terminados?: { id: string; titulo: string }[] } = {},
) {
  const disco = almacen()
  const d = {
    detalle: jest.fn(async (id: string) =>
      libro
        ? ok({ id, titulo: 'El faro', ...libro })
        : { correct: false, message: 'No existe', errorCode: 102, object: null },
    ),
    guardar: jest.fn(async (x: { estado: string }) => {
      if (o.guardarFalla) throw new Error('sin red')
      // Como el servidor: lo guardado es lo que devuelve el detalle después.
      if (libro) libro.estado = x.estado
      return ok({})
    }),
    terminados: jest.fn(async () => ok(o.terminados ?? [])),
    almacen: () => disco,
  }
  return { d: d as unknown as DepsTerminar & typeof d, disco }
}

const avisos: LibroTerminado[] = []
let dejar: () => void = () => {}

beforeEach(() => {
  olvidarTerminados()
  avisos.length = 0
  dejar = alMarcarLeido((l) => avisos.push(l))
  jest.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  dejar()
  jest.restoreAllMocks()
})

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
    expect(avisos).toEqual([])
  })

  it('un documento no se marca (los leídos son libros)', async () => {
    const { d } = deps({ tipo: 'DOCUMENTO', estado: 'LEYENDO' })
    expect(await marcarLeidoAlTerminar('e1', d)).toBe('no-es-libro')
    expect(d.guardar).not.toHaveBeenCalled()
    expect(terminadosPendientes(d)).toEqual([])
  })

  it('dos avisos a la vez preguntan una sola vez', async () => {
    const { d } = deps({ tipo: 'LIBRO', estado: 'LEYENDO' })
    const r = await Promise.all([marcarLeidoAlTerminar('e1', d), marcarLeidoAlTerminar('e1', d)])
    expect(r).toEqual(['marcado', 'repetido'])
    expect(d.detalle).toHaveBeenCalledTimes(1)
  })

  it('un aviso repetido de un libro ya marcado no guarda otra vez (ni cuenta otra lectura)', async () => {
    const { d } = deps({ tipo: 'LIBRO', estado: 'LEYENDO' })
    expect(await marcarLeidoAlTerminar('e1', d)).toBe('marcado')
    expect(await marcarLeidoAlTerminar('e1', d)).toBe('ya-leido')
    expect(d.guardar).toHaveBeenCalledTimes(1)
  })

  it('0.5.6 · releerlo: vuelve a «Leyendo» y al terminarlo otra vez se marca de nuevo (antes: «repetido»)', async () => {
    const libro = { tipo: 'LIBRO', estado: 'LEYENDO' }
    const { d } = deps(libro)
    expect(await marcarLeidoAlTerminar('e1', d)).toBe('marcado')
    libro.estado = 'LEYENDO' // lo empieza otra vez desde la ficha
    expect(await marcarLeidoAlTerminar('e1', d)).toBe('marcado')
    expect(d.guardar).toHaveBeenCalledTimes(2)
  })

  it('0.5.6 · lo que marcó la red de seguridad del servidor, si lo vuelves a empezar, se marca al terminarlo', async () => {
    const libro = { tipo: 'LIBRO', estado: 'LEYENDO' }
    const { d } = deps(libro, { terminados: [{ id: 'e1', titulo: 'El faro' }] })
    await revisarTerminados(d)
    expect(await marcarLeidoAlTerminar('e1', d)).toBe('marcado')
  })

  it('«Sin estado» y «Por leer» también pasan a «Leído» al terminarlos', async () => {
    for (const estado of ['SIN_ESTADO', 'POR_LEER']) {
      olvidarTerminados()
      const { d } = deps({ tipo: 'LIBRO', estado })
      expect(await marcarLeidoAlTerminar('e1', d)).toBe('marcado')
    }
  })
})

describe('0.5.4 · Marcado, se dice en pantalla (la causa de que «no se marcara»)', () => {
  it('al marcarlo avisa con el título: la app lo celebra, ajusta las copias y refresca las listas', async () => {
    const { d } = deps({ tipo: 'LIBRO', estado: 'LEYENDO', titulo: 'El faro' })
    await marcarLeidoAlTerminar('e1', d)
    expect(avisos).toEqual([{ id: 'e1', titulo: 'El faro', origen: 'al-terminar' }])
  })

  it('un oyente que falla no impide avisar a los demás', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {})
    const quitar = alMarcarLeido(() => {
      throw new Error('roto')
    })
    const otros: string[] = []
    const quitar2 = alMarcarLeido((l) => otros.push(l.id))
    const { d } = deps({ tipo: 'LIBRO', estado: 'LEYENDO' })
    expect(await marcarLeidoAlTerminar('e1', d)).toBe('marcado')
    expect(otros).toEqual(['e1'])
    quitar()
    quitar2()
  })
})

describe('0.5.4 · Lo que falla con la página oculta no se pierde', () => {
  it('se apunta en el dispositivo ANTES de pedir nada (si iOS congela la página a mitad, se sabe al volver)', async () => {
    const { d, disco } = deps({ tipo: 'LIBRO', estado: 'LEYENDO' })
    let apuntadoAlGuardar: string[] = []
    d.guardar.mockImplementation(async () => {
      apuntadoAlGuardar = Object.keys(JSON.parse(disco.m.get(CLAVE_PENDIENTES) ?? '{}'))
      return ok({})
    })
    await marcarLeidoAlTerminar('e1', d)
    expect(apuntadoAlGuardar).toEqual(['e1'])
    expect(terminadosPendientes(d)).toEqual([])
  })

  it('sin red queda pendiente y se marca al reintentar (sin esperar al evento `online`)', async () => {
    const { d } = deps({ tipo: 'LIBRO', estado: 'LEYENDO' }, { guardarFalla: true })
    expect(await marcarLeidoAlTerminar('e1', d)).toBe('fallo')
    expect(terminadosPendientes(d)).toEqual(['e1'])
    d.guardar.mockImplementation(async () => ok({}))
    expect(await reintentarPendientes(d)).toBe(1)
    expect(d.guardar).toHaveBeenLastCalledWith({ id: 'e1', estado: 'LEIDO' })
    expect(terminadosPendientes(d)).toEqual([])
  })

  it('lo pendiente sobrevive a recargar la página (se lee del almacén)', async () => {
    const { d, disco } = deps({ tipo: 'LIBRO', estado: 'LEYENDO' }, { guardarFalla: true })
    await marcarLeidoAlTerminar('e1', d)
    olvidarTerminados() // como una página nueva: nada en memoria
    expect(JSON.parse(disco.m.get(CLAVE_PENDIENTES) ?? '{}')).toHaveProperty('e1')
    expect(terminadosPendientes(d)).toEqual(['e1'])
  })

  it('un pendiente de hace más de 30 días se olvida (si toca, lo recoge la revisión del servidor)', async () => {
    const { d, disco } = deps({ tipo: 'LIBRO', estado: 'LEYENDO' })
    disco.setItem(CLAVE_PENDIENTES, JSON.stringify({ viejo: Date.now() - 31 * 24 * 3600 * 1000 }))
    expect(await reintentarPendientes(d)).toBe(0)
    expect(d.detalle).not.toHaveBeenCalled()
    expect(terminadosPendientes(d)).toEqual([])
  })

  it('lo guardado que no se entiende no rompe nada', async () => {
    const { d, disco } = deps({ tipo: 'LIBRO', estado: 'LEYENDO' })
    disco.setItem(CLAVE_PENDIENTES, '[1,2')
    expect(await reintentarPendientes(d)).toBe(0)
  })

  it('al cerrar sesión se olvidan (C12): no se reintentan con el token de otra cuenta', async () => {
    const { d, disco } = deps({ tipo: 'LIBRO', estado: 'LEYENDO' }, { guardarFalla: true })
    await marcarLeidoAlTerminar('e1', d)
    expect(terminadosPendientes(d)).toEqual(['e1'])
    olvidarTerminadosDeLaCuenta(d)
    expect(disco.m.get(CLAVE_PENDIENTES)).toBe('{}')
    d.guardar.mockImplementation(async () => ok({}))
    expect(await reintentarPendientes(d)).toBe(0)
    expect(d.detalle).toHaveBeenCalledTimes(1)
  })
})

describe('0.5.4 · La red de seguridad del servidor', () => {
  it('los que el servidor marca al revisar se avisan como los demás', async () => {
    const { d } = deps(null, { terminados: [{ id: 'e7', titulo: 'Rayuela' }] })
    expect(await revisarTerminados(d)).toEqual([{ id: 'e7', titulo: 'Rayuela', origen: 'revision' }])
    expect(avisos).toEqual([{ id: 'e7', titulo: 'Rayuela', origen: 'revision' }])
  })

  it('si la revisión falla no lanza', async () => {
    const { d } = deps(null)
    d.terminados.mockRejectedValue(new Error('sin red'))
    expect(await revisarTerminados(d)).toEqual([])
  })

  it('al ponerse al día: primero los pendientes, luego la revisión; y la revisión no se repite cada vez', async () => {
    const { d } = deps({ tipo: 'LIBRO', estado: 'LEYENDO' }, { guardarFalla: true })
    await marcarLeidoAlTerminar('e1', d)
    d.guardar.mockImplementation(async () => ok({}))
    await ponerAlDia(d, true)
    expect(d.guardar).toHaveBeenCalledTimes(2)
    expect(d.terminados).toHaveBeenCalledTimes(1)
    expect(d.guardar.mock.invocationCallOrder[1]).toBeLessThan(d.terminados.mock.invocationCallOrder[0])
    await ponerAlDia(d)
    expect(d.terminados).toHaveBeenCalledTimes(1)
  })

  it('vigilar: al entrar se pone al día, y otra vez al volver a la app pasado el rato', async () => {
    /* El document de la página (la app de pruebas no tiene uno): solo lo que se usa. */
    const doc = Object.assign(new EventTarget(), { visibilityState: 'hidden' })
    const g = globalThis as unknown as { document?: unknown }
    const antes = g.document
    g.document = doc
    jest.useFakeTimers({ now: new Date('2026-12-11T20:00:00Z') })
    try {
      const { d } = deps(null)
      const dejarDeVigilar = vigilarTerminados(d)
      await Promise.resolve()
      expect(d.terminados).toHaveBeenCalledTimes(1)

      jest.setSystemTime(Date.now() + REVISION_CADA_MS + 1000)
      doc.dispatchEvent(new Event('visibilitychange'))
      await Promise.resolve()
      expect(d.terminados).toHaveBeenCalledTimes(1) // se ocultó: nada

      doc.visibilityState = 'visible'
      doc.dispatchEvent(new Event('visibilitychange'))
      await Promise.resolve()
      await Promise.resolve()
      expect(d.terminados).toHaveBeenCalledTimes(2)

      dejarDeVigilar()
      jest.setSystemTime(Date.now() + REVISION_CADA_MS + 1000)
      doc.dispatchEvent(new Event('visibilitychange'))
      await Promise.resolve()
      await Promise.resolve()
      expect(d.terminados).toHaveBeenCalledTimes(2)
    } finally {
      jest.useRealTimers()
      g.document = antes
    }
  })
})
