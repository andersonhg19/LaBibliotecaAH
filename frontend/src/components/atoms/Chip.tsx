import React from 'react'

import { Pressable, StyleSheet, Text, View } from 'react-native'

import Icono from '@componentes/atoms/Icono'
import { useTheme } from '@contextos/ThemeContext'
import { fontSize, fuentes } from '@tema'
import { placaActiva } from '@tema/materiales'
import { web } from '@tema/web'
import { estadoElegible } from '@utils/aria'

interface Props {
  etiqueta: string
  activo?: boolean
  onPress: () => void
  /** Muestra una ✕ para quitarlo (chips de filtros activos). */
  quitable?: boolean
  icono?: string
  /** Rol del chip: casilla (por defecto) o una opción de un grupo (radio). */
  rol?: 'checkbox' | 'radio'
  disabled?: boolean
  accessibilityLabel?: string
  testID?: string
  /** Puede estrecharse y cortar su texto con «…» si la fila no da para más (la etiqueta accesible no se corta). */
  encoger?: boolean
}

/*
 * Una ficha de filtro. Activa no es solo "otro color": lleva una marca ✓ y
 * su estado ARIA (estándar 35, UX-04: aria-checked, no solo accessibilityState).
 *
 * 0.6.0 · UN SOLO «ELEGIDO» EN TODA LA APP: la placa de latón (la de las pestañas y los segmentos), con la tinta del
 * texto de siempre. Antes el chip activo se rellenaba de miel: tres lenguajes para lo mismo.
 */
const Chip: React.FC<Props> = ({
  etiqueta,
  activo = false,
  onPress,
  quitable,
  icono,
  accessibilityLabel,
  testID,
  rol = 'checkbox',
  disabled,
  encoger,
}) => {
  const { colors, isDark } = useTheme()
  const tinta = colors.text
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      {...(quitable ? { accessibilityRole: 'button' as const } : estadoElegible(rol, activo, disabled))}
      accessibilityLabel={accessibilityLabel ?? (quitable ? `Quitar filtro ${etiqueta}` : etiqueta)}
      style={({ pressed }) => [
        styles.chip,
        encoger && styles.encogible,
        {
          backgroundColor: colors.card,
          borderColor: activo ? colors.primaryLight : colors.border,
          opacity: disabled ? 0.55 : pressed ? 0.8 : 1,
        },
        activo && web(placaActiva(isDark)),
        web({ cursor: 'pointer' }),
      ]}
    >
      {activo && !quitable ? <Icono nombre="check" color={tinta} tamano={16} /> : null}
      {icono ? <Icono nombre={icono} color={tinta} tamano={16} /> : null}
      <Text
        style={[styles.texto, encoger && styles.textoEncogible, { color: tinta }, activo && styles.textoActivo]}
        numberOfLines={1}
      >
        {etiqueta}
      </Text>
      {quitable ? (
        <View accessible={false}>
          <Icono nombre="close" color={tinta} tamano={14} />
        </View>
      ) : null}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 22,
    borderWidth: 1,
  },
  encogible: { flexShrink: 1, minWidth: 0 },
  textoEncogible: { flexShrink: 1 },
  texto: { fontSize: fontSize.xs, fontFamily: fuentes.uiMedia, maxWidth: 220 },
  textoActivo: { fontFamily: fuentes.uiSemi },
})

export default Chip
