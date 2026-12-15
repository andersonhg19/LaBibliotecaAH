import React from 'react'

import { ScrollView, StyleSheet, Text, View } from 'react-native'

import Button from '@componentes/atoms/Button'
import Placa from '@componentes/atoms/Placa'
import LibroEnEstante from '@componentes/estanteria/LibroEnEstante'
import { BotonIcono } from '@componentes/molecules/Encabezado'
import MarcaSinConexion from '@componentes/molecules/MarcaSinConexion'
import { useTheme } from '@contextos/ThemeContext'
import { plural, tiempoRestante } from '@logica/formato'
import { esSoloRegistro, tieneVoz } from '@logica/leyendo'
import { fontSize, fuentes } from '@tema'
import { paleta } from '@tema/colors'
import { tablaEstante } from '@tema/madera'
import { esWeb, web } from '@tema/web'
import type { EjemplarDTO } from '@tipos'

interface Props {
  libros: EjemplarDTO[]
  /** Tocar un libro: en la entrada lo RETOMA (0.6.0); la ficha queda en el «⋯». */
  onAbrir: (l: EjemplarDTO) => void
  /** Vacío: "Elegir un libro" (abre el catálogo en Por leer, o en Todo si no hay nada por leer). */
  onElegir: () => void
  anchoPortada?: number
  /** 0.5.0 (C10.4): el «⋯» discreto de cada libro (ver la ficha o quitarlo de «Leyendo»). */
  onOpciones?: (l: EjemplarDTO) => void
}

/** 0.6.1: la cinta mide 52 px y se encoge con scaleY desde su punta de abajo: 18 px al empezar, 52 al terminar. */
const CINTA_MAX = 52
export const escalaCinta = (porcentaje: number) =>
  Math.round(((18 + 34 * (Math.max(0, Math.min(100, porcentaje || 0)) / 100)) / CINTA_MAX) * 1000) / 1000

/** 0.6.0: lo que el puesto de cada libro sobresale de su portada (deja sitio a «34 % · quedan…» y al «⋯»). */
const ANCHO_EXTRA_PUESTO = 48

/** 0.6.0: alto fijo del pie de cada libro, para que todos los pies (y las bases de las portadas) queden a la par. */
export const ALTO_PIE_ATRIL = 48

/**
 * 0.7.2 (QA web): el pie en dos renglones a propósito, «34 %» y debajo «quedan 3 min» (antes una sola línea que se
 * partía por cualquier sitio, incluso en el PC).
 */
export function partesPieAtril(l: EjemplarDTO): { cifra: string; detalle: string | null } {
  if (esSoloRegistro(l)) return { cifra: 'Solo registro', detalle: null }
  const p = Math.round(Math.max(0, Math.min(100, l.porcentaje || 0)))
  /* Bajo una portada de teléfono «quedan 33 h 20 min» no cabe: desde dos horas, en horas redondas. */
  const resto = l.minutosEstimados ? Math.round(l.minutosEstimados * (1 - p / 100)) : 0
  if (resto >= 120) return { cifra: `${p} %`, detalle: `quedan ${Math.round(resto / 60)} h` }
  return { cifra: `${p} %`, detalle: tiempoRestante(l.minutosEstimados, p) || null }
}

/*
 * "LEYENDO AHORA" COMO UN ATRIL (plan de diseño B). Los libros abiertos de
 * frente, apoyados en un atril de nogal ligeramente inclinado, con una CINTA
 * BURDEOS de marcapáginas que asoma por abajo: cuanto más has leído, más
 * cinta. Vacío, el atril se pliega a una sola línea con un botón.
 *
 * 0.6.0 (limpieza): bajo cada libro, UNA línea «34 % · quedan 3 min» y el «⋯»,
 * con el pie de alto fijo (los pies y las bases quedan alineados) y, de día,
 * una sola placa de papel en vez de tres cajitas. El estado sin conexión pasa
 * a una marca pequeña en la esquina de la portada. Los libros van centrados
 * bajo la lámpara (en el PC, dos tercios de la balda quedaban vacíos a la
 * derecha).
 */
