import React from 'react'

import { DimensionValue, StyleSheet, View, ViewStyle } from 'react-native'

import { useTheme } from '@contextos/ThemeContext'
import { web } from '@tema/web'

/*
 * ESQUELETOS DE CARGA (F3, propuesta #4 de la auditoría UX). Mientras llegan
 * los datos se pinta la silueta de lo que viene —lomos en la balda, portadas
 * 2:3, la tapa y el título de la ficha— con un brillo de madera que la recorre
 * (`bah-brillo`, CSS global). Así no hay salto de «nada» a «todo». Con «Reducir
 * movimiento», el CSS global apaga el brillo y queda solo la silueta.
 *
 * No se anuncian uno a uno: el contenedor dice «Cargando…» una vez.
 */

interface PlacaProps {
  ancho: DimensionValue
  alto: number
  radio?: number
  style?: ViewStyle
}

/** Un trozo de silueta. */
export const Placa: React.FC<PlacaProps> = ({ ancho, alto, radio = 6, style }) => {
  const { colors, isDark } = useTheme()
  const base = isDark ? 'rgba(243,233,210,0.07)' : 'rgba(74,46,28,0.08)'
  const brillo = isDark ? 'rgba(243,233,210,0.14)' : 'rgba(255,250,240,0.55)'
  return (
    <View
      style={[
        { width: ancho, height: alto, borderRadius: radio, backgroundColor: colors.border, opacity: 0.55 },
        web({
          backgroundColor: base,
          opacity: 1,
          backgroundImage: `linear-gradient(100deg, ${base} 30%, ${brillo} 50%, ${base} 70%)`,
          backgroundSize: '200% 100%',
          animationName: 'bah-brillo',
          animationDuration: '1.2s',
          animationTimingFunction: 'ease-in-out',
          animationIterationCount: 'infinite',
        }),
        style,
      ]}
    />
  )
}

/*
 * 'reproductor' (portada, capítulo y la barra de controles), 'pagina' (renglones de un libro abierto) y 'lista'
 * (notas, filas) llegaron con la magia de la UI: antes esas pantallas enseñaban una rueda que gira.
 */
type Variante = 'ficha' | 'portadas' | 'baldas' | 'reproductor' | 'pagina' | 'lista'

/** Anchos de los renglones de una página (el último, corto: fin de párrafo). */
export const RENGLONES = ['100%', '96%', '98%', '92%', '97%', '64%', '100%', '94%', '99%', '90%', '96%', '58%'] as const

/** La silueta de una pantalla entera mientras carga. */
const Esqueleto: React.FC<{ variante: Variante; ancho?: number; testID?: string }> = ({
  variante,
  ancho = 390,
  testID,
}) => {
  const contenedor = {
    accessible: true,
    accessibilityRole: 'progressbar' as const,
    accessibilityLabel: 'Cargando…',
    testID: testID ?? `esqueleto-${variante}`,
  }
  if (variante === 'ficha') {
    const anchoTapa = ancho >= 720 ? 220 : Math.min(200, ancho * 0.52)
    const fila = ancho >= 720
    return (
      <View {...contenedor} style={[styles.ficha, fila && styles.fichaFila]}>
        <View style={styles.tapa}>
          <Placa ancho={anchoTapa} alto={Math.round(anchoTapa * 1.5)} radio={4} />
        </View>
        <View style={[styles.datos, fila && styles.datosFila]}>
          <Placa ancho="80%" alto={34} style={styles.centro} />
          <Placa ancho="55%" alto={22} style={styles.centro} />
          <Placa ancho="40%" alto={14} style={styles.centro} />
          <Placa ancho="100%" alto={44} radio={12} />
          <View style={styles.botones}>
            <Placa ancho="48%" alto={52} radio={12} />
            <Placa ancho="48%" alto={52} radio={12} />
          </View>
        </View>
      </View>
    )
  }
  if (variante === 'portadas') {
    const columnas = ancho >= 1100 ? 6 : ancho >= 720 ? 4 : 2
    const w = Math.min(150, (ancho - 32 - (columnas - 1) * 16) / columnas)
    return (
      <View {...contenedor} style={styles.rejilla}>
        {Array.from({ length: columnas * 2 }, (_, i) => (
          <View key={i} style={{ width: w, gap: 8 }}>
            <Placa ancho={w} alto={Math.round(w * 1.5)} radio={4} />
            <Placa ancho="85%" alto={14} />
            <Placa ancho="55%" alto={12} />
          </View>
        ))}
      </View>
    )
  }
  if (variante === 'reproductor') {
    const tapa = Math.round(Math.min(220, ancho * 0.55))
    return (
      <View {...contenedor} style={styles.reproductor}>
        <Placa ancho={tapa} alto={Math.round(tapa * 1.5)} radio={4} style={styles.centro} />
        <Placa ancho="60%" alto={26} style={styles.centro} />
        <Placa ancho="38%" alto={18} style={styles.centro} />
        <Placa ancho="100%" alto={8} radio={4} style={styles.riel} />
        <View style={styles.mandos}>
          <Placa ancho={36} alto={36} radio={18} />
          <Placa ancho={72} alto={72} radio={36} />
          <Placa ancho={36} alto={36} radio={18} />
        </View>
      </View>
    )
  }
  if (variante === 'pagina') {
    return (
      <View {...contenedor} style={styles.pagina}>
        <Placa ancho="45%" alto={24} style={styles.centro} />
        {RENGLONES.map((w, i) => (
          <Placa key={i} ancho={w} alto={14} radio={4} />
        ))}
      </View>
    )
  }
  if (variante === 'lista') {
    return (
      <View {...contenedor} style={styles.lista}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={styles.filaLista}>
            <Placa ancho="70%" alto={16} />
            <Placa ancho="100%" alto={12} />
            <Placa ancho="45%" alto={12} />
          </View>
        ))}
      </View>
    )
  }
  // Baldas: lomos de alturas distintas sobre dos estantes.
  const altos = [148, 132, 156, 140, 126, 152, 136, 160, 130, 146]
  return (
    <View {...contenedor} style={styles.baldas}>
      {[0, 1].map((b) => (
        <View key={b} style={styles.balda}>
          {altos.slice(0, Math.max(5, Math.floor((ancho - 32) / 52))).map((h, i) => (
            <Placa key={i} ancho={44} alto={h - b * 8} radio={3} />
          ))}
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  ficha: { padding: 16, gap: 16, alignItems: 'center', width: '100%', maxWidth: 980, alignSelf: 'center' },
  fichaFila: { flexDirection: 'row', alignItems: 'flex-start', gap: 32 },
  tapa: { padding: 24 },
  datos: { width: '100%', gap: 12, alignItems: 'stretch' },
  datosFila: { flex: 1, paddingTop: 12 },
  centro: { alignSelf: 'center' },
  botones: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  rejilla: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, padding: 16 },
  baldas: { gap: 28, padding: 16 },
  balda: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, overflow: 'hidden' },
  reproductor: { gap: 14, padding: 24, width: '100%', maxWidth: 640, alignSelf: 'center' },
  riel: { marginTop: 24 },
  mandos: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 28 },
  pagina: { gap: 12, padding: 24, width: '100%', maxWidth: 680, alignSelf: 'center' },
  lista: { gap: 20, paddingVertical: 8, width: '100%' },
  filaLista: { gap: 8 },
})

export default Esqueleto
