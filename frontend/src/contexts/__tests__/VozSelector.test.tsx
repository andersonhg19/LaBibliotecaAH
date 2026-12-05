import React from 'react'

import { Text } from 'react-native'

import { act, render } from '@testing-library/react-native'

import { motor, useVozSel } from '@contextos/VozContext'
import type { EstadoVoz } from '@utils/motorAudio'

/*
 * AUDITORÍA 2026-12-05 · H13: mientras suena la voz, el motor avisa unas 4 veces por segundo (cada `timeupdate`).
 * El lector (1500 líneas) y los avisos solo necesitan saber QUÉ libro suena: con `useVozSel` no se vuelven a
 * pintar con cada avance del audio, solo cuando cambia lo que eligen.
 */

const poner = (p: Partial<EstadoVoz>) => (motor as unknown as { poner: (x: Partial<EstadoVoz>) => void }).poner(p)

describe('H13 · useVozSel', () => {
  it('no re-pinta con cada avance del audio; sí cuando cambia lo elegido', () => {
    let pintadas = 0
    const Sonda = () => {
      pintadas++
      const libro = useVozSel((v) => (v.libro && v.fase !== 'inactivo' ? v.libro.ejemplarId : null))
      return <Text>{libro ?? 'nada'}</Text>
    }
    const r = render(<Sonda />)
    expect(r.getByText('nada')).toBeTruthy()
    const antes = pintadas

    act(() => poner({ posicion: 1 }))
    act(() => poner({ posicion: 2 }))
    act(() => poner({ posicion: 3 }))
    expect(pintadas).toBe(antes)

    act(() =>
      poner({
        libro: { ejemplarId: 'e1', titulo: 'T', autores: [], portadaUrl: null, capitulos: [] } as EstadoVoz['libro'],
        fase: 'reproduciendo',
      }),
    )
    expect(r.getByText('e1')).toBeTruthy()
    expect(pintadas).toBe(antes + 1)

    act(() => poner({ posicion: 4 }))
    expect(pintadas).toBe(antes + 1)
    act(() => poner({ libro: null, fase: 'inactivo' }))
  })
})
