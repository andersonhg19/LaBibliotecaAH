/*
 * 0.7.2 · «SE PIERDE LA SESIÓN Y SALE UN BOTÓN DE RECARGAR». Sin red no es un fallo de la cuenta: la tarjeta lo
 * dice con calma (nube tachada, «Sin conexión», «Reintentar ahora») en vez del escudo rojo; y lo que captura un
 * ErrorBoundary va al diario (antes solo a la consola del teléfono).
 */
import React from 'react'

import { Text } from 'react-native'

import { fireEvent, render } from '@testing-library/react-native'

import EstadoError from '@componentes/molecules/EstadoError'
import ErrorBoundary from '@componentes/organisms/ErrorBoundary'
import { MENSAJE_SIN_RED } from '@hooks/useCarga'
import * as Diario from '@utils/diario'
import { olvidarFallosAnotados } from '@utils/fallos'

import { Envoltura } from '../../pruebas/entornoDePantallas'

describe('0.7.2 · sin red y fallos de pantalla', () => {
  it('sin red: «Sin conexión», el aviso de que se reintenta y «Reintentar ahora» (no el escudo de error)', () => {
    const reintentar = jest.fn()
    const r = render(<EstadoError mensaje={MENSAJE_SIN_RED} onReintentar={reintentar} />, { wrapper: Envoltura })
    expect(r.getByTestId('estado-sin-red')).toBeTruthy()
    expect(r.queryByTestId('estado-error')).toBeNull()
    expect(r.getByText('Sin conexión')).toBeTruthy()
    expect(r.getByText(MENSAJE_SIN_RED)).toBeTruthy()
    fireEvent.press(r.getByText('Reintentar ahora'))
    expect(reintentar).toHaveBeenCalled()
  })

  it('cualquier otro fallo sigue siendo «No se pudo cargar» con su motivo', () => {
    const r = render(<EstadoError mensaje="Sin permiso" onReintentar={() => {}} />, { wrapper: Envoltura })
    expect(r.getByTestId('estado-error')).toBeTruthy()
    expect(r.getByText('No se pudo cargar')).toBeTruthy()
  })

  it('lo que captura un ErrorBoundary va al diario como «fallo-pantalla», con el nombre de la pantalla', () => {
    olvidarFallosAnotados()
    const anotar = jest.spyOn(Diario, 'anotarDiario').mockImplementation(() => {})
    const consola = jest.spyOn(console, 'error').mockImplementation(() => {})
    const Rompe = () => {
      throw new TypeError("Cannot read properties of null (reading 'style')")
    }
    const r = render(
      <ErrorBoundary nombre="Lector">
        <Rompe />
        <Text>nunca</Text>
      </ErrorBoundary>,
      { wrapper: Envoltura },
    )
    expect(r.getByTestId('limite-de-errores')).toBeTruthy()
    const llamada = anotar.mock.calls.find((c) => c[0] === 'fallo-pantalla')
    expect(llamada?.[1]?.detalle).toMatch(/^Lector: TypeError: Cannot read properties of null/)
    anotar.mockRestore()
    consola.mockRestore()
  })
})
