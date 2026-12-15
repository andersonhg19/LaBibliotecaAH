import { leerPreferencias } from '@contextos/PreferenciasContext'
import {
  CITAS_RECIENTES,
  LARGO_MINIMO_CITA,
  citasCandidatas,
  cuadernoMarkdown,
  elegirCitaDelDia,
  escaparMd,
  librosDelDia,
  lugarDeLaCita,
  nombreArchivoNotas,
  semilla,
} from '@logica/notas'
import type { AnotacionDTO, EjemplarDTO } from '@tipos'

/*
 * 0.7.1 · Repasar y exportar las citas: el cuaderno en Markdown, el nombre del archivo, la cita del día (determinista,
 * sin repetir las recientes) y los ajustes nuevos.
 */

const libro = (id: string, titulo: string, autores: string[] = []) => ({ id, titulo, autores }) as EjemplarDTO

const nota = (o: Partial<AnotacionDTO> & { id: string }): AnotacionDTO => ({
  ejemplarId: 'ej-1',
  tipo: 'RESALTADO',
  color: '#E8B04B',
  cfi: null,
  fraseInicio: null,
  offsetInicio: 0,
  fraseFin: null,
  offsetFin: 0,
  versionTexto: 1,
  textoCitado: null,
  prefijo: null,
  sufijo: null,
  nota: null,
  capitulo: 0,
  ...o,
})

const LARGA = (n: number) => `Una cita de prueba bastante larga, la número ${n}.`
const HOY = new Date('2026-12-14T15:00:00Z')

describe('Exportar el cuaderno a Markdown', () => {
  const faro = libro('ej-1', 'El faro', ['Ana Pérez'])
  const notas = [
    nota({ id: 'b', capitulo: 2, fraseInicio: 'c002-s00001', textoCitado: 'Llovía.', creado: '2026-12-10T12:00:00Z' }),
    nota({ id: 'a', capitulo: 0, fraseInicio: 'c000-s00003', textoCitado: 'Era de noche.', nota: 'Me gustó' }),
    nota({ id: 'm', capitulo: 1, tipo: 'MARCADOR', textoCitado: null }),
    nota({ id: 'c', capitulo: 2, fraseInicio: 'c002-s00000', textoCitado: 'Primero esto.' }),
  ]

  it('un libro: título y autor arriba, capítulos en orden de lectura, nota y fecha, sin marcadores sueltos', () => {
    const md = cuadernoMarkdown([{ libro: faro, notas }], HOY)
    expect(md.startsWith('# El faro\n\n*Ana Pérez*\n\n## Capítulo 1\n\n> Era de noche.\n\n**Mi nota:** Me gustó')).toBe(
      true,
    )
    expect(md).not.toContain('Capítulo 2\n\n## Capítulo 3') // el capítulo del marcador no sale vacío
    expect(md).not.toContain('## Capítulo 2')
    expect(md.indexOf('Primero esto.')).toBeLessThan(md.indexOf('Llovía.'))
    expect(md).toContain('> Llovía.\n\n_10 dic 2026_')
    expect(md.trimEnd().endsWith('_Exportado de La Biblioteca AH el 14 dic 2026._')).toBe(true)
  })

  it('varios libros: «Mis notas» arriba y cada libro en su sección; los libros sin texto no salen', () => {
    const otro = libro('ej-2', 'Otro', [])
    const vacio = libro('ej-3', 'Solo marcadores')
    const md = cuadernoMarkdown(
      [
        { libro: faro, notas },
        { libro: otro, notas: [nota({ id: 'x', textoCitado: 'Hola.' })] },
        { libro: vacio, notas: [nota({ id: 'y', tipo: 'MARCADOR' })] },
      ],
      HOY,
    )
    expect(md.startsWith('# Mis notas\n\n## El faro')).toBe(true)
    expect(md).toContain('## Otro\n\n### Capítulo 1\n\n> Hola.')
    expect(md).not.toContain('Solo marcadores')
  })

  it('escapa lo que Markdown leería como formato y cita cada línea', () => {
    expect(escaparMd('# no es título *ni* [enlace]')).toBe('\\# no es título \\*ni\\* \\[enlace\\]')
    expect(escaparMd('- no es lista\n1. ni esta')).toBe('\\- no es lista\n1\\. ni esta')
    const md = cuadernoMarkdown([
      { libro: libro('e', 'A_b'), notas: [nota({ id: 'z', textoCitado: 'uno\n\ndos <b>' })] },
    ])
    expect(md).toContain('# A\\_b')
    expect(md).toContain('> uno\n>\n> dos \\<b\\>')
  })
})

