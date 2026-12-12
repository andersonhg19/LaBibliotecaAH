import React, { useEffect, useState } from 'react'

import { StyleProp, StyleSheet, Text, TextStyle } from 'react-native'

import { SALA_ESCUCHA } from '@componentes/lector/disenoLector'
import { useTheme } from '@contextos/ThemeContext'
import { etiquetaSinConexion, textoSinConexion } from '@logica/leyendo'
import { fontSize, fuentes } from '@tema'
import { type ProgresoSinConexion, escucharSinConexion, progresoSinConexion } from '@utils/sinConexion'

/** El estado de la copia sin conexión de un libro, al día (se suscribe a los cambios). */
export function useSinConexion(ejemplarId: string): ProgresoSinConexion | null {
  const [p, setP] = useState<ProgresoSinConexion | null>(null)
  useEffect(() => {
    let vivo = true
    setP(null)
    Promise.resolve()
      .then(() => progresoSinConexion(ejemplarId))
      .then((x) => {
        if (vivo && x) setP(x)
      })
      .catch(() => {})
    let baja: (() => void) | undefined
    try {
      baja = escucharSinConexion((x) => {
        if (vivo && x?.ejemplarId === ejemplarId) setP(x)
      })
    } catch {
      baja = undefined
    }
    return () => {
      vivo = false
      baja?.()
    }
  }, [ejemplarId])
  return p
}

/*
 * 0.5.0 (C12) · LA MARCA DISCRETA «Sin conexión ✓» / «Descargando 30 %» bajo un
 * libro en «Leyendo». Si no hay copia ni se está haciendo (o el navegador no
 * puede), no ocupa nada: no hay que explicar lo que no pasa.
 */
const MarcaSinConexion: React.FC<{
  ejemplarId: string
  color?: string
  style?: StyleProp<TextStyle>
  /** Dicha corta («↓ 30 %»), para donde hay poco ancho. */
  corta?: boolean
  /** 0.6.0: una marca pequeña sobre la esquina de una portada («✓» o «↓ 30 %»), como en el atril. */
  punto?: boolean
}> = ({ ejemplarId, color, style, corta, punto }) => {
  const { colors } = useTheme()
  const p = useSinConexion(ejemplarId)
  const texto = punto && p?.estado === 'completo' ? '✓' : textoSinConexion(p, corta || punto)
  if (!texto) return null
  if (punto)
    return (
      <Text
        style={[styles.marca, styles.punto, { color: SALA_ESCUCHA.laton }, style]}
        accessibilityLabel={etiquetaSinConexion(p) ?? texto}
        accessibilityLiveRegion="polite"
        numberOfLines={1}
        testID={`sin-conexion-${ejemplarId}`}
      >
        {texto}
      </Text>
    )
  return (
    <Text
      style={[styles.marca, { color: color ?? colors.textSecondary }, style]}
      accessibilityLabel={etiquetaSinConexion(p) ?? texto}
      accessibilityLiveRegion="polite"
      numberOfLines={1}
      testID={`sin-conexion-${ejemplarId}`}
    >
      {texto}
    </Text>
  )
}

const styles = StyleSheet.create({
  marca: { fontFamily: fuentes.uiMedia, fontSize: fontSize.xs, fontVariant: ['lining-nums', 'tabular-nums'] },
  punto: {
    minWidth: 22,
    height: 22,
    lineHeight: 20,
    paddingHorizontal: 6,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: 'rgba(201,162,39,0.7)',
    backgroundColor: 'rgba(20,10,4,0.82)',
    textAlign: 'center',
    overflow: 'hidden',
  },
})

export default MarcaSinConexion
