import React from 'react'

import { Text } from 'react-native'

import { fireEvent, render, waitFor } from '@testing-library/react-native'

import { escalaCinta } from '@componentes/estanteria/Atril'
import Cadenita, { etiquetaCadenita } from '@componentes/estanteria/Cadenita'
import Lomo from '@componentes/estanteria/Lomo'
import Mueble from '@componentes/estanteria/Mueble'
import { debeCerrarHoja, empiezaArrastreHoja } from '@componentes/molecules/Hoja'
import { TINTA_LACRE } from '@componentes/molecules/SelloLacre'
import { useTheme } from '@contextos/ThemeContext'
import {
  CUEROS,
  CUEROS_ORIGINALES,
  DORADOS,
  colorLomo,
  encuadernacionLomo,
  hash,
  oscurecer,
  tejueloDe,
} from '@logica/lomos'
import { estamparPrimeraVez, selloDeLeido } from '@logica/sello'
import { paleta } from '@tema/colors'
import { contraste } from '@tema/contraste'
import type { EjemplarDTO } from '@tipos'

import { Envoltura } from '../pruebas/entornoDePantallas'

/**
 * ============================================================================
 * 0.6.1 · UNA BIBLIOTECA DE CLASE: LA LÁMPARA, LAS ENCUADERNACIONES, LA CINTA, EL LACRE Y LAS HOJAS
 * ============================================================================
 * La lámpara se apaga tirando de la cadenita (mantenerla pulsada vuelve a «como el dispositivo»); los lomos tienen
 * tres oficios de encuadernación estables por libro (cuero, tela con tejuelo, medio cuero) en una gama de 16 cueros
 * oscuros; la cinta del atril crece con el avance; un leído lleva su sello de lacre; y las hojas se bajan con el dedo.
 */

const libro = (id: string, titulo = 'Platero y yo') => ({ id, titulo, autores: ['Juan Ramón Jiménez'] }) as EjemplarDTO

describe('la cadenita de la lámpara', () => {
  /** Lo que dice la sala en cada momento (noche = lámpara encendida). */
  const Sala: React.FC = () => {
    const { isDark, modo } = useTheme()
    return <Text>{`${isDark ? 'noche' : 'dia'}|${modo}`}</Text>
  }
  const montar = () =>
    render(
      <Envoltura>
        <Cadenita largo={16} />
        <Sala />
      </Envoltura>,
    )

  it('tirar de ella enciende la lámpara (pasa a la sala de noche) y la vuelve a apagar', async () => {
    const r = montar()
    /* En las pruebas el dispositivo está «de día»: la lámpara empieza apagada. */
    await waitFor(() => expect(r.getByLabelText(etiquetaCadenita(false))).toBeTruthy())
    fireEvent.press(r.getByTestId('lampara-cadenita'))
    await waitFor(() => expect(r.getByText('noche|noche')).toBeTruthy())
    expect(r.getByLabelText('Apagar la lámpara')).toBeTruthy()
    fireEvent.press(r.getByTestId('lampara-cadenita'))
    await waitFor(() => expect(r.getByText('dia|dia')).toBeTruthy())
  })

  it('mantenerla pulsada devuelve la luz a «como el dispositivo»', async () => {
    const r = montar()
    fireEvent.press(r.getByTestId('lampara-cadenita'))
    await waitFor(() => expect(r.getByText('noche|noche')).toBeTruthy())
    fireEvent(r.getByTestId('lampara-cadenita'), 'longPress')
    await waitFor(() => expect(r.getByText(/\|sistema$/)).toBeTruthy())
  })

  it('el mueble del teléfono lleva la cadenita, con su objetivo táctil de 44 px', () => {
    const r = render(
      <Envoltura>
        <Mueble>{null}</Mueble>
      </Envoltura>,
    )
    const c = r.getByTestId('lampara-cadenita')
    expect(c.props.accessibilityRole ?? c.props.role).toBe('button')
    expect(JSON.stringify(c.props.style)).toMatch(/"width":44/)
  })
})

