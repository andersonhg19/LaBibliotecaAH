import React from 'react'

import { Pressable, StyleSheet, View } from 'react-native'

import Icono from '@componentes/atoms/Icono'
import AppText from '@componentes/atoms/Text'
import { useTheme } from '@contextos/ThemeContext'
import { spacing } from '@tema'

interface Props {
  /** Lo que se ve es la última estantería guardada (no la de ahora). */
  copia: boolean
  onReintentar: () => void
}

/**
 * 0.7.2 (QA web W-01): una píldora de pergamino, no un escudo rojo. Sin red casi siempre es la VPN despertando: lo
 * que hay sigue a la vista, la carga se reintenta sola (useCarga) y tocar la píldora lo intenta ya.
 */
const AvisoSinRed: React.FC<Props> = ({ copia, onReintentar }) => {
  const { colors } = useTheme()
  const texto = copia ? 'Sin conexión · mostrando lo último' : 'Sin conexión · reintentando…'
  return (
    <View style={styles.fila} accessibilityLiveRegion="polite">
      <Pressable
        onPress={onReintentar}
        accessibilityRole="button"
        accessibilityLabel={`${texto}. Tocar para reintentar ahora`}
        testID="aviso-sin-red"
        style={({ pressed }) => [
          styles.pildora,
          { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.8 : 1 },
        ]}
      >
        <Icono nombre="sinRed" color={colors.textSecondary} tamano={16} />
        <AppText variant="caption" color={colors.textSecondary}>
          {texto}
        </AppText>
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  fila: { alignItems: 'center', paddingVertical: spacing.xs },
  pildora: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: 22,
    borderWidth: 1,
  },
})

export default AvisoSinRed
