import { textoPieAtril } from '@componentes/estanteria/Atril'
import { dondeRetomar } from '@logica/retomar'
import { sinRepetir } from '@pantallas/biblioteca/Estanteria'
import type { EjemplarDTO } from '@tipos'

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
})

describe('El pie de cada libro del atril', () => {
  it('una sola línea: «34 % · quedan …»; sin estimación, solo el %; solo registro, dicho', () => {
    expect(textoPieAtril(libro())).toMatch(/^34 % · quedan \d+ min$/)
    expect(textoPieAtril(libro({ minutosEstimados: null }))).toBe('34 %')
    expect(textoPieAtril(libro({ sinArchivo: true }))).toBe('Solo registro')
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
