import React, { useState } from 'react'

import { Pressable, StyleSheet, Text, View } from 'react-native'

import Chip from '@componentes/atoms/Chip'
import Input from '@componentes/atoms/Input'
import AppText from '@componentes/atoms/Text'
import Acordeon from '@componentes/molecules/Acordeon'
import { useTheme } from '@contextos/ThemeContext'
import { valoresALaVista } from '@logica/filtros'
import { fontSize, fuentes } from '@tema'
import { web } from '@tema/web'

interface Props {
  titulo: string
  valores: string[]
  activos: string[]
  onAlternar: (v: string) => void
  /** 0.5.4: cuántos libros da cada valor («EPUB · 12»); sin ellas, solo el valor. */
  cuentas?: readonly { nombre: string; n: number }[]
  /**
   * 0.6.0 (hoja de filtros del catálogo): en un acordeón con lo elegido en la cabecera, solo los `limite` primeros
   * valores y «Ver los N», y con `buscable` un buscador dentro cuando hay muchos. Sin esto, como siempre (estantería).
   */
  plegable?: { abierta?: boolean; limite?: number; buscable?: boolean; testID?: string }
}

/** Con más de estos valores, una sección `buscable` lleva su buscador. */
const BUSCAR_DESDE = 12

/*
 * Una sección de facetas de una hoja de filtros (Autor, Género, Formato…):
 * su rótulo y sus chips, cada uno se marca o se desmarca. La usan el catálogo
 * y la estantería; sin valores no se pinta.
 */
const SeccionFacetas: React.FC<Props> = ({ titulo, valores, activos, onAlternar, cuentas, plegable }) => {
  const { colors } = useTheme()
  const [todos, setTodos] = useState(false)
  const [busca, setBusca] = useState('')
  if (!valores.length) return null

  const chip = (v: string) => {
    const n = cuentas?.find((c) => c.nombre === v)?.n
    return (
      <Chip
        key={v}
        etiqueta={n == null ? v : `${v} · ${n}`}
        accessibilityLabel={n == null ? v : `${v}, ${n}`}
        activo={activos.includes(v)}
        onPress={() => onAlternar(v)}
      />
    )
  }

  if (!plegable) {
    return (
      <View style={styles.seccion}>
        <AppText variant="label">{titulo}</AppText>
        <View style={styles.chips}>{valores.map(chip)}</View>
      </View>
    )
  }

  const limite = plegable.limite ?? 6
  const conBuscador = !!plegable.buscable && valores.length > BUSCAR_DESDE
  const vista = valoresALaVista(valores, activos, { limite, todos, busca: conBuscador ? busca : '' })
  return (
    <Acordeon
      titulo={titulo}
      resumen={activos.join(', ')}
      abierta={plegable.abierta || activos.length > 0}
      testID={plegable.testID}
    >
      {conBuscador ? (
        <Input
          label=""
          accessibilityLabel={`Buscar en ${titulo.toLowerCase()}`}
          placeholder={`Buscar ${titulo.toLowerCase()}…`}
          value={busca}
          onChangeText={setBusca}
          compacto
          testID={plegable.testID ? `${plegable.testID}-buscar` : undefined}
        />
      ) : null}
      <View style={styles.chips}>{vista.valores.map(chip)}</View>
      {vista.ocultos > 0 || todos ? (
        <Pressable
          onPress={() => setTodos((t) => !t)}
          accessibilityRole="button"
          accessibilityLabel={
            todos ? `Ver menos en ${titulo.toLowerCase()}` : `Ver los ${valores.length} de ${titulo.toLowerCase()}`
          }
          testID={plegable.testID ? `${plegable.testID}-ver-todos` : undefined}
          style={({ pressed }) => [styles.verTodos, pressed && { opacity: 0.7 }, web({ cursor: 'pointer' })]}
        >
          <Text style={[styles.verTodosTexto, { color: colors.primary }]}>
            {todos ? 'Ver menos' : `Ver los ${valores.length}`}
          </Text>
        </Pressable>
      ) : null}
    </Acordeon>
  )
}

const styles = StyleSheet.create({
  seccion: { gap: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  verTodos: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  verTodosTexto: { fontFamily: fuentes.uiSemi, fontSize: fontSize.sm, textDecorationLine: 'underline' },
})

export default SeccionFacetas
