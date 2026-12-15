import React, { useEffect } from 'react'

import { useFonts } from 'expo-font'
import { StatusBar } from 'expo-status-bar'

import Spinner from '@componentes/atoms/Spinner'
import ErrorBoundary from '@componentes/organisms/ErrorBoundary'
import HojaConfirmacion from '@componentes/organisms/HojaConfirmacion'
import { ToastContainer } from '@componentes/organisms/ToastContainer'
import { BotonSiguienteDeAudifonos } from '@componentes/reproductor/GuardarFrase'
import { AuthProvider } from '@contextos/AuthContext'
import { PreferenciasProvider } from '@contextos/PreferenciasContext'
import { ThemeProvider, useTheme } from '@contextos/ThemeContext'
import { ToastProvider } from '@contextos/ToastContext'
import AppNavigator from '@navegacion/AppNavigator'
import { ponerEstilosGlobales } from '@tema/estilosGlobales'
import { ARCHIVOS_FUENTES_APP } from '@tema/fuentes'
import { vigilarFallosGlobales } from '@utils/fallos'

const Barra: React.FC = () => {
  const { isDark, colors } = useTheme()
  useEffect(() => ponerEstilosGlobales(colors.background), [colors.background])
  return <StatusBar style={isDark ? 'light' : 'dark'} />
}

export default function App() {
  /* 0.7.2: los fallos que nadie atendió van al diario (antes solo a la consola del teléfono). */
  useEffect(() => vigilarFallosGlobales(), [])
  /* Las fuentes de la casa. Si tardan, se espera un instante; si fallan, se
     sigue con las del sistema (mejor leer en Georgia que no leer). */
  const [cargadas, error] = useFonts(ARCHIVOS_FUENTES_APP)

  return (
    <ThemeProvider>
      <ErrorBoundary nombre="App">
        <PreferenciasProvider>
          <AuthProvider>
            <ToastProvider>
              <Barra />
              <BotonSiguienteDeAudifonos />
              {cargadas || error ? <AppNavigator /> : <Spinner fullScreen />}
              <ToastContainer />
              <HojaConfirmacion />
            </ToastProvider>
          </AuthProvider>
        </PreferenciasProvider>
      </ErrorBoundary>
    </ThemeProvider>
  )
}