describe('las encuadernaciones de los lomos', () => {
  const ids = Array.from({ length: 200 }, (_, i) => `ej-${i}`)

  it('son estables por libro y salen las tres (la mitad, cuero liso)', () => {
    const una = ids.map((id) => encuadernacionLomo({ id }))
    expect(ids.map((id) => encuadernacionLomo({ id }))).toEqual(una)
    const cuenta = (e: string) => una.filter((x) => x === e).length
    expect(cuenta('tela')).toBeGreaterThan(20)
    expect(cuenta('medio')).toBeGreaterThan(20)
    expect(cuenta('cuero')).toBeGreaterThan(cuenta('tela'))
  })

  it('16 cueros oscuros, sin repetir; el tejuelo nunca es del color del lomo', () => {
    expect(CUEROS).toHaveLength(16)
    expect(new Set(CUEROS).size).toBe(16)
    for (const c of CUEROS) expect(tejueloDe(c)).not.toBe(c)
  })

  it('la mayoría de los libros conserva el color de lomo de antes de la 0.6.1 (los 10 cueros de siempre no se mueven)', () => {
    const antes = (id: string, titulo: string) => CUEROS[hash(`${titulo}|${id}`) % CUEROS_ORIGINALES]
    const muestra = Array.from({ length: 400 }, (_, i) => ({ id: `ej-${i}`, titulo: `Libro ${i}` }))
    const iguales = muestra.filter((l) => colorLomo(l) === antes(l.id, l.titulo)).length
    expect(iguales / muestra.length).toBeGreaterThan(0.55)
    // Un libro concreto que ya existía: mismo cuero que en la 0.6.0.
    const platero = muestra.find((l) => hash(`${l.titulo}|${l.id}`) % CUEROS.length < CUEROS_ORIGINALES) as {
      id: string
      titulo: string
    }
    expect(colorLomo(platero)).toBe(antes(platero.id, platero.titulo))
    // Y los cueros nuevos también salen.
    expect(muestra.some((l) => CUEROS.indexOf(colorLomo(l) as (typeof CUEROS)[number]) >= CUEROS_ORIGINALES)).toBe(true)
  })

  it.each(CUEROS.flatMap((c) => DORADOS.map((d) => [d, tejueloDe(c)])))(
    'el dorado %s se lee sobre el tejuelo %s (4,5:1)',
    (d, t) => expect(contraste(d, t)).toBeGreaterThanOrEqual(4.5),
  )

  it('las puntas del medio cuero son el mismo cuero, más hondo', () => {
    expect(oscurecer('#6B1F2A')).toBe('#46141B')
    expect(oscurecer('#000000')).toBe('#000000')
  })

  it('un lomo de tela lleva tejuelo; uno de una colección con color propio es siempre cuero liso', () => {
    const tela = ids.find((id) => encuadernacionLomo({ id }) === 'tela') as string
    const r = render(<Lomo libro={libro(tela)} />)
    expect(r.getByTestId(`lomo-tela-${tela}`)).toBeTruthy()
    expect(r.getByTestId(`lomo-tejuelo-${tela}`)).toBeTruthy()
    const r2 = render(<Lomo libro={libro(tela)} colorFijo="#2F4A3A" />)
    expect(r2.getByTestId(`lomo-cuero-${tela}`)).toBeTruthy()
    expect(r2.queryByTestId(`lomo-tejuelo-${tela}`)).toBeNull()
  })
})

describe('la cinta del atril y el sello de lacre', () => {
  it('la cinta asoma más cuanto más llevas (18 px al empezar, 52 al terminar)', () => {
    expect(escalaCinta(0)).toBeCloseTo(18 / 52, 2)
    expect(escalaCinta(100)).toBe(1)
    expect(escalaCinta(50)).toBeGreaterThan(escalaCinta(10))
    expect(escalaCinta(140)).toBe(1)
  })

  it('el sello solo existe en un leído con fecha de fin, con el mes corto', () => {
    expect(selloDeLeido({ estado: 'LEIDO', fechaFin: '2026-10-21T15:00:00Z' })).toEqual({ mes: 'oct', anio: '2026' })
    expect(selloDeLeido({ estado: 'LEIDO', fechaFin: '2025-01-02' })).toEqual({ mes: 'ene', anio: '2025' })
    expect(selloDeLeido({ estado: 'LEYENDO', fechaFin: '2026-10-21' })).toBeNull()
    expect(selloDeLeido({ estado: 'LEIDO', fechaFin: null })).toBeNull()
  })

  it('se estampa solo la primera vez que se ve en el dispositivo', () => {
    const datos: Record<string, string> = {}
    const almacen = { getItem: (k: string) => datos[k] ?? null, setItem: (k: string, v: string) => void (datos[k] = v) }
    expect(estamparPrimeraVez('ej-1', almacen)).toBe(true)
    expect(estamparPrimeraVez('ej-1', almacen)).toBe(false)
    expect(estamparPrimeraVez('ej-2', almacen)).toBe(true)
  })

  it('la tinta del lacre se lee sobre el burdeos', () => {
    expect(contraste(TINTA_LACRE, paleta.burdeos)).toBeGreaterThanOrEqual(4.5)
  })
})

describe('tirar de una hoja para cerrarla', () => {
  it('cierra si se baja un cuarto de la hoja o con un tirón rápido; un arrastre corto la devuelve', () => {
    expect(debeCerrarHoja(200, 0.1, 700)).toBe(true)
    expect(debeCerrarHoja(60, 0.2, 700)).toBe(false)
    expect(debeCerrarHoja(40, 1.4, 700)).toBe(true)
    expect(debeCerrarHoja(10, 2, 700)).toBe(false)
    expect(debeCerrarHoja(90, 0, 200)).toBe(true)
  })

  it('solo empieza con un gesto claramente hacia abajo (no lateral ni hacia arriba)', () => {
    expect(empiezaArrastreHoja(2, 20)).toBe(true)
    expect(empiezaArrastreHoja(30, 20)).toBe(false)
    expect(empiezaArrastreHoja(0, -30)).toBe(false)
    expect(empiezaArrastreHoja(0, 5)).toBe(false)
  })
})
