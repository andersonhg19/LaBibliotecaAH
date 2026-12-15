import React, { useEffect, useState } from 'react'

import { Pressable, StyleSheet, Text } from 'react-native'

import Icono from '@componentes/atoms/Icono'
import { useTheme } from '@contextos/ThemeContext'
import { librosService } from '@servicios/bibliotecaService'
import { fontSize, fuentes } from '@tema'
import { web } from '@tema/web'
import type { SugerenciaDatosDTO } from '@tipos'

interface Props {
  ejemplarId: string
  /** Cambia cuando se aplican o descartan datos: se vuelve a preguntar. */
  version: number
  onRevisar: (s: SugerenciaDatosDTO) => void
}

/*
 * 0.7.2 · «ENCONTRAMOS DATOS PARA ESTE LIBRO · REVISAR». Al subir un libro, la biblioteca rellena sola los huecos
 * cuando está segura; si solo encontró algo parecido, lo deja aquí, discreto, para que tú decidas. Sin sugerencia
 * (lo normal) no ocupa nada.
 */
const AvisoSugerencia: React.FC<Props> = ({ ejemplarId, version, onRevisar }) => {
  const { colors } = useTheme()
  const [sugerencia, setSugerencia] = useState<SugerenciaDatosDTO | null>(null)

  useEffect(() => {
    let vivo = true
    setSugerencia(null)
    Promise.resolve()
      .then(() => librosService.sugerenciaDatos(ejemplarId))
      .then((r) => vivo && r?.correct && setSugerencia(r.object ?? null))
      .catch((e) => console.warn('[ficha] sugerencia de datos', e))
    return () => {
      vivo = false
    }
  }, [ejemplarId, version])

  if (!sugerencia) return null
  return (
    <Pressable
      onPress={() => onRevisar(sugerencia)}
      accessibilityRole="button"
      accessibilityLabel="Encontramos datos para este libro. Revisar"
      accessibilityHint={sugerencia.motivo}
      testID="aviso-sugerencia"
      style={[styles.aviso, { borderColor: colors.border, backgroundColor: colors.card }, web({ cursor: 'pointer' })]}
    >
      <Icono nombre="search" color={colors.primary} tamano={16} />
      <Text style={[styles.texto, { color: colors.textSecondary }]} numberOfLines={2}>
        Encontramos datos para este libro
        <Text style={[styles.accion, { color: colors.primary }]}> · Revisar</Text>
      </Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  aviso: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
    gap: 8,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  texto: { flex: 1, fontFamily: fuentes.ui, fontSize: fontSize.sm },
  accion: { fontFamily: fuentes.uiMedia },
})

export default AvisoSugerencia
