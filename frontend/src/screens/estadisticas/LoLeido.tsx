import React, { useState } from 'react'

import { Pressable, StyleSheet, Text, View } from 'react-native'

import Button from '@componentes/atoms/Button'
import AppText from '@componentes/atoms/Text'
import { useTheme } from '@contextos/ThemeContext'
import { diaLegible } from '@logica/estadisticas'
import type { MesLeido } from '@logica/metaAnual'
import { fontSize, fuentes } from '@tema'
import { web } from '@tema/web'

/*
 * LO QUE HAS LEÍDO, Y CUÁNDO (dentro de «Tus lecturas»; el resumen no sale en la
 * entrada a propósito: es una sala a la que se entra queriendo). Los libros de
 * «Leídos» —la misma consulta y el mismo orden por fecha de fin que la pestaña
 * del catálogo— agrupados por mes. Se ven los meses de este año; los años
 * anteriores, al pedirlo. Cada libro abre su ficha.
 */

interface Props {
  meses: MesLeido[]
  anio: number
  onAbrir: (id: string) => void
}

const LoLeido: React.FC<Props> = ({ meses, anio, onAbrir }) => {
  const { colors } = useTheme()
  const [todo, setTodo] = useState(false)
  const deEsteAnio = meses.filter((m) => m.anio === anio)
  // Si este año aún no hay nada, se enseña todo desde el principio (no una caja vacía con un botón).
  const visibles = todo || !deEsteAnio.length ? meses : deEsteAnio
  const ocultos = meses.length - visibles.length
  const total = meses.reduce((n, m) => n + m.libros.length, 0)

  return (
    <View style={styles.caja} testID="lo-leido">
      <AppText variant="subtitle" nivel={2}>
        Lo que has leído
      </AppText>
      <Text style={[styles.detalle, { color: colors.textSecondary }]}>
        {total === 1 ? '1 libro terminado' : `${total} libros terminados`}, del último al primero.
      </Text>
      {visibles.map((m) => (
        <View key={m.clave} style={styles.mes} testID={`mes-${m.clave}`}>
          <Text style={[styles.mesTitulo, { color: colors.primary }]} accessibilityRole="header">
            {m.titulo} · {m.libros.length}
          </Text>
          {m.libros.map((l) => (
            <Pressable
              key={l.id}
              onPress={() => onAbrir(l.id)}
              accessibilityRole="button"
              accessibilityLabel={`${l.titulo}${l.autores.length ? `, de ${l.autores.join(', ')}` : ''}${l.fecha ? `. Terminado el ${diaLegible(l.fecha)}` : ''}. Abrir la ficha`}
              style={({ pressed }) => [
                styles.libro,
                { borderBottomColor: colors.border },
                pressed && { opacity: 0.7 },
                web({ cursor: 'pointer' }),
              ]}
            >
              <View style={styles.textos}>
                <Text style={[styles.titulo, { color: colors.text }]} numberOfLines={2}>
                  {l.titulo || 'Sin título'}
                </Text>
                {l.autores.length ? (
                  <Text style={[styles.detalle, { color: colors.textMuted }]} numberOfLines={1}>
                    {l.autores.join(', ')}
                  </Text>
                ) : null}
              </View>
              <Text style={[styles.detalle, { color: colors.textSecondary }]}>
                {l.fecha ? diaLegible(l.fecha) : '—'}
              </Text>
            </Pressable>
          ))}
        </View>
      ))}
      {ocultos > 0 ? (
        <Button
          title={`Ver los años anteriores (${ocultos} ${ocultos === 1 ? 'mes' : 'meses'})`}
          variant="ghost"
          onPress={() => setTodo(true)}
          testID="leido-ver-todo"
        />
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  caja: { gap: 10 },
  mes: { gap: 0, marginTop: 6 },
  mesTitulo: { fontFamily: fuentes.uiMedia, fontSize: fontSize.sm, marginBottom: 4, fontVariant: ['lining-nums'] },
  libro: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 48,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  textos: { flex: 1, paddingVertical: 6 },
  titulo: { fontFamily: fuentes.titulo, fontSize: fontSize.md, fontVariant: ['lining-nums'] },
  detalle: { fontFamily: fuentes.ui, fontSize: fontSize.xs, fontVariant: ['lining-nums', 'tabular-nums'] },
})

export default LoLeido
