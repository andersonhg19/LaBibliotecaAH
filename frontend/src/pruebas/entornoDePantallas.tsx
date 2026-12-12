import React from 'react'

import { type RenderResult, fireEvent } from '@testing-library/react-native'

import * as Auth from '@contextos/AuthContext'
import { PreferenciasProvider } from '@contextos/PreferenciasContext'
import { ThemeProvider } from '@contextos/ThemeContext'

/**
 * Lo que repiten las pruebas de pantallas (0.5.5): la respuesta «correcta» del servidor, los proveedores de tema y
 * preferencias, una navegación de mentira y una sesión abierta. Los `jest.mock` se quedan en cada archivo (jest
 * los sube arriba del todo y no pueden venir de aquí).
 */

export const ok = <T,>(object: T) => ({ correct: true, message: 'OK', errorCode: 0, object })

export const Envoltura: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <ThemeProvider>
    <PreferenciasProvider>{children}</PreferenciasProvider>
  </ThemeProvider>
)

export const navDePrueba = () =>
  ({
    navigate: jest.fn(),
    goBack: jest.fn(),
    canGoBack: () => true,
    addListener: () => () => undefined,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- las pantallas reciben las props de react-navigation
  }) as any

/** Una lectora con la sesión abierta (rol USER). */
export const conSesionAbierta = () =>
  jest.spyOn(Auth, 'useAuth').mockReturnValue({
    user: { userId: '1', name: 'Lectora', email: 'l@casa', roles: ['USER'] },
    token: 't',
    loading: false,
    isAuthenticated: true,
    esAdmin: false,
    login: jest.fn(),
    register: jest.fn(),
    logout: jest.fn(),
    updateUser: jest.fn(),
  })

/**
 * 0.6.0: «Elegir varios» del catálogo vive en su menú «⋯» (antes era una ficha suelta de la fila de herramientas).
 * Lo abre y toca «Elegir varios libros» (o «Terminar de elegir», si ya se estaba eligiendo).
 */
export const elegirVarios = (r: Pick<RenderResult, 'getByTestId'>) => {
  fireEvent.press(r.getByTestId('opciones-catalogo'))
  fireEvent.press(r.getByTestId('seleccionar'))
}
