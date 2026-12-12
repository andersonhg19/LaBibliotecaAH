import React, { useState } from 'react'

import { Pressable, StyleSheet, Text, View } from 'react-native'

import CifraViva from '@componentes/atoms/CifraViva'
import Icono from '@componentes/atoms/Icono'
import AppText from '@componentes/atoms/Text'
import { useTheme } from '@contextos/ThemeContext'
import { duracion } from '@logica/formato'
import { diasConLectura, mesConMasMinutos } from '@logica/metaAnual'
import { type Barra, type Rango, rachaMasLarga, titularDelRango } from '@logica/rangoLecturas'
import { fontSize, fuentes } from '@tema'
import { web } from '@tema/web'
import type { ResumenSesionesDTO } from '@tipos'

/*
 * EL RANGO EN CIFRAS (0.6.0; sustituye a «Tu año hasta hoy», que repetía las cifras de arriba). Para el rango
 * elegido: cuántos libros se terminaron (el titular), el tiempo leyendo y escuchando, los días con lectura y la racha
 * más larga dentro del rango; una línea con el mejor día o el mes más lector y el libro que más acompañó; las barras
 * del tiempo (días del mes, meses del año o años de todo) y, plegados, los libros con más tiempo. Las barras crecen
 * al llegar (CSS `bah-crece`; con «Reducir movimiento», quietas).
 */

interface Props {
  rango: Rango
  /** Libros terminados en el rango; null si no se pudieron pedir. */
  libros: number | null
  /** El tiempo del rango; null si no se pudo pedir, 'cargando' mientras llega. */
  resumen: ResumenSesionesDTO | null | 'cargando'
  barras: Barra[]
  titulos: Record<string, string>
  onAbrir: (id: string) => void
}

const ALTO_GRAFICO = 120

