import React from 'react'

import { Pressable, StyleSheet, Text, View } from 'react-native'

import AppText from '@componentes/atoms/Text'
import { useTheme } from '@contextos/ThemeContext'
import { type GrupoLeido, type Rango, diaCorto, textoLectura, titularDelRango } from '@logica/rangoLecturas'
import { fontSize, fuentes } from '@tema'
import { web } from '@tema/web'

/*
 * LO QUE HAS LEÍDO, DE SU INICIO A SU FIN (0.6.0, dentro de «Tus lecturas»). Los libros terminados en el rango
 * elegido, de lo último a lo primero, cada uno como una línea del registro de una biblioteca: título, autor y
 * «3 sep → 21 oct · 48 días» (solo «21 oct» si no se sabe cuándo se empezó). Sin cabeceras en «Este mes»; en un
 * año, un filete con el mes; en «Todo», con el año. Cada libro abre su ficha.
 */

export interface LibroDeLaLista {
  id: string
  titulo?: string
  autores?: string[]
  fechaInicio?: string | null
  fechaFin?: string | null
}

interface Props {
  grupos: GrupoLeido<LibroDeLaLista>[]
  rango: Rango
  /** El último libro terminado (de cualquier rango), para el rango vacío. */
  ultimo: { titulo: string; fin: string } | null
  anioHoy: number
  onAbrir: (id: string) => void
}

const LoLeido: React.FC<Props> = ({ grupos, rango, ultimo, anioHoy, onAbrir }) => {
  const { colors } = useTheme()
  const total = grupos.reduce((n, g) => n + g.libros.length, 0)

  return (
    <View style={styles.caja} testID="lo-leido">
      <AppText variant="subtitle" nivel={2}>
        Lo que has leído
      </AppText>
      {total === 0 ? (
        <Text style={[styles.vacio, { color: colors.textSecondary }]} testID="leido-vacio">
          {rango.clave === 'todo'
            ? 'Cuando termines un libro, aquí quedará con el día en que lo empezaste y el día en que lo acabaste.'
            : `${titularDelRango(0, rango)}.`}
          {ultimo && rango.clave !== 'todo'
            ? ` El último fue «${ultimo.titulo}», el ${diaCorto(ultimo.fin, anioHoy)}.`
            : ''}
        </Text>
      ) : null}
      {grupos.map((g) => (
        <View key={g.clave} style={styles.grupo} testID={`grupo-${g.clave}`}>
          {g.titulo ? (
            <View style={styles.filete}>
              <Text style={[styles.grupoTitulo, { color: colors.primary }]} accessibilityRole="header">
                {g.titulo}
              </Text>
              <View style={[styles.linea, { backgroundColor: colors.border }]} />
            </View>
          ) : null}
          {g.libros.map((l) => {
            /* Bajo «Sin fecha» no se repite «Sin fecha» en cada libro. */
            const cuando = l.lectura.fin || l.lectura.inicio ? textoLectura(l.lectura, g.anio ?? anioHoy) : null
            const autores = l.autores ?? []
            return (
              <Pressable
                key={l.id}
                onPress={() => onAbrir(l.id)}
                accessibilityRole="button"
                accessibilityLabel={`${l.titulo || 'Sin título'}${autores.length ? `, de ${autores.join(', ')}` : ''}. ${cuando ?? 'Sin fecha'}. Abrir la ficha`}
                style={({ pressed }) => [
                  styles.libro,
                  { borderBottomColor: colors.border },
                  pressed && { opacity: 0.7 },
                  web({ cursor: 'pointer' }),
                ]}
              >
                <Text style={[styles.titulo, { color: colors.text }]} numberOfLines={2}>
                  {l.titulo || 'Sin título'}
                </Text>
                {autores.length ? (
                  <Text style={[styles.detalle, { color: colors.textMuted }]} numberOfLines={1}>
                    {autores.join(', ')}
                  </Text>
                ) : null}
                {cuando ? (
                  <Text style={[styles.cuando, { color: colors.textSecondary }]} numberOfLines={1}>
                    {cuando}
                  </Text>
                ) : null}
              </Pressable>
            )
          })}
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  caja: { gap: 6 },
  vacio: { fontFamily: fuentes.ui, fontSize: fontSize.sm, lineHeight: 22 },
  grupo: { marginTop: 4 },
  filete: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8, marginBottom: 2 },
  grupoTitulo: {
    fontFamily: fuentes.tituloNegrita,
    fontSize: fontSize.md,
    fontVariant: ['lining-nums'],
    textTransform: 'capitalize',
  },
  linea: { flex: 1, height: StyleSheet.hairlineWidth },
  libro: { minHeight: 48, paddingVertical: 8, gap: 1, borderBottomWidth: StyleSheet.hairlineWidth },
  titulo: { fontFamily: fuentes.titulo, fontSize: fontSize.md, fontVariant: ['lining-nums'] },
  detalle: { fontFamily: fuentes.ui, fontSize: fontSize.xs },
  cuando: { fontFamily: fuentes.uiMedia, fontSize: fontSize.xs, fontVariant: ['lining-nums', 'tabular-nums'] },
})

export default LoLeido
