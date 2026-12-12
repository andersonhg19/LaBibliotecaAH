import {
  agruparLeidos,
  aniosConLibros,
  barrasDelRango,
  dentro,
  diaCorto,
  fraseParaReleer,
  juntarResumenes,
  lecturaDe,
  rachaMasLarga,
  rangosDisponibles,
  textoFechasFicha,
  textoLectura,
  titularDelRango,
  tramosDelRango,
} from '@logica/rangoLecturas'

/*
 * «TUS LECTURAS» POR RANGOS (0.6.0): este mes, este año, los años anteriores y todo; cada libro de su inicio a su
 * fin. En la hora de la casa (Bogotá, UTC−5).
 */

// 11 dic 2026, 21:00 en Bogotá (12 dic 02:00 UTC): sigue siendo el 11.
const AHORA = new Date('2026-12-12T02:00:00Z')
const rango = (clave: string, anios: number[] = [2025, 2023]) =>
  rangosDisponibles(anios, AHORA).find((r) => r.clave === clave)!

describe('los rangos', () => {
  it('este mes, este año, los años anteriores con libros (del más nuevo al más viejo) y todo', () => {
    const rs = rangosDisponibles([2023, 2026, 2025, 2025], AHORA)
    expect(rs.map((r) => r.nombre)).toEqual(['Este mes', 'Este año', '2025', '2023', 'Todo'])
    expect(rs[0]).toMatchObject({ desde: '2026-12-01', hasta: '2026-12-11', unidad: 'dia' })
    expect(rs[1]).toMatchObject({ desde: '2026-01-01', hasta: '2026-12-11', unidad: 'mes' })
    expect(rs[2]).toMatchObject({ clave: 'a2025', desde: '2025-01-01', hasta: '2025-12-31' })
    expect(rs[4]).toMatchObject({ desde: null, unidad: 'anio' })
  })
  it('sin libros terminados: este mes, este año y todo', () => {
    expect(rangosDisponibles([], AHORA).map((r) => r.clave)).toEqual(['mes', 'anio', 'todo'])
  })
  it('los años con libros salen del día de fin (un «Ya lo leí» a mano vale el día elegido)', () => {
    expect(
      aniosConLibros([{ fechaFin: '2026-01-01T00:00:00Z' }, { fechaFin: '2026-01-01T03:00:00Z' }, {}]).sort(),
    ).toEqual([2025, 2026])
  })
  it('qué cae dentro: los bordes cuentan; en «Todo», también lo que no tiene fecha', () => {
    expect(dentro('2026-12-01', rango('mes'))).toBe(true)
    expect(dentro('2026-11-30', rango('mes'))).toBe(false)
    expect(dentro(null, rango('mes'))).toBe(false)
    expect(dentro(null, rango('todo'))).toBe(true)
  })
  it('el tiempo se pide en tramos de un año como mucho; «Todo», solo desde que hay sesiones (2026)', () => {
    expect(tramosDelRango(rango('mes'))).toEqual([{ desde: '2026-12-01', hasta: '2026-12-11' }])
    expect(tramosDelRango(rango('todo'))).toEqual([{ desde: '2026-01-01', hasta: '2026-12-11' }])
    const dentroDeTresAnios = { ...rango('todo'), hasta: '2029-03-01' }
    expect(tramosDelRango(dentroDeTresAnios).map((t) => t.desde)).toEqual([
      '2026-01-01',
      '2027-01-01',
      '2028-01-01',
      '2029-01-01',
    ])
  })
  it('los titulares', () => {
    expect(titularDelRango(1, rango('mes'))).toBe('1 libro este mes')
    expect(titularDelRango(0, rango('mes'))).toBe('Ningún libro terminado este mes')
    expect(titularDelRango(4, rango('anio'))).toBe('4 libros en 2026')
    expect(titularDelRango(2, rango('a2025'))).toBe('2 libros en 2025')
    expect(titularDelRango(12, rango('todo'))).toBe('12 libros en total')
    expect(titularDelRango(0, rango('todo'))).toBe('Aún no has terminado ningún libro')
  })
})

