import { partesPieAtril } from '@componentes/estanteria/Atril'
import { decidirRetomar, dondeRetomar } from '@logica/retomar'
import { sinRepetir } from '@pantallas/biblioteca/Estanteria'
import type { EjemplarDTO, ProgresoDTO } from '@tipos'

/*
 * 0.6.0 · LA ENTRADA MÁS LIMPIA: un toque para retomar, una sola línea bajo
 * cada libro del atril y sin repetir los mismos libros dos baldas seguidas.
 */
const libro = (o: Partial<EjemplarDTO> = {}) =>
  ({
    id: 'a',
    tipo: 'LIBRO',
    archivoId: 'f',
    sinArchivo: false,
    estadoConversion: 'LISTO',
    porcentaje: 34,
    minutosEstimados: 10,
    ...o,
  }) as EjemplarDTO

describe('Retomar desde el atril', () => {
  it('lo último fue la voz → al reproductor; leer o sin progreso → al lector', () => {
    expect(dondeRetomar(libro(), { modo: 'VOZ' })).toBe('Escuchar')
    expect(dondeRetomar(libro(), { modo: 'VISTA' })).toBe('Leer')
    expect(dondeRetomar(libro(), {})).toBe('Leer')
  })
  it('si es el libro que tiene el reproductor, al reproductor aunque lo último guardado fuera leer', () => {
    expect(dondeRetomar(libro(), { enElReproductor: 'a', modo: 'VISTA' })).toBe('Escuchar')
    expect(dondeRetomar(libro(), { enElReproductor: 'otro', modo: 'VISTA' })).toBe('Leer')
  })
  it('un libro solo registro (o sin archivo) no se lee: su ficha', () => {
    expect(dondeRetomar(libro({ sinArchivo: true }), { modo: 'VOZ' })).toBe('Libro')
    expect(dondeRetomar(libro({ archivoId: null }), { modo: 'VOZ' })).toBe('Libro')
  })
  it('un libro que aún se convierte (o falló) va a su ficha, que explica qué le pasa', () => {
    expect(dondeRetomar(libro({ estadoConversion: 'PENDIENTE' }), { modo: 'VOZ' })).toBe('Libro')
    expect(dondeRetomar(libro({ estadoConversion: 'ERROR' }), {})).toBe('Libro')
  })
})

const progreso = (modo: ProgresoDTO['modo'], actualizadoEn: string) =>
  ({ ejemplarId: 'a', modo, actualizadoEn }) as ProgresoDTO
const nunca = () => new Promise<ProgresoDTO | null>(() => {})

describe('Retomar con lo que se sepa a tiempo', () => {
  it('sin conexión, el progreso del dispositivo decide: quien escuchaba vuelve al reproductor', async () => {
    const donde = await decidirRetomar(libro(), {
      local: async () => progreso('VOZ', '2026-12-12T10:00:00Z'),
      servidor: () => Promise.reject(new Error('sin red')),
    })
    expect(donde).toBe('Escuchar')
  })
  it('si el servidor no contesta a tiempo, decide con lo del dispositivo sin esperar más', async () => {
    const donde = await decidirRetomar(libro(), {
      local: async () => progreso('VOZ', '2026-12-12T10:00:00Z'),
      servidor: nunca,
      esperaMs: 10,
    })
    expect(donde).toBe('Escuchar')
  })
  it('gana el progreso más reciente (aquí, leer en otro dispositivo)', async () => {
    const donde = await decidirRetomar(libro(), {
      local: async () => progreso('VOZ', '2026-12-10T10:00:00Z'),
      servidor: async () => progreso('VISTA', '2026-12-12T10:00:00Z'),
    })
    expect(donde).toBe('Leer')
  })
  it('sin ningún progreso, al lector; un libro sin abrir todavía, a su ficha sin preguntar', async () => {
    const servidor = jest.fn(async () => null)
    expect(await decidirRetomar(libro(), { local: async () => null, servidor })).toBe('Leer')
    servidor.mockClear()
    expect(await decidirRetomar(libro({ sinArchivo: true }), { local: async () => null, servidor })).toBe('Libro')
    expect(servidor).not.toHaveBeenCalled()
  })
})

describe('El pie de cada libro del atril', () => {
  it('dos renglones: «34 %» y «quedan …»; sin estimación, solo el %; solo registro, dicho', () => {
    expect(partesPieAtril(libro())).toEqual({ cifra: '34 %', detalle: expect.stringMatching(/^quedan \d+ min$/) })
    expect(partesPieAtril(libro({ minutosEstimados: null }))).toEqual({ cifra: '34 %', detalle: null })
    expect(partesPieAtril(libro({ sinArchivo: true }))).toEqual({ cifra: 'Solo registro', detalle: null })
    // Un libro largo: «quedan 33 h 20 min» no cabía bajo la portada del teléfono.
    expect(partesPieAtril(libro({ porcentaje: 12, minutosEstimados: 2273 })).detalle).toBe('quedan 33 h')
  })
})

describe('Recién llegados no repite lo de arriba', () => {
  const a = libro({ id: 'a' })
  const b = libro({ id: 'b' })
  const c = libro({ id: 'c' })
  it('quita los que ya están en el atril o en «Por leer»', () => {
    expect(sinRepetir([a, b, c], [a], [c]).map((l) => l.id)).toEqual(['b'])
  })
  it('si no quedara ninguno, la deja como estaba antes que vacía', () => {
    expect(sinRepetir([a, b], [a, b]).map((l) => l.id)).toEqual(['a', 'b'])
  })
})
