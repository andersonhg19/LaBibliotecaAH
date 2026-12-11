import React from 'react'

import { StyleSheet, Text, View } from 'react-native'

import CifraViva from '@componentes/atoms/CifraViva'
import AppText from '@componentes/atoms/Text'
import { useTheme } from '@contextos/ThemeContext'
import { duracion } from '@logica/formato'
import { diasConLectura, mesConMasMinutos } from '@logica/metaAnual'
import { fontSize, fuentes } from '@tema'
import { web } from '@tema/web'

/*
 * TU AÑO EN LIBROS (magia de la UI; como el «Wrap-Up» de StoryGraph o el
 * resumen del año de Audible y Spotify, pero sin salir de casa): los libros
 * terminados, el tiempo leyendo y escuchando, los días con lectura, la mejor
 * racha, el mes más lector y el libro que más te acompañó, del 1 de enero a
 * hoy. Las tarjetas llegan una tras otra (`bah-sube`) y las cifras cuentan
 * hasta su valor; con «Reducir movimiento», todo quieto.
 */

export interface DatosAnio {
  anio: number
  libros: number
  minutos: number
  dias: { fecha: string; minutos: number }[]
  rachaMaxima: number
  libroTop: { titulo: string; minutos: number } | null
}

/** ¿Hay algo que contar del año? */
export const hayAnio = (d: DatosAnio): boolean => d.libros > 0 || d.minutos > 0

const TuAnio: React.FC<{ datos: DatosAnio }> = ({ datos }) => {
  const { colors } = useTheme()
  const mes = mesConMasMinutos(datos.dias)
  const diasLeidos = diasConLectura(datos.dias)
  const fichas: { clave: string; cifra?: number; formato?: (n: number) => string; texto?: string; rotulo: string }[] = [
    { clave: 'libros', cifra: datos.libros, rotulo: datos.libros === 1 ? 'libro terminado' : 'libros terminados' },
    { clave: 'tiempo', cifra: datos.minutos, formato: duracion, rotulo: 'leyendo y escuchando' },
    { clave: 'dias', cifra: diasLeidos, rotulo: diasLeidos === 1 ? 'día con lectura' : 'días con lectura' },
    {
      clave: 'racha',
      cifra: datos.rachaMaxima,
      rotulo: datos.rachaMaxima === 1 ? 'día, tu mejor racha' : 'días, tu mejor racha',
    },
  ]
  if (mes) fichas.push({ clave: 'mes', texto: mes.mes, rotulo: `tu mes más lector (${duracion(mes.minutos)})` })
  if (datos.libroTop)
    fichas.push({
      clave: 'libro',
      texto: datos.libroTop.titulo,
      rotulo: `el que más te acompañó (${duracion(datos.libroTop.minutos)})`,
    })

  return (
    <View style={styles.caja} testID="tu-anio">
      <AppText variant="subtitle" nivel={2}>
        Tu {datos.anio} hasta hoy
      </AppText>
      <View style={styles.rejilla}>
        {fichas.map((f, i) => (
          <View
            key={f.clave}
            accessible
            accessibilityLabel={`${f.texto ?? (f.formato ?? String)(f.cifra ?? 0)} ${f.rotulo}`}
            testID={`anio-${f.clave}`}
            style={[
              styles.ficha,
              { borderColor: colors.border, backgroundColor: colors.surfaceLight },
              web({
                animationName: 'bah-sube',
                animationDuration: '480ms',
                animationDelay: `${i * 70}ms`,
                animationFillMode: 'both',
                animationTimingFunction: 'cubic-bezier(.2,.8,.2,1)',
              }),
            ]}
          >
            {f.texto != null ? (
              <Text style={[styles.textoGrande, { color: colors.text }]} numberOfLines={2}>
                {f.texto}
              </Text>
            ) : (
              <CifraViva valor={f.cifra ?? 0} formato={f.formato} style={[styles.cifra, { color: colors.text }]} />
            )}
            <Text style={[styles.rotulo, { color: colors.textSecondary }]}>{f.rotulo}</Text>
          </View>
        ))}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  caja: { gap: 12 },
  rejilla: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  ficha: { flexGrow: 1, flexBasis: 140, borderWidth: 1, borderRadius: 12, padding: 12, gap: 2 },
  cifra: { fontFamily: fuentes.tituloNegrita, fontSize: fontSize.xl, lineHeight: 32, fontVariant: ['lining-nums'] },
  textoGrande: {
    fontFamily: fuentes.tituloNegrita,
    fontSize: fontSize.lg,
    lineHeight: 28,
    fontVariant: ['lining-nums'],
  },
  rotulo: { fontFamily: fuentes.ui, fontSize: fontSize.xs },
})

export default TuAnio