describe('El nombre del archivo', () => {
  it('sin tildes, ni espacios, ni signos, con la fecha de la casa', () => {
    expect(nombreArchivoNotas('Cien años de soledad: ¡edición!', HOY)).toBe(
      'notas-cien-anos-de-soledad-edicion-2026-12-14.md',
    )
    expect(nombreArchivoNotas('../../etc/passwd', HOY)).toBe('notas-etc-passwd-2026-12-14.md')
    expect(nombreArchivoNotas('¿¡!?', HOY)).toBe('notas-libro-2026-12-14.md')
    expect(nombreArchivoNotas(null, HOY)).toBe('mis-notas-2026-12-14.md')
  })

  it('no pasa de un largo razonable', () => {
    const n = nombreArchivoNotas('palabra '.repeat(40), HOY)
    expect(n.length).toBeLessThanOrEqual('notas-'.length + 60 + '-2026-12-14.md'.length)
    expect(n).not.toMatch(/--/)
  })
})

describe('La cita del día', () => {
  const l1 = libro('ej-1', 'Uno')
  const l2 = libro('ej-2', 'Dos')
  const grupos = [
    {
      libro: l1,
      notas: [
        nota({ id: 'n1', textoCitado: LARGA(1), fraseInicio: 'c000-s00001' }),
        nota({ id: 'n2', textoCitado: 'corta' }),
        nota({ id: 'n3', tipo: 'MARCADOR', textoCitado: LARGA(3) }),
      ],
    },
    { libro: l2, notas: [nota({ id: 'n4', tipo: 'NOTA', textoCitado: LARGA(4), cfi: 'epubcfi(/6/2)' })] },
  ]

  it('solo valen subrayados y notas con texto de cierto largo', () => {
    expect(citasCandidatas(grupos).map((c) => c.nota.id)).toEqual(['n1', 'n4'])
    expect(LARGO_MINIMO_CITA).toBeGreaterThan('corta'.length)
  })

  it('sin citas no hay cita del día', () => {
    expect(elegirCitaDelDia([], '2026-12-14')).toBeNull()
  })

  it('es la misma todo el día, aunque cambie el orden en que llegan', () => {
    const c = citasCandidatas(grupos)
    const a = elegirCitaDelDia(c, '2026-12-14')
    const b = elegirCitaDelDia([...c].reverse(), '2026-12-14')
    expect(a).toEqual(b)
    expect(a?.dia).toBe('2026-12-14')
  })

  it('rota con los días y no repite las recientes mientras quede alguna nueva', () => {
    const muchas = Array.from({ length: 10 }, (_, i) => ({
      libro: l1,
      nota: nota({ id: `k${i}`, textoCitado: LARGA(i) }),
    }))
    const vistas: string[] = []
    for (let d = 1; d <= 10; d++) {
      const c = elegirCitaDelDia(muchas, `2026-12-${String(d).padStart(2, '0')}`, vistas)
      expect(vistas).not.toContain(c?.anotacionId)
      vistas.unshift(c?.anotacionId as string)
    }
    expect(new Set(vistas).size).toBe(10)
    // Ya salieron todas: vuelve a empezar en vez de quedarse sin cita.
    expect(elegirCitaDelDia(muchas, '2026-12-11', vistas)).not.toBeNull()
    expect(CITAS_RECIENTES).toBeGreaterThanOrEqual(10)
  })

  it('lleva lo necesario para «Ir al lugar»', () => {
    const c = elegirCitaDelDia([citasCandidatas(grupos)[1]], '2026-12-14')
    expect(c).toMatchObject({ ejemplarId: 'ej-2', titulo: 'Dos', texto: LARGA(4), cfi: 'epubcfi(/6/2)' })
    expect(lugarDeLaCita(c!.ejemplarId, c!)).toEqual({ id: 'ej-2', cfi: 'epubcfi(/6/2)' })
    expect(lugarDeLaCita('ej-1', { fraseInicio: 'c000-s00001', cfi: null })).toEqual({
      id: 'ej-1',
      frase: 'c000-s00001',
    })
  })

  it('los libros que se miran cada día son pocos, estables en el día y cambian al siguiente', () => {
    const libros = Array.from({ length: 30 }, (_, i) => libro(`ej-${i}`, `L${i}`))
    const hoy = librosDelDia(libros, '2026-12-14').map((l) => l.id)
    expect(hoy).toHaveLength(8)
    expect(librosDelDia([...libros].reverse(), '2026-12-14').map((l) => l.id)).toEqual(hoy)
    expect(librosDelDia(libros, '2026-12-15').map((l) => l.id)).not.toEqual(hoy)
    expect(semilla('a')).toBe(semilla('a'))
  })
})

describe('Ajustes nuevos', () => {
  it('de fábrica: cita del día visible y «siguiente» pasa de capítulo', () => {
    expect(leerPreferencias(null)).toMatchObject({ citaDelDia: true, botonSiguiente: 'capitulo' })
    expect(leerPreferencias('{"velocidad":1}')).toMatchObject({ citaDelDia: true, botonSiguiente: 'capitulo' })
  })

  it('se respetan los elegidos y un valor raro vuelve al de fábrica', () => {
    expect(leerPreferencias('{"citaDelDia":false,"botonSiguiente":"frase"}')).toMatchObject({
      citaDelDia: false,
      botonSiguiente: 'frase',
    })
    expect(leerPreferencias('{"botonSiguiente":"borrar"}').botonSiguiente).toBe('capitulo')
  })
})
