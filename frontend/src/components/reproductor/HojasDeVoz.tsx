import React from 'react'

import { Pressable, StyleSheet, Text, View } from 'react-native'

import Chip from '@componentes/atoms/Chip'
import AppText from '@componentes/atoms/Text'
import { BotonIcono } from '@componentes/molecules/Encabezado'
import Hoja from '@componentes/molecules/Hoja'
import { SelectorVelocidad } from '@componentes/reproductor/ControlesVoz'
import { duracionHumana } from '@componentes/reproductor/estadoVoz'
import { useTheme } from '@contextos/ThemeContext'
import { resaltaPalabra, textoVelocidad } from '@logica/velocidad'
import { fontSize, fuentes } from '@tema'
import type { VozDTO } from '@tipos'
import { estadoElegible } from '@utils/aria'
import type { Temporizador } from '@utils/motorAudio'

/*
 * 0.6.0 (limpieza del reproductor): la velocidad, el temporizador y la voz ya
 * no ocupan tres tarjetas fijas bajo la portada. Viven en tres pastillas
 * («1x · Temporizador · Voz») y cada una abre su hoja solo cuando se quiere
 * cambiar algo; lo que suena sigue siendo lo que manda en la pantalla.
 */

export const TEMPORIZADORES = [5, 10, 15, 30, 45, 60]

export const HojaVelocidad: React.FC<{
  visible: boolean
  valor: number
  /** Lo que queda del libro a esta velocidad (segundos), si se sabe. */
  quedaLibro: number | null
  onCambio: (x: number) => void
  onCerrar: () => void
}> = ({ visible, valor, quedaLibro, onCambio, onCerrar }) => (
  <Hoja visible={visible} titulo="Velocidad" onCerrar={onCerrar} testID="hoja-velocidad">
    <SelectorVelocidad valor={valor} onCambio={onCambio} />
    {/* Solo se avisa lo que cambia: por encima de 2,5x deja de resaltarse la palabra. */}
    {!resaltaPalabra(valor) ? <AppText variant="caption">A esta velocidad se resalta solo la frase.</AppText> : null}
    {quedaLibro != null ? (
      <AppText variant="caption">
        Del libro quedan {duracionHumana(quedaLibro)} a {textoVelocidad(valor)}
      </AppText>
    ) : null}
  </Hoja>
)

export const HojaTemporizador: React.FC<{
  visible: boolean
  temporizador: Temporizador | null
  /** El texto «Se apaga en …», si hay uno puesto. */
  aviso: string | null
  onPoner: (t: { minutos: number } | 'capitulo' | null) => void
  onCerrar: () => void
}> = ({ visible, temporizador, aviso, onPoner, onCerrar }) => (
  <Hoja visible={visible} titulo="Temporizador" onCerrar={onCerrar} testID="hoja-temporizador">
    <View style={styles.chips}>
      {TEMPORIZADORES.map((m) => (
        <Chip
          key={m}
          etiqueta={`${m} min`}
          icono="temporizador"
          activo={temporizador?.tipo === 'minutos' && temporizador.minutos === m}
          onPress={() => onPoner({ minutos: m })}
        />
      ))}
      <Chip
        etiqueta="Al final del capítulo"
        activo={temporizador?.tipo === 'capitulo'}
        onPress={() => onPoner('capitulo')}
      />
      {temporizador ? (
        <Chip etiqueta="Quitar" quitable onPress={() => onPoner(null)} accessibilityLabel="Quitar el temporizador" />
      ) : null}
    </View>
    {aviso ? <AppText variant="caption">{aviso}</AppText> : null}
  </Hoja>
)

export const HojaVoz: React.FC<{
  visible: boolean
  voces: VozDTO[]
  elegida: string | null
  preparandose: string | null
  onElegir: (vz: VozDTO) => void
  onMuestra: (vz: VozDTO) => void
  onCerrar: () => void
}> = ({ visible, voces, elegida, preparandose, onElegir, onMuestra, onCerrar }) => {
  const { colors } = useTheme()
  return (
    <Hoja visible={visible} titulo="La voz" onCerrar={onCerrar} testID="hoja-voz">
      <View>
        {voces.map((vz) => {
          const activa = elegida === vz.id
          const prep = preparandose === vz.id
          return (
            <View key={vz.id} style={[styles.voz, { borderBottomColor: colors.border }]}>
              <Pressable
                style={styles.vozNombre}
                onPress={() => onElegir(vz)}
                {...estadoElegible('radio', activa)}
                accessibilityLabel={`${vz.nombre}, ${vz.pais}${vz.porDefecto ? ', voz de la casa' : ''}`}
              >
                <Text style={[styles.vozTexto, { color: activa ? colors.primary : colors.text }]}>
                  {activa ? '● ' : prep ? '◌ ' : '○ '}
                  {vz.nombre}
                  {prep ? ' · preparándose…' : ''}
                </Text>
                <Text style={[styles.detalle, { color: colors.textMuted }]}>
                  {vz.pais}
                  {vz.porDefecto ? ' · la de la casa' : ''}
                </Text>
              </Pressable>
              <BotonIcono
                icono="play"
                etiqueta={`Escuchar una muestra de ${vz.nombre}`}
                onPress={() => onMuestra(vz)}
              />
            </View>
          )
        })}
      </View>
    </Hoja>
  )
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  voz: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  vozNombre: { flex: 1, minHeight: 48, justifyContent: 'center' },
  vozTexto: { fontFamily: fuentes.uiMedia, fontSize: fontSize.sm },
  detalle: { fontFamily: fuentes.ui, fontSize: fontSize.xs },
})
