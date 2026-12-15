import React from 'react'

import { StyleSheet, View } from 'react-native'

import Button from '@componentes/atoms/Button'
import Icono from '@componentes/atoms/Icono'
import AppText from '@componentes/atoms/Text'
import { useTheme } from '@contextos/ThemeContext'
import { MENSAJE_SIN_RED } from '@hooks/useCarga'
import { spacing } from '@tema'

interface EstadoErrorProps {
  mensaje: string
  onReintentar: () => void
  titulo?: string
  /** Qué decir si el mensaje solo repite el título (W-05). */
  pista?: string
}

const PISTA_POR_DEFECTO = 'Inténtalo de nuevo en un momento. Si sigue igual, vuelve al inicio.'
const normal = (t: string) =>
  t
    .trim()
    .replace(/[.…!]+$/, '')
    .toLocaleLowerCase('es')

/**
 * 0.7.2 (QA web W-05, «una sola voz»): título corto y debajo algo útil. Si el mensaje dice lo mismo que el título
 * («No se pudo abrir el libro. / No se pudo abrir el libro.»), en su lugar va la pista.
 */
export function mensajeConPista(titulo: string, mensaje: string, pista = PISTA_POR_DEFECTO): string {
  return normal(mensaje) === normal(titulo) ? pista : mensaje
}

/*
 * El gemelo malvado de EmptyState: un fallo NO se ve igual que "aún no hay
 * libros". Siempre dice el motivo y siempre ofrece Reintentar.
 */
const EstadoError: React.FC<EstadoErrorProps> = ({ mensaje, onReintentar, titulo = 'No se pudo cargar', pista }) => {
  const { colors } = useTheme()
  /* 0.7.2: sin red no es un fallo de la cuenta ni de seguridad (el escudo rojo lo parecía): una nube tachada, el
     aviso en tono tranquilo y que se reintenta solo (useCarga); el botón queda para no esperar. */
  const sinRed = mensaje === MENSAJE_SIN_RED
  return (
    <View style={styles.container} testID={sinRed ? 'estado-sin-red' : 'estado-error'} accessibilityRole="alert">
      <Icono nombre={sinRed ? 'sinRed' : 'shield'} color={sinRed ? colors.textSecondary : colors.danger} tamano={48} />
      <AppText variant="subtitle" align="center" style={styles.titulo}>
        {sinRed ? 'Sin conexión' : titulo}
      </AppText>
      <AppText
        variant="body"
        color={sinRed ? colors.textSecondary : colors.danger}
        align="center"
        style={styles.mensaje}
      >
        {sinRed ? mensaje : mensajeConPista(titulo, mensaje, pista)}
      </AppText>
      <Button title={sinRed ? 'Reintentar ahora' : 'Reintentar'} onPress={onReintentar} variant="outline" />
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl, gap: spacing.sm },
  titulo: { marginTop: spacing.sm },
  mensaje: { marginBottom: spacing.md },
})

export default EstadoError