describe('el tiempo del rango', () => {
  const resumen = (o: object) => ({
    minutosLectura: 0,
    minutosVoz: 0,
    dias: [],
    rachaActual: 0,
    rachaMaxima: 0,
    libros: [],
    ...o,
  })
  it('los años de «Todo» se juntan: minutos y libros sumados, la racha de siempre', () => {
    const r = juntarResumenes([
      resumen({
        minutosLectura: 10,
        minutosVoz: 5,
        dias: [{ fecha: '2025-12-31', minutos: 15 }],
        rachaMaxima: 4,
        libros: [{ ejemplarId: 'a', minutos: 15 }],
      }),
      resumen({
        minutosLectura: 20,
        dias: [{ fecha: '2026-01-01', minutos: 20 }],
        rachaActual: 2,
        rachaMaxima: 3,
        libros: [
          { ejemplarId: 'b', titulo: 'B', minutos: 5 },
          { ejemplarId: 'a', titulo: 'A', minutos: 30 },
        ],
      }),
    ])
    expect(r).toMatchObject({ minutosLectura: 30, minutosVoz: 5, rachaActual: 2, rachaMaxima: 4 })
    expect(r.dias).toHaveLength(2)
    expect(r.libros).toEqual([
      { ejemplarId: 'a', titulo: 'A', minutos: 45 },
      { ejemplarId: 'b', titulo: 'B', minutos: 5 },
    ])
  })
  it('la racha más larga del rango cuenta días seguidos con lectura (también de un año a otro)', () => {
    const d = (fecha: string, minutos = 10) => ({ fecha, minutos })
    expect(rachaMasLarga([])).toBe(0)
    expect(rachaMasLarga([d('2026-03-01'), d('2026-03-02'), d('2026-03-03', 0), d('2026-03-04')])).toBe(2)
    expect(rachaMasLarga([d('2025-12-30'), d('2025-12-31'), d('2026-01-01')])).toBe(3)
  })
  it('barras: un día por barra en el mes, un mes por barra en el año, un año por barra en todo', () => {
    const dias = [
      { fecha: '2026-12-02', minutos: 30 },
      { fecha: '2026-10-05', minutos: 10 },
      { fecha: '2026-10-06', minutos: 15 },
      { fecha: '2025-03-01', minutos: 50 },
    ]
    const mes = barrasDelRango(dias, rango('mes'), 2025)
    expect(mes).toHaveLength(11)
    expect(mes[1]).toEqual({ clave: '2026-12-02', nombre: 'mié 2 dic', corto: '2', minutos: 30 })
    const anio = barrasDelRango(dias, rango('anio'), 2025)
    expect(anio).toHaveLength(12)
    expect(anio[9]).toEqual({ clave: '2026-10', nombre: 'octubre', corto: 'oct', minutos: 25 })
    const antes = barrasDelRango(dias, rango('a2025'), 2025)
    expect(antes[2].minutos).toBe(50)
    expect(antes.reduce((n, b) => n + b.minutos, 0)).toBe(50)
    expect(barrasDelRango(dias, rango('todo'), 2024).map((b) => [b.clave, b.minutos])).toEqual([
      ['2024', 0],
      ['2025', 50],
      ['2026', 55],
    ])
  })
})

