import React from 'react'

import { Pressable, StyleSheet, Text, View } from 'react-native'

import Icono from '@componentes/atoms/Icono'
import { useTheme } from '@contextos/ThemeContext'
import { fontSize, fuentes } from '@tema'
import { placaActiva } from '@tema/materiales'
import { web } from '@tema/web'
import { estadoElegible } from '@utils/aria'

interface Props {
  titulo: string
  onPress: () => void
  icono?: string
  detalle?: string
  /** Si se da, es una opción de un grupo (radio) y la elegida lleva la placa de latón y su ✓. */
  elegida?: boolean
  testID?: string
}

/*
 * 0.6.0 · UNA FILA DE UNA HOJA (ordenar, opciones de la lista): una columna que se lee de un vistazo, en vez de
 * fichas sueltas. Si es una opción de un grupo, la elegida lleva la placa de latón, como todo lo elegido.
 */
const FilaOpcion: React.FC<Props> = ({ titulo, onPress, icono, detalle, elegida, testID }) => {
  const { colors, isDark } = useTheme()
  const esRadio = elegida !== undefined
  return (
    <Pressable
      onPress={onPress}
      {...(esRadio ? estadoElegible('radio', !!elegida) : { accessibilityRole: 'button' as const })}
      accessibilityLabel={detalle ? `${titulo}. ${detalle}` : titulo}
      testID={testID}
      style={({ pressed }) => [
        styles.fila,
        { borderColor: elegida ? colors.primaryLight : 'transparent' },
        elegida && web(placaActiva(isDark)),
        pressed && { opacity: 0.8 },
        web({ cursor: 'pointer' }),
      ]}
    >
      {icono ? <Icono nombre={icono} color={colors.primary} tamano={20} /> : null}
      <View style={styles.textos}>
        <Text style={[styles.titulo, { color: colors.text }, elegida && styles.tituloElegido]}>{titulo}</Text>
        {detalle ? <Text style={[styles.detalle, { color: colors.textSecondary }]}>{detalle}</Text> : null}
      </View>
      {elegida ? <Icono nombre="check" color={colors.text} tamano={18} /> : null}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  fila: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 6,
    borderWidth: 1,
  },
  textos: { flex: 1, gap: 2 },
  titulo: { fontFamily: fuentes.uiMedia, fontSize: fontSize.sm },
  tituloElegido: { fontFamily: fuentes.uiSemi },
  detalle: { fontFamily: fuentes.ui, fontSize: fontSize.xs },
})

export default FilaOpcion