const ResumenDelRango: React.FC<Props> = ({ rango, libros, resumen, barras, titulos, onAbrir }) => {
  const { colors } = useTheme()
  const [verLibros, setVerLibros] = useState(false)
  const titular = libros == null ? null : titularDelRango(libros, rango)

  let cuerpo: React.ReactNode = null
  if (resumen === 'cargando') {
    cuerpo = <Text style={[styles.detalle, { color: colors.textMuted }]}>Contando el tiempo…</Text>
  } else if (resumen == null) {
    cuerpo = (
      <Text style={[styles.detalle, { color: colors.textMuted }]}>No se pudo contar el tiempo de este rango.</Text>
    )
  } else {
    const total = (resumen.minutosLectura ?? 0) + (resumen.minutosVoz ?? 0)
    const dias = resumen.dias ?? []
    const conLectura = diasConLectura(dias)
    const racha = rachaMasLarga(dias)
    const max = Math.max(1, ...barras.map((b) => b.minutos))
    const mejor = barras.reduce<Barra | null>((m, b) => (b.minutos > (m?.minutos ?? 0) ? b : m), null)
    const mes = rango.unidad === 'dia' ? null : mesConMasMinutos(dias)
    const top = (resumen.libros ?? []).slice(0, 5)
    const primero = top[0]
    const tituloDe = (id: string, t?: string | null) => t || titulos[id] || 'Un libro que ya no está'
    const cifras = [
      {
        clave: 'tiempo',
        valor: total,
        formato: duracion,
        rotulo: 'leyendo y escuchando',
        etiqueta: `${duracion(resumen.minutosLectura ?? 0)} leyendo y ${duracion(resumen.minutosVoz ?? 0)} escuchando`,
      },
      {
        clave: 'dias',
        valor: conLectura,
        rotulo: conLectura === 1 ? 'día con lectura' : 'días con lectura',
      },
      {
        clave: 'racha',
        valor: racha,
        rotulo: racha === 1 ? 'día, la racha más larga' : 'días, la racha más larga',
      },
    ]
    cuerpo =
      total <= 0 ? (
        <Text style={[styles.detalle, { color: colors.textSecondary }]} testID="rango-sin-tiempo">
          {rango.clave === 'mes'
            ? 'Este mes aún no hay lecturas. Lee o escucha un rato y aquí verás tus minutos de cada día.'
            : 'Sin lecturas en este rango.'}
        </Text>
      ) : (
        <>
          <View style={styles.cifras}>
            {cifras.map((c) => (
              <View
                key={c.clave}
                style={[styles.cifra, c.clave === 'tiempo' && styles.cifraTiempo]}
                accessible
                accessibilityLabel={`${(c.formato ?? String)(c.valor)} ${c.rotulo}${c.etiqueta ? `: ${c.etiqueta}` : ''}`}
                testID={`rango-${c.clave}`}
              >
                <CifraViva valor={c.valor} formato={c.formato} style={[styles.numero, { color: colors.text }]} />
                <Text style={[styles.rotulo, { color: colors.textSecondary }]}>{c.rotulo}</Text>
              </View>
            ))}
          </View>
          <Text style={[styles.detalle, { color: colors.textSecondary }]} testID="rango-destacado">
            {[
              mejor && rango.unidad === 'dia' ? `Tu mejor día: ${mejor.nombre}, ${duracion(mejor.minutos)}.` : null,
              mes ? `Tu mes más lector: ${mes.mes} (${duracion(mes.minutos)}).` : null,
              primero
                ? `Te acompañó más «${tituloDe(primero.ejemplarId, primero.titulo)}» (${duracion(primero.minutos)}).`
                : null,
            ]
              .filter(Boolean)
              .join(' ')}
          </Text>
          <View
            style={[styles.grafico, { height: ALTO_GRAFICO, borderBottomColor: colors.border }]}
            testID="grafico-rango"
          >
            {barras.map((b, i) => {
              const alto = b.minutos > 0 ? Math.max(4, Math.round((b.minutos / max) * ALTO_GRAFICO)) : 0
              const texto = `${b.nombre}: ${b.minutos ? duracion(b.minutos) : 'sin lectura'}`
              return (
                <View
                  key={b.clave}
                  accessible
                  accessibilityRole="image"
                  accessibilityLabel={texto}
                  style={styles.columna}
                  testID={`barra-${b.clave}`}
                  {...({ title: texto } as object)}
                >
                  <View
                    style={[
                      styles.barra,
                      {
                        height: alto,
                        backgroundColor: b.clave === mejor?.clave ? colors.primary : colors.primaryLight,
                      },
                      web({
                        transformOrigin: 'bottom',
                        animationName: 'bah-crece',
                        animationDuration: '520ms',
                        animationDelay: `${i * 12}ms`,
                        animationFillMode: 'both',
                        animationTimingFunction: 'cubic-bezier(.2,.8,.2,1)',
                      }),
                    ]}
                  />
                </View>
              )
            })}
          </View>
          {barras.length ? (
            <View style={styles.ejes}>
              <Text style={[styles.detalle, { color: colors.textMuted }]}>{barras[0].corto}</Text>
              <Text style={[styles.detalle, { color: colors.textMuted }]}>{barras[barras.length - 1].corto}</Text>
            </View>
          ) : null}
          {top.length > 1 ? (
            <>
              <Pressable
                onPress={() => setVerLibros((v) => !v)}
                accessibilityRole="button"
                accessibilityState={{ expanded: verLibros }}
                aria-expanded={verLibros}
                accessibilityLabel={`Los libros con más tiempo (${top.length})`}
                testID="rango-ver-libros"
                style={[styles.plegable, { borderTopColor: colors.border }, web({ cursor: 'pointer' })]}
              >
                <Text style={[styles.plegableTexto, { color: colors.text }]}>Con más tiempo ({top.length})</Text>
                <Icono nombre={verLibros ? 'up' : 'down'} color={colors.textSecondary} tamano={18} />
              </Pressable>
              {verLibros
                ? top.map((l) => (
                    <Pressable
                      key={l.ejemplarId}
                      onPress={() => onAbrir(l.ejemplarId)}
                      accessibilityRole="button"
                      accessibilityLabel={`${tituloDe(l.ejemplarId, l.titulo)}: ${duracion(l.minutos)}. Abrir la ficha`}
                      style={[styles.libro, { borderBottomColor: colors.border }, web({ cursor: 'pointer' })]}
                    >
                      <Text style={[styles.libroTitulo, { color: colors.text }]} numberOfLines={2}>
                        {tituloDe(l.ejemplarId, l.titulo)}
                      </Text>
                      <Text style={[styles.detalle, { color: colors.textSecondary }]}>{duracion(l.minutos)}</Text>
                    </Pressable>
                  ))
                : null}
            </>
          ) : null}
        </>
      )
  }

  return (
    <View style={styles.caja} testID="resumen-rango">
      {titular ? (
        <AppText variant="subtitle" nivel={2} testID="rango-titular">
          {titular}
        </AppText>
      ) : null}
      {cuerpo}
    </View>
  )
}

const styles = StyleSheet.create({
  caja: { gap: 12 },
  /* El tiempo, en su propia línea («6 h 48 min leyendo y escuchando»): a 320 px no cabe en un tercio. */
  cifras: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 10 },
  cifra: { flex: 1, minWidth: 0, gap: 2 },
  cifraTiempo: { flexBasis: '100%', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 8 },
  numero: { fontFamily: fuentes.tituloNegrita, fontSize: fontSize.xl, lineHeight: 32, fontVariant: ['lining-nums'] },
  rotulo: { fontFamily: fuentes.ui, fontSize: fontSize.xs },
  detalle: {
    fontFamily: fuentes.ui,
    fontSize: fontSize.xs,
    lineHeight: 18,
    fontVariant: ['lining-nums', 'tabular-nums'],
  },
  grafico: { flexDirection: 'row', alignItems: 'flex-end', gap: 2, borderBottomWidth: 1 },
  columna: { flex: 1, height: '100%', justifyContent: 'flex-end', minWidth: 4 },
  barra: { width: '100%', borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  ejes: { flexDirection: 'row', justifyContent: 'space-between', marginTop: -6 },
  plegable: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  plegableTexto: { fontFamily: fuentes.uiMedia, fontSize: fontSize.sm },
  libro: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 44,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  libroTitulo: { flex: 1, fontFamily: fuentes.titulo, fontSize: fontSize.md, fontVariant: ['lining-nums'] },
})

export default ResumenDelRango