describe('cada libro, de su inicio a su fin', () => {
  it('días de inicio a fin, en la hora de la casa', () => {
    expect(lecturaDe({ fechaInicio: '2026-09-03T15:00:00Z', fechaFin: '2026-10-21T15:00:00Z' })).toEqual({
      inicio: '2026-09-03',
      fin: '2026-10-21',
      dias: 48,
    })
    // 4 sep 02:00 UTC = 3 sep en Bogotá
    expect(lecturaDe({ fechaInicio: '2026-09-04T02:00:00Z', fechaFin: '2026-09-04T20:00:00Z' }).dias).toBe(1)
  })
  it('sin inicio, o con un inicio posterior al fin («Ya lo leí» con fecha vieja), solo el fin', () => {
    expect(lecturaDe({ fechaFin: '2026-10-21T15:00:00Z' })).toEqual({ inicio: null, fin: '2026-10-21', dias: null })
    expect(lecturaDe({ fechaInicio: '2026-11-01T15:00:00Z', fechaFin: '2026-10-21T00:00:00Z' }).inicio).toBeNull()
  })
  it('los textos: «3 sep → 21 oct · 48 días», en un día, solo el fin y el año cuando no es el del grupo', () => {
    expect(textoLectura({ inicio: '2026-09-03', fin: '2026-10-21', dias: 48 }, 2026)).toBe('3 sep → 21 oct · 48 días')
    expect(textoLectura({ inicio: '2025-12-28', fin: '2026-01-02', dias: 5 }, 2026)).toBe(
      '28 dic 2025 → 2 ene · 5 días',
    )
    expect(textoLectura({ inicio: '2026-10-20', fin: '2026-10-21', dias: 1 }, 2026)).toBe('20 oct → 21 oct · 1 día')
    expect(textoLectura({ inicio: '2026-10-21', fin: '2026-10-21', dias: 0 }, 2026)).toBe('21 oct · en un día')
    expect(textoLectura({ inicio: null, fin: '2026-10-21', dias: null }, 2026)).toBe('21 oct')
    expect(textoLectura({ inicio: null, fin: null, dias: null })).toBe('Sin fecha')
    expect(diaCorto('2026-10-21')).toBe('21 oct 2026')
  })
  it('la ficha: «Empezado el 3 sep · terminado el 21 oct 2026», o solo el fin', () => {
    expect(textoFechasFicha({ fechaInicio: '2026-09-03T15:00:00Z', fechaFin: '2026-10-21T15:00:00Z' })).toBe(
      'Empezado el 3 sep · terminado el 21 oct 2026',
    )
    expect(textoFechasFicha({ fechaInicio: '2025-12-20T15:00:00Z', fechaFin: '2026-01-04T15:00:00Z' })).toBe(
      'Empezado el 20 dic 2025 · terminado el 4 ene 2026',
    )
    expect(textoFechasFicha({ fechaFin: '2024-03-15T00:00:00Z' })).toBe('Terminado el 15 mar 2024')
    expect(textoFechasFicha({ fechaInicio: '2026-10-21T13:00:00Z', fechaFin: '2026-10-21T20:00:00Z' })).toBe(
      'Empezado y terminado el 21 oct 2026',
    )
    expect(textoFechasFicha({ fechaInicio: '2026-10-21T13:00:00Z' })).toBeNull()
  })
  it('releer empieza en la primera frase de la historia (o del primer capítulo sin estructura)', () => {
    expect(
      fraseParaReleer([
        { indice: 0, region: 'antes' },
        { indice: 1, region: 'cuerpo', enVoz: false },
        { indice: 2, region: 'cuerpo' },
      ]),
    ).toBe('c002-s00001')
    expect(fraseParaReleer([{ indice: 0 }, { indice: 1 }])).toBe('c000-s00001')
    expect(fraseParaReleer([])).toBe('c000-s00001')
  })
})

describe('lo leído del rango', () => {
  const leidos = [
    { id: 'sin', fechaFin: null },
    { id: 'oct', fechaInicio: '2026-09-03T15:00:00Z', fechaFin: '2026-10-21T15:00:00Z' },
    { id: 'dic', fechaFin: '2026-12-02T15:00:00Z' },
    { id: 'oct2', fechaFin: '2026-10-28T15:00:00Z' },
    { id: 'viejo', fechaFin: '2025-03-01T15:00:00Z' },
  ]
  it('«Este mes»: un solo grupo, sin cabecera', () => {
    const g = agruparLeidos(leidos, rango('mes'))
    expect(g).toHaveLength(1)
    expect(g[0].titulo).toBeNull()
    expect(g[0].libros.map((l) => l.id)).toEqual(['dic'])
  })
  it('un año: por meses (solo el nombre), de lo último a lo primero', () => {
    const g = agruparLeidos(leidos, rango('anio'))
    expect(g.map((x) => x.titulo)).toEqual(['diciembre', 'octubre'])
    expect(g[1].libros.map((l) => l.id)).toEqual(['oct2', 'oct'])
    expect(g[1].libros[1].lectura.dias).toBe(48)
    expect(agruparLeidos(leidos, rango('a2025')).map((x) => x.titulo)).toEqual(['marzo'])
  })
  it('«Todo»: por años, y lo que no tiene fecha al final', () => {
    expect(agruparLeidos(leidos, rango('todo')).map((x) => x.titulo)).toEqual(['2026', '2025', 'Sin fecha'])
  })
})
