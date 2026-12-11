import React, { useEffect, useRef, useState } from 'react'

import { StyleSheet, Text, View } from 'react-native'

import Svg, { Circle } from 'react-native-svg'

import CifraViva from '@componentes/atoms/CifraViva'
import AppText from '@componentes/atoms/Text'
import { BotonIcono } from '@componentes/molecules/Encabezado'
import { useTheme } from '@contextos/ThemeContext'
import { META_MAX, META_MIN, ritmoMeta } from '@logica/metaAnual'
import { fontSize, fuentes } from '@tema'
import { esWeb, reducirMovimiento, web } from '@tema/web'
import { cuandoSeVea, lanzarConfeti } from '@utils/confeti'
import { vibrar } from '@utils/haptico'
import { tocaCelebrarMeta } from '@utils/metaGuardada'

/*
 * LA META DEL AÑO (magia de la UI, como «Reading Goals» de Apple Books o el
 * reto anual de StoryGraph): un anillo de latón que se llena con los libros
 * terminados este año, cuánto falta para ir al día y la meta, que se sube o se
 * baja con − y +. Al cumplirla cae el confeti una vez por año y dispositivo.
 * El anillo se dibuja al llegar (transición del trazo; con «Reducir
 * movimiento», quieto).
 */

export const LADO_ANILLO = 132
const GROSOR = 12

interface Props {
  anio: number
  hechos: number
  meta: number
  onCambiarMeta: (meta: number) => void
  ahora?: Date
}

const MetaDelAnio: React.FC<Props> = ({ anio, hechos, meta, onCambiarMeta, ahora }) => {
  const { colors } = useTheme()
  const ritmo = ritmoMeta(hechos, meta, ahora)
  const anillo = useRef<View | null>(null)
  const radio = (LADO_ANILLO - GROSOR) / 2
  const circunferencia = 2 * Math.PI * radio
  /* En la web el anillo empieza vacío y se llena al llegar (transición del trazo). */
  const [lleno, setLleno] = useState(!esWeb || reducirMovimiento() || typeof requestAnimationFrame !== 'function')
  useEffect(() => {
    if (lleno) return
    const id = requestAnimationFrame(() => setLleno(true))
    return () => cancelAnimationFrame(id)
  }, [lleno])

  useEffect(() => {
    if (!ritmo.cumplida) return
    let cancelar = () => {}
    let vivo = true
    void tocaCelebrarMeta(anio).then((toca) => {
      if (!toca || !vivo) return
      cancelar = cuandoSeVea(() => {
        vibrar('logro')
        lanzarConfeti(anillo.current)
      })
    })
    return () => {
      vivo = false
      cancelar()
    }
  }, [ritmo.cumplida, anio])

  return (
    <View style={styles.fila} testID="meta-anual">
      <View
        ref={anillo}
        style={{ width: LADO_ANILLO, height: LADO_ANILLO }}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`Meta de ${anio}: ${hechos} de ${meta} libros. ${ritmo.texto}`}
      >
        <Svg width={LADO_ANILLO} height={LADO_ANILLO} viewBox={`0 0 ${LADO_ANILLO} ${LADO_ANILLO}`}>
          <Circle
            cx={LADO_ANILLO / 2}
            cy={LADO_ANILLO / 2}
            r={radio}
            stroke={colors.border}
            strokeWidth={GROSOR}
            fill="none"
          />
          <Circle
            cx={LADO_ANILLO / 2}
            cy={LADO_ANILLO / 2}
            r={radio}
            stroke={colors.primary}
            strokeWidth={GROSOR}
            strokeLinecap="round"
            fill="none"
            strokeDasharray={`${circunferencia} ${circunferencia}`}
            strokeDashoffset={circunferencia * (1 - (lleno ? ritmo.fraccion : 0))}
            transform={`rotate(-90 ${LADO_ANILLO / 2} ${LADO_ANILLO / 2})`}
            testID="meta-progreso"
            {...(web({
              transition: 'stroke-dashoffset 900ms cubic-bezier(.2,.8,.2,1)',
            }) as object)}
          />
        </Svg>
        <View style={styles.centro} pointerEvents="none">
          <CifraViva valor={hechos} style={[styles.numero, { color: colors.text }]} testID="meta-hechos" />
          <Text style={[styles.de, { color: colors.textSecondary }]}>de {meta}</Text>
        </View>
      </View>
      <View style={styles.datos}>
        <AppText variant="subtitle" nivel={2}>
          Tu meta de {anio}
        </AppText>
        <Text style={[styles.texto, { color: ritmo.cumplida ? colors.primary : colors.textSecondary }]}>
          {ritmo.texto}
        </Text>
        <View style={styles.mandos}>
          <BotonIcono
            icono="minus"
            etiqueta="Bajar la meta un libro"
            onPress={() => onCambiarMeta(meta - 1)}
            disabled={meta <= META_MIN}
            testID="meta-menos"
          />
          <Text style={[styles.metaTexto, { color: colors.text }]}>
            {meta} {meta === 1 ? 'libro' : 'libros'}
          </Text>
          <BotonIcono
            icono="plus"
            etiqueta="Subir la meta un libro"
            onPress={() => onCambiarMeta(meta + 1)}
            disabled={meta >= META_MAX}
            testID="meta-mas"
          />
        </View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  fila: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 20 },
  centro: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  numero: { fontFamily: fuentes.tituloNegrita, fontSize: 40, lineHeight: 44, fontVariant: ['lining-nums'] },
  de: { fontFamily: fuentes.ui, fontSize: fontSize.xs, fontVariant: ['lining-nums'] },
  datos: { flex: 1, minWidth: 180, gap: 8 },
  texto: { fontFamily: fuentes.uiMedia, fontSize: fontSize.sm, fontVariant: ['lining-nums'] },
  mandos: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  metaTexto: {
    fontFamily: fuentes.uiMedia,
    fontSize: fontSize.sm,
    minWidth: 76,
    textAlign: 'center',
    fontVariant: ['lining-nums', 'tabular-nums'],
  },
})

export default MetaDelAnio
