import React, { useEffect, useState } from 'react'

import { StyleSheet, View } from 'react-native'

import Chip from '@componentes/atoms/Chip'
import Input from '@componentes/atoms/Input'
import AppText from '@componentes/atoms/Text'
import { useTheme } from '@contextos/ThemeContext'
import { ESTADOS_SUBIDA, EleccionSubida } from '@logica/lote'
import { estantesService } from '@servicios/bibliotecaService'
import type { EstanteDTO } from '@tipos'

interface Props {
  valor: EleccionSubida
  onCambiar: (e: EleccionSubida) => void
  disabled?: boolean
}

/*
 * 0.5.4 · «PARA TODO EL LOTE» al traer libros: el estado (ninguno, Por leer, Para después o Leyendo), las colecciones y las
 * etiquetas que se ponen a TODOS los que lleguen nuevos. Discreto: tres filas con su rótulo, sin abrir nada más.
 * Las colecciones salen de las que ya tienes (si no hay ninguna, esa fila no se pinta).
 */
const EleccionLote: React.FC<Props> = ({ valor, onCambiar, disabled }) => {
  const { colors } = useTheme()
  const [colecciones, setColecciones] = useState<EstanteDTO[]>([])

  useEffect(() => {
    let vivo = true
    estantesService
      .todos()
      .then((r) => {
        if (vivo && r.correct && Array.isArray(r.object)) setColecciones(r.object)
      })
      .catch((e) => console.warn('[subir] colecciones', e))
    return () => {
      vivo = false
    }
  }, [])

  const elegido = ESTADOS_SUBIDA.find((o) => o.estado === valor.estado) ?? ESTADOS_SUBIDA[0]
  const alternarColeccion = (id: string) =>
    onCambiar({
      ...valor,
      estantes: valor.estantes.includes(id) ? valor.estantes.filter((x) => x !== id) : [...valor.estantes, id],
    })

  return (
    <View style={[styles.caja, { borderColor: colors.border }]} testID="eleccion-lote">
      <AppText variant="label">Para todo el lote</AppText>
      <View accessibilityRole="radiogroup" accessibilityLabel="Estado de los libros que lleguen" style={styles.fila}>
        {ESTADOS_SUBIDA.map((o) => (
          <Chip
            key={o.estado ?? 'NINGUNO'}
            rol="radio"
            etiqueta={o.titulo}
            activo={valor.estado === o.estado}
            disabled={disabled}
            onPress={() => onCambiar({ ...valor, estado: o.estado })}
            testID={`lote-estado-${o.estado ?? 'NINGUNO'}`}
          />
        ))}
      </View>
      <AppText variant="caption">{elegido.detalle}</AppText>
      {colecciones.length ? (
        <>
          <AppText variant="label">Colecciones</AppText>
          <View style={styles.fila}>
            {colecciones.map((c) => (
              <Chip
                key={c.id}
                etiqueta={c.nombre}
                icono={c.tipo === 'FAVORITOS' ? 'heart' : undefined}
                activo={valor.estantes.includes(c.id)}
                disabled={disabled}
                onPress={() => alternarColeccion(c.id)}
                testID={`lote-coleccion-${c.id}`}
              />
            ))}
          </View>
        </>
      ) : null}
      <Input
        label="Etiquetas"
        value={valor.etiquetas}
        onChangeText={(t) => onCambiar({ ...valor, etiquetas: t })}
        placeholder="verano, club de lectura"
        ayuda="Separadas por comas. Se añaden a las que ya tenga cada libro."
        autoCapitalize="none"
        testID="lote-etiquetas"
        compacto
      />
    </View>
  )
}

const styles = StyleSheet.create({
  caja: { gap: 6, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth },
  fila: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
})

export default EleccionLote
