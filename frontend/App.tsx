import React, { useEffect } from 'react'

/* Cada peso por su ruta (auditoría H03): importar el paquete entero metía en la web TODOS sus pesos (unos 30
   archivos .ttf) aunque solo se usan estos ocho. */
import { CormorantGaramond_500Medium_Italic } from '@expo-google-fonts/cormorant-garamond/500Medium_Italic'
import { CormorantGaramond_600SemiBold } from '@expo-google-fonts/cormorant-garamond/600SemiBold'
import { CormorantGaramond_700Bold } from '@expo-google-fonts/cormorant-garamond/700Bold'
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular'
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium'
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold'
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold'
import { Literata_400Regular } from '@expo-google-fonts/literata/400Regular'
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
  const [cargadas, error] = useFonts({
    CormorantGaramond_500Medium_Italic,
    CormorantGaramond_600SemiBold,
    CormorantGaramond_700Bold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Literata_400Regular,
  })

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
