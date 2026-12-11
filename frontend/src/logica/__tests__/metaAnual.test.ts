import {
  META_MAX,
  META_POR_DEFECTO,
  acotarMeta,
  agruparPorMes,
  anioCasa,
  anioDeFin,
  diaDelAnio,
  diasConLectura,
  fechaDeFin,
  librosDelAnio,
  mesConMasMinutos,
  ritmoMeta,
} from '@logica/metaAnual'

/*
 * LA META DEL AÑO Y «TU AÑO EN LIBROS» (magia de la UI): todo en la hora de la
 * casa (Bogotá, UTC−5) y con los datos que ya da el servidor.
 */

describe('la meta', () => {
  it('se acota a 1..365 y lo que no es un número es la de por defecto', () => {
    expect(acotarMeta(0)).toBe(1)
    expect(acotarMeta(-4)).toBe(1)
    expect(acotarMeta(12.6)).toBe(13)
    expect(acotarMeta('20')).toBe(20)
    expect(acotarMeta(10_000)).toBe(META_MAX)
    expect(acotarMeta('muchos')).toBe(META_POR_DEFECTO)
  })
})

describe('el año y el día, en la hora de la casa', () => {
  it('la noche del 31 de diciembre en Bogotá sigue siendo el año viejo', () => {
    // 1 ene 03:00 UTC = 31 dic 22:00 en Bogotá
    expect(anioCasa(new Date('2027-01-01T03:00:00Z'))).toBe(2026)
    expect(diaDelAnio(new Date('2027-01-01T03:00:00Z'))).toEqual({ dia: 365, total: 365 })
  })
  it('cuenta los días de un año bisiesto', () => {
    expect(diaDelAnio(new Date('2028-03-01T17:00:00Z'))).toEqual({ dia: 61, total: 366 })
    expect(diaDelAnio(new Date('2026-01-01T17:00:00Z'))).toEqual({ dia: 1, total: 365 })
  })
})

describe('el año en que se terminó un libro', () => {
  it('un «Ya lo leí» con fecha a mano (00:00 UTC) vale el día elegido', () => {
    expect(anioDeFin('2026-01-01T00:00:00Z')).toBe(2026)
  })
  it('un fin real se mira en la hora de la casa', () => {
    // 1 ene 02:30 UTC = 31 dic 21:30 en Bogotá
    expect(anioDeFin('2026-01-01T02:30:00Z')).toBe(2025)
    expect(anioDeFin('2026-06-10T15:00:00.123Z')).toBe(2026)
  })
  it('sin fecha o con una fecha rota, ninguno', () => {
    expect(anioDeFin(null)).toBeNull()
    expect(anioDeFin('')).toBeNull()
    expect(anioDeFin('ayer')).toBeNull()
  })
  it('cuenta solo los libros del año', () => {
    const leidos = [
      { fechaFin: '2026-03-02T14:00:00Z' },
      { fechaFin: '2026-01-01T00:00:00Z' },
      { fechaFin: '2025-12-30T14:00:00Z' },
      { fechaFin: null },
      {},
    ]
    expect(librosDelAnio(leidos, 2026)).toBe(2)
    expect(librosDelAnio(leidos, 2025)).toBe(1)
  })
})

describe('el ritmo', () => {
  // 1 de julio de 2026 a mediodía en Bogotá: día 182 de 365 (casi la mitad).
  const julio = new Date('2026-07-01T17:00:00Z')
  it('al día', () => {
    const r = ritmoMeta(6, 12, julio)
    expect(r.texto).toBe('Vas al día.')
    expect(r.diferencia).toBe(0)
    expect(r.fraccion).toBe(0.5)
    expect(r.cumplida).toBe(false)
  })
  it('por delante y por detrás, en singular y en plural', () => {
    expect(ritmoMeta(7, 12, julio).texto).toBe('Vas 1 libro por delante.')
    expect(ritmoMeta(9, 12, julio).texto).toBe('Vas 3 libros por delante.')
    expect(ritmoMeta(5, 12, julio).texto).toBe('Te falta 1 libro para ir al día.')
    expect(ritmoMeta(2, 12, julio).texto).toBe('Te faltan 4 libros para ir al día.')
  })
  it('cumplida, y lo de más es de regalo', () => {
    expect(ritmoMeta(12, 12, julio)).toMatchObject({ cumplida: true, fraccion: 1 })
    expect(ritmoMeta(12, 12, julio).texto).toBe('¡Meta cumplida! Lo que venga es de regalo.')
    expect(ritmoMeta(15, 12, julio).texto).toBe('¡Meta cumplida y 3 de regalo!')
  })
})

describe('tu año en libros', () => {
  it('el mes más lector y los días con lectura', () => {
    const dias = [
      { fecha: '2026-02-03', minutos: 30 },
      { fecha: '2026-02-04', minutos: 0 },
      { fecha: '2026-03-01', minutos: 50 },
      { fecha: '2026-02-20', minutos: 25 },
    ]
    expect(mesConMasMinutos(dias)).toEqual({ mes: 'febrero', minutos: 55 })
    expect(diasConLectura(dias)).toBe(3)
  })
  it('sin lectura no hay mes', () => {
    expect(mesConMasMinutos([{ fecha: '2026-02-03', minutos: 0 }])).toBeNull()
    expect(mesConMasMinutos([])).toBeNull()
  })
})

describe('lo leído por meses', () => {
  it('el día de fin: a mano (00:00 UTC) vale tal cual; uno real, en la hora de la casa', () => {
    expect(fechaDeFin('2026-03-01T00:00:00Z')).toBe('2026-03-01')
    expect(fechaDeFin('2026-03-01T03:00:00Z')).toBe('2026-02-28')
    expect(fechaDeFin(null)).toBeNull()
    expect(fechaDeFin('nunca')).toBeNull()
  })
  it('agrupa por mes, de lo último a lo primero, y lo que no tiene fecha va al final', () => {
    const meses = agruparPorMes([
      { id: 'x', titulo: 'Sin fecha', fechaFin: null },
      { id: 'a', titulo: 'A', autores: ['Ana'], fechaFin: '2026-03-02T15:00:00Z' },
      { id: 'b', titulo: 'B', fechaFin: '2025-12-24T15:00:00Z' },
      { id: 'c', titulo: 'C', fechaFin: '2026-03-28T15:00:00Z' },
    ])
    expect(meses.map((m) => m.titulo)).toEqual(['marzo de 2026', 'diciembre de 2025', 'Sin fecha'])
    expect(meses[0].libros.map((l) => l.id)).toEqual(['c', 'a'])
    expect(meses[0].anio).toBe(2026)
    expect(meses[0].libros[1]).toEqual({ id: 'a', titulo: 'A', autores: ['Ana'], fecha: '2026-03-02' })
    expect(meses[2]).toMatchObject({ clave: 'sin-fecha', anio: null })
    expect(agruparPorMes([])).toEqual([])
  })
})
