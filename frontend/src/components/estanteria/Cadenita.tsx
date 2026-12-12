import React, { useState } from 'react'

import { Pressable, StyleSheet, View } from 'react-native'

import Svg, { Defs, Ellipse, LinearGradient, Path, Stop } from 'react-native-svg'

import { useTheme } from '@contextos/ThemeContext'
import { web } from '@tema/web'
import { clicLampara } from '@utils/sonidos'

/** El objetivo táctil de la cadenita (44 px, UX-06), aunque la cadena dibujada sea fina. */
export const TOQUE_CADENITA = 44

/** Lo que dice la cadenita según la sala: con la lámpara encendida (noche) se apaga, y al revés. */
export const etiquetaCadenita = (encendida: boolean) => (encendida ? 'Apagar la lámpara' : 'Encender la lámpara')

interface Props {
  /** Largo de la cadena dibujada (px). */
  largo: number
  testID?: string
}

/*
 * 0.6.1: LA CADENITA DE LA LÁMPARA. Tirar de ella (un toque, o arrastrar el
 * dedo hacia abajo: el área se alarga por debajo) apaga o enciende la lámpara,
 * que en esta casa es pasar de la sala de noche a la de día con el fundido que
 * ya había. La cadena baja y rebota (`bah-tiron`, solo transform) y suena el
 * clic del interruptor. Mantenerla pulsada devuelve la luz a «como el
 * dispositivo». Con «Reducir movimiento» no hay rebote; el cambio es el mismo.
 */
const Cadenita: React.FC<Props> = ({ largo, testID = 'lampara-cadenita' }) => {
  const { isDark, toggleTheme, setModo } = useTheme()
  const [tirones, setTirones] = useState(0)
  const tirar = () => {
    setTirones((n) => n + 1)
    clicLampara()
    toggleTheme()
  }
  return (
    <Pressable
      onPress={tirar}
      onLongPress={() => {
        setTirones((n) => n + 1)
        setModo('sistema')
      }}
      delayLongPress={650}
      hitSlop={{ top: 0, bottom: 28, left: 6, right: 6 }}
      accessibilityRole="button"
      accessibilityLabel={etiquetaCadenita(isDark)}
      accessibilityHint="Mantén pulsado para que la luz siga al dispositivo"
      style={[styles.toque, { height: largo + 12 }, web({ cursor: 'pointer' })]}
      testID={testID}
    >
      <View
        key={tirones}
        style={web(
          tirones
            ? { animationName: 'bah-tiron', animationDuration: '280ms', animationTimingFunction: 'ease-out' }
            : {},
        )}
        testID={`${testID}-cadena`}
      >
        <Svg width={10} height={largo + 8} viewBox={`0 0 10 ${largo + 8}`}>
          <Defs>
            <LinearGradient id="borla" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor="#7A5A14" />
              <Stop offset="0.4" stopColor="#F3DC97" />
              <Stop offset="1" stopColor="#6E5010" />
            </LinearGradient>
          </Defs>
          <Path d={`M5 0 L5 ${largo}`} stroke="#C9A227" strokeWidth={1.1} strokeDasharray="1.6 1.4" />
          <Ellipse cx="5" cy={largo + 3.5} rx="2.8" ry="3.6" fill="url(#borla)" />
        </Svg>
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  toque: { width: TOQUE_CADENITA, minHeight: 44, alignItems: 'center', justifyContent: 'flex-start' },
})

export default Cadenita
