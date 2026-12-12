import React, { useState } from 'react'

import { Pressable, StyleSheet, Text, View } from 'react-native'

import Icono from '@componentes/atoms/Icono'
import { useTheme } from '@contextos/ThemeContext'
import { fontSize, fuentes } from '@tema'
import { web } from '@tema/web'

interface Props {
  titulo: string
  /** Lo elegido dentro, en una línea («Novela, Poesía»): se lee sin abrirla. */
  resumen?: string
  /** Abierta al montarse (las que tienen algo elegido, y la primera). */
  abierta?: boolean
  children: React.ReactNode
  testID?: string
}

/*
 * 0.6.0 · UNA SECCIÓN PLEGABLE (hoja de filtros). La cabecera dice qué hay y qué llevas elegido; tocarla abre o
 * cierra. Así la hoja de filtros cabe en una pantalla aunque haya cuarenta autores.
 */
const Acordeon: React.FC<Props> = ({ titulo, resumen, abierta = false, children, testID }) => {
  const { colors } = useTheme()
  const [abiertaAhora, setAbierta] = useState(abierta)
  return (
    <View style={[styles.seccion, { borderBottomColor: colors.border }]} testID={testID}>
      <Pressable
        onPress={() => setAbierta((a) => !a)}
        accessibilityRole="button"
        accessibilityState={{ expanded: abiertaAhora }}
        {...({ 'aria-expanded': abiertaAhora } as object)}
        accessibilityLabel={resumen ? `${titulo}: ${resumen}` : titulo}
        testID={testID ? `${testID}-cabecera` : undefined}
        style={({ pressed }) => [styles.cabecera, pressed && { opacity: 0.8 }, web({ cursor: 'pointer' })]}
      >
        <Text style={[styles.titulo, { color: colors.text }]}>{titulo}</Text>
        <Text style={[styles.resumen, { color: colors.textSecondary }]} numberOfLines={1}>
          {resumen ?? ''}
        </Text>
        <Icono nombre={abiertaAhora ? 'up' : 'down'} color={colors.textSecondary} tamano={18} />
      </Pressable>
      {abiertaAhora ? <View style={styles.cuerpo}>{children}</View> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  seccion: { borderBottomWidth: StyleSheet.hairlineWidth },
  cabecera: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  titulo: { fontFamily: fuentes.tituloNegrita, fontSize: fontSize.md },
  resumen: { flex: 1, textAlign: 'right', fontFamily: fuentes.ui, fontSize: fontSize.xs },
  cuerpo: { paddingBottom: 14, gap: 8 },
})

export default Acordeon