const Atril: React.FC<Props> = ({ libros, onAbrir, onElegir, anchoPortada = 112, onOpciones }) => {
  const { colors, isDark } = useTheme()
  /* Sobre el fondo del mueble: pergamino de noche, roble oscuro de día (madera clara). */
  const tinta = isDark ? colors.text : paleta.robleOscuro

  if (!libros.length) {
    return (
      <View style={styles.vacio} testID="estante-leyendo">
        <Placa titulo="Leyendo ahora" />
        <Text style={[styles.vacioTexto, { color: tinta }, !isDark && styles.sobrePapel]}>
          Nada en el atril todavía.
        </Text>
        <Button title="Elegir un libro" icono="book" size="small" variant="secondary" onPress={onElegir} />
      </View>
    )
  }

  return (
    <View testID="estante-leyendo" style={styles.atril}>
      <View style={styles.cabecera}>
        <Placa titulo="Leyendo ahora" detalle={plural(libros.length, 'libro')} />
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.fila}
        testID="atril-libros"
      >
        {libros.map((l, i) => {
          const p = Math.max(0, Math.min(100, l.porcentaje || 0))
          const queda = tiempoRestante(l.minutosEstimados, p)
          const pie = partesPieAtril(l)
          return (
            <View key={l.id} style={[styles.puesto, { width: anchoPortada + ANCHO_EXTRA_PUESTO }]}>
              <View style={[styles.inclinado, web({ transform: 'perspective(700px) rotateX(7deg)' })]}>
                <LibroEnEstante
                  libro={l}
                  modo="portada"
                  anchoPortada={anchoPortada}
                  onAbrir={onAbrir}
                  colorFijo={null}
                  estanteId="leyendo"
                  indice={i}
                  total={libros.length}
                />
                {/* La cinta de marcapáginas: asoma más cuanto más llevas. 0.6.1: crece con transform (scaleY desde
                    abajo, anclada donde asoma), al volver de leer llega a su nueva altura en medio segundo sin repintar. */}
                <View
                  accessible={false}
                  pointerEvents="none"
                  testID={`atril-cinta-${l.id}`}
                  style={[
                    styles.cinta,
                    {
                      height: esWeb ? CINTA_MAX : Math.round(CINTA_MAX * escalaCinta(p)),
                      backgroundColor: paleta.burdeos,
                    },
                    web({
                      transform: `scaleY(${escalaCinta(p)})`,
                      transformOrigin: 'bottom',
                      transition: 'transform 500ms cubic-bezier(.2,.8,.2,1)',
                      backgroundImage:
                        'linear-gradient(90deg, rgba(0,0,0,0.35), rgba(255,255,255,0.12) 45%, rgba(0,0,0,0.3))',
                      clipPath: 'polygon(0 0, 100% 0, 100% 100%, 50% 82%, 0 100%)',
                      boxShadow: '0 2px 3px rgba(0,0,0,0.4)',
                    }),
                  ]}
                />
                {/* Sin conexión: una marca pequeña en la esquina de la portada (dicha entera al lector de pantalla). */}
                {tieneVoz(l) ? (
                  <View style={styles.esquina} pointerEvents="none">
                    <MarcaSinConexion ejemplarId={l.id} punto />
                  </View>
                ) : null}
              </View>
              <View style={[styles.pie, !isDark && styles.pieDeDia]} testID={`atril-pie-${l.id}`}>
                <View
                  style={styles.textos}
                  accessible
                  accessibilityLabel={
                    esSoloRegistro(l)
                      ? `${l.titulo}: solo registro`
                      : `${l.titulo}: vas por el ${Math.round(p)} %${queda ? `, ${queda}` : ''}`
                  }
                >
                  <Text style={[styles.cifra, { color: tinta }]} numberOfLines={1}>
                    {pie.cifra}
                  </Text>
                  {pie.detalle ? (
                    <Text style={[styles.detalle, { color: tinta }]} numberOfLines={1}>
                      {pie.detalle}
                    </Text>
                  ) : null}
                </View>
                {onOpciones ? (
                  <BotonIcono
                    icono="more"
                    etiqueta={`Opciones de «${l.titulo}»`}
                    onPress={() => onOpciones(l)}
                    color={tinta}
                    tamano={20}
                    testID={`atril-opciones-${l.id}`}
                  />
                ) : null}
              </View>
            </View>
          )
        })}
      </ScrollView>
      {/* El reborde del atril, donde se apoyan los libros. */}
      <View
        accessible={false}
        style={[
          styles.reborde,
          { backgroundColor: isDark ? '#5A3820' : '#A87440' },
          web({
            backgroundImage: tablaEstante(isDark),
            boxShadow: '0 10px 14px -4px rgba(10,5,2,0.7), inset 0 1px 0 rgba(255,220,170,0.4)',
          }),
        ]}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  atril: { marginBottom: 16 },
  /* UX5-03: de día, la tinta sobre la madera clara se quedaba en ~2,9:1; con una placa de papel, > 12:1. */
  sobrePapel: { backgroundColor: 'rgba(251,247,238,0.92)', paddingHorizontal: 6, borderRadius: 4, overflow: 'hidden' },
  cabecera: { flexDirection: 'row', paddingHorizontal: 14, paddingTop: 4, marginBottom: 4 },
  /* Centrados bajo la lámpara si caben; si no, la fila se desliza. */
  fila: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingTop: 10,
    gap: 6,
    alignItems: 'flex-end',
  },
  puesto: { alignItems: 'center', paddingBottom: 6 },
  inclinado: { alignItems: 'center' },
  cinta: { position: 'absolute', bottom: -12, right: '28%', width: 11 },
  esquina: { position: 'absolute', top: 4, left: 18 },
  /* De día, una etiqueta de papel algo translúcida con filete de latón (no una cajita blanca); la tinta sigue > 10:1. */
  pieDeDia: {
    backgroundColor: 'rgba(251,247,238,0.78)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(110,80,16,0.45)',
    borderRadius: 6,
    paddingLeft: 6,
  },
  pie: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'stretch',
    height: ALTO_PIE_ATRIL,
    marginTop: 16,
    gap: 0,
  },
  textos: { flexShrink: 1, alignItems: 'center' },
  cifra: {
    fontFamily: fuentes.uiMedia,
    fontSize: fontSize.sm,
    textAlign: 'center',
    fontVariant: ['lining-nums', 'tabular-nums'],
  },
  detalle: { fontFamily: fuentes.ui, fontSize: fontSize.xs, textAlign: 'center', opacity: 0.85 },
  reborde: { height: 14, marginHorizontal: 4, borderRadius: 2 },
  vacio: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 12,
  },
  vacioTexto: { fontFamily: fuentes.tituloCursiva, fontSize: fontSize.md },
})

export default Atril
