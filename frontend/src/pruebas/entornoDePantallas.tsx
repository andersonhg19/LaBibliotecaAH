import React from 'react'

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
