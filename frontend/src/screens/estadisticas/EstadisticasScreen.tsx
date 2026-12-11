import React, { useCallback, useEffect, useState } from 'react'

import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native'

import { useNavigation } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'

import CifraViva from '@componentes/atoms/CifraViva'
import Esqueleto from '@componentes/atoms/Esqueleto'
import AppText from '@componentes/atoms/Text'
import EmptyState from '@componentes/molecules/EmptyState'
import Encabezado from '@componentes/molecules/Encabezado'
import EstadoError from '@componentes/molecules/EstadoError'
import Sala from '@componentes/molecules/Sala'
import { useTheme } from '@contextos/ThemeContext'
import { diaLegible, periodo, rellenarDias, textoRacha } from '@logica/estadisticas'
import { duracion } from '@logica/formato'
import { acotarMeta, agruparPorMes, anioCasa, librosDelAnio } from '@logica/metaAnual'
import type { Rutas } from '@navegacion/linking'
import LoLeido from '@pantallas/estadisticas/LoLeido'
import MetaDelAnio from '@pantallas/estadisticas/MetaDelAnio'
import TuAnio, { type DatosAnio, hayAnio } from '@pantallas/estadisticas/TuAnio'
import { librosService } from '@servicios/bibliotecaService'
import { obtenerResumen } from '@servicios/sesionesService'
import { fontSize, fuentes } from '@tema'
import { panel } from '@tema/materiales'
import { web } from '@tema/web'
import type { EjemplarDTO, ResumenSesionesDTO } from '@tipos'
import { mensajeDelServidor } from '@utils/mensajes'
import { guardarMeta, leerMeta } from '@utils/metaGuardada'

/*
 * TUS LECTURAS (F12, contrato C4): la racha de días seguidos leyendo o
 * escuchando, los minutos de cada día del último mes y los libros con más
 * tiempo. Una sola serie (minutos por día) en barras de latón: no necesita
 * leyenda; cada barra dice su día y sus minutos al pasar el ratón y al lector
 * de pantalla, y el mejor día va destacado y escrito. Las barras crecen al llegar (CSS `bah-crece`; con «Reducir
 * movimiento», quietas).
 */

export const DIAS_PERIODO = 30
/** Páginas de «Leídos» (de 200) que se miran para contar los libros del año: hasta 2000 libros. */
const MAX_PAGINAS_LEIDOS = 10

/** El resumen del 1 de enero a hoy (C4 admite hasta 366 días). Si falla, null: el resto de la pantalla sigue. */
export async function pedirResumenDelAnio(anio: number, hasta: string): Promise<ResumenSesionesDTO | null> {
  try {
    const r = await obtenerResumen(`${anio}-01-01`, hasta)
    return r?.correct ? r.object : null
  } catch {
    return null
  }
}

/** Lo que hace falta de cada leído: para contar el año y para la lista de «Lo que has leído». */
export type Leido = Pick<EjemplarDTO, 'id' | 'titulo' | 'autores' | 'fechaFin'>

/**
 * Los libros de «Leídos», en su orden (`TERMINADO`: lo último primero, sin fecha al final), página a página
 * (de 200, como mucho 10). Es la misma consulta que la pestaña «Leídos» del catálogo. Si falla, null.
 */
export async function pedirLeidos(): Promise<Leido[] | null> {
  try {
    const todos: Leido[] = []
    for (let page = 0; page < MAX_PAGINAS_LEIDOS; page++) {
      const r = await librosService.todos({ pestana: 'LEIDOS', orden: 'TERMINADO', page, size: 200 })
      if (!r?.correct) return page === 0 ? null : todos
      todos.push(...(r.object.list ?? []))
      if (page + 1 >= (r.object.totalPage ?? 1)) break
    }
    return todos
  } catch {
    return null
  }
}

type Estado =
  | { tipo: 'cargando' }
  | { tipo: 'sinServidor' }
  | { tipo: 'error'; mensaje: string }
  | {
      tipo: 'listo'
      datos: ResumenSesionesDTO
      titulos: Record<string, string>
      anio: DatosAnio | null
      leidos: Leido[] | null
    }

const EstadisticasScreen: React.FC = () => {
  const { colors, isDark } = useTheme()
  const navigation = useNavigation<NativeStackNavigationProp<Rutas>>()
  const { width } = useWindowDimensions()
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' })
  const { desde, hasta } = periodo(DIAS_PERIODO)
  const anio = anioCasa()
  const [meta, setMeta] = useState<number | null>(null)
  useEffect(() => {
    void leerMeta().then(setMeta)
  }, [])
  const cambiarMeta = useCallback((m: number) => {
    const v = acotarMeta(m)
    setMeta(v)
    void guardarMeta(v)
  }, [])

  const cargar = useCallback(async () => {
    setEstado({ tipo: 'cargando' })
    try {
      const [r, delAnio, leidos] = await Promise.all([
        obtenerResumen(desde, hasta),
        pedirResumenDelAnio(anio, hasta),
        pedirLeidos(),
      ])
      if (!r.correct) throw new Error(r.message)
      const top = [...(r.object.libros ?? [])].sort((a, b) => b.minutos - a.minutos).slice(0, 5)
      const topAnio = [...(delAnio?.libros ?? [])].sort((a, b) => b.minutos - a.minutos)[0] ?? null
      const titulos: Record<string, string> = {}
      const conTitulo = topAnio && !top.some((l) => l.ejemplarId === topAnio.ejemplarId) ? [...top, topAnio] : top
      await Promise.all(
        conTitulo.map(async (l) => {
          try {
            const d = await librosService.detalle(l.ejemplarId)
            if (d.correct) titulos[l.ejemplarId] = d.object.titulo
          } catch {
            /* un libro borrado: queda sin título */
          }
        }),
      )
      const datosAnio: DatosAnio | null = delAnio
        ? {
            anio,
            libros: leidos ? librosDelAnio(leidos, anio) : 0,
            minutos: (delAnio.minutosLectura ?? 0) + (delAnio.minutosVoz ?? 0),
            dias: delAnio.dias ?? [],
            rachaMaxima: delAnio.rachaMaxima ?? 0,
            libroTop:
              topAnio && titulos[topAnio.ejemplarId]
                ? { titulo: titulos[topAnio.ejemplarId], minutos: topAnio.minutos }
                : null,
          }
        : null
      setEstado({ tipo: 'listo', datos: { ...r.object, libros: top }, titulos, anio: datosAnio, leidos })
    } catch (e) {
      const st = (e as { response?: { status?: number } } | null)?.response?.status
      if (st === 404 || st === 405) setEstado({ tipo: 'sinServidor' })
      else setEstado({ tipo: 'error', mensaje: mensajeDelServidor(e, 'No se pudieron cargar tus lecturas.') })
    }
  }, [desde, hasta, anio])

  useEffect(() => {
    cargar()
  }, [cargar])

  const tarjeta = [
    styles.tarjeta,
    { backgroundColor: colors.surface, borderColor: colors.border },
    web(panel(isDark, colors)),
  ]

  let cuerpo: React.ReactNode
  if (estado.tipo === 'cargando') cuerpo = <Esqueleto variante="ficha" ancho={Math.min(width, 720)} />
  else if (estado.tipo === 'sinServidor')
    cuerpo = (
      <EmptyState
        title="Pronto"
        message="Las estadísticas llegan con la próxima versión de la casa. Mientras tanto, tus lecturas no se pierden."
        icon="barras"
      />
    )
  else if (estado.tipo === 'error') cuerpo = <EstadoError mensaje={estado.mensaje} onReintentar={cargar} />
  else {
    const d = estado.datos
    const dias = rellenarDias(d.dias ?? [], desde, hasta)
    const max = Math.max(1, ...dias.map((x) => x.minutos))
    const total = (d.minutosLectura ?? 0) + (d.minutosVoz ?? 0)
    const mejor = dias.reduce<(typeof dias)[number] | null>((m, x) => (x.minutos > (m?.minutos ?? 0) ? x : m), null)
    const altoGrafico = 140
    /* La racha de hoy es la mejor de siempre (y ya son unos días): se celebra con un sello que brilla. */
    const record = d.rachaActual >= 3 && d.rachaActual >= d.rachaMaxima
    const metaVista =
      estado.leidos && meta != null ? (
        <View style={tarjeta}>
          <MetaDelAnio anio={anio} hechos={estado.anio?.libros ?? 0} meta={meta} onCambiarMeta={cambiarMeta} />
        </View>
      ) : null
    const anioVista =
      estado.anio && hayAnio(estado.anio) ? (
        <View style={tarjeta}>
          <TuAnio datos={estado.anio} />
        </View>
      ) : null
    const leidoVista = estado.leidos?.length ? (
      <View style={tarjeta}>
        <LoLeido
          meses={agruparPorMes(estado.leidos)}
          anio={anio}
          onAbrir={(id) => navigation.navigate('Libro', { id })}
        />
      </View>
    ) : null
    const ultimos =
      total <= 0 && !d.rachaActual ? (
        <EmptyState
          title="Aún no hay lecturas"
          message="Lee o escucha un rato y aquí verás tus minutos de cada día y tu racha."
          icon="barras"
        />
      ) : (
        <>
          <View style={styles.cifras}>
            <View style={[tarjeta, styles.cifra]} accessible accessibilityLabel={`Racha: ${textoRacha(d.rachaActual)}`}>
              <CifraViva valor={d.rachaActual || 0} style={[styles.numero, { color: colors.text }]} />
              <Text style={[styles.rotulo, { color: colors.textSecondary }]}>
                {d.rachaActual === 1 ? 'día de racha' : 'días de racha'}
              </Text>
              {record ? (
                <Text
                  testID="racha-record"
                  style={[
                    styles.record,
                    { color: colors.primary, borderColor: colors.primary },
                    web({
                      backgroundImage:
                        'linear-gradient(100deg, rgba(0,0,0,0) 35%, rgba(255,236,190,0.35) 50%, rgba(0,0,0,0) 65%)',
                      backgroundSize: '220% 100%',
                      backgroundRepeat: 'no-repeat',
                      animationName: 'bah-destello',
                      animationDuration: '2.6s',
                      animationIterationCount: '3',
                    }),
                  ]}
                >
                  ★ ¡Tu mejor racha!
                </Text>
              ) : null}
              <Text style={[styles.detalle, { color: colors.textMuted }]}>
                Tu mejor racha: {textoRacha(d.rachaMaxima)}
              </Text>
            </View>
            <View
              style={[tarjeta, styles.cifra]}
              accessible
              accessibilityLabel={`En ${DIAS_PERIODO} días: ${duracion(d.minutosLectura)} leyendo y ${duracion(d.minutosVoz)} escuchando`}
            >
              <CifraViva valor={total} formato={duracion} style={[styles.numero, { color: colors.text }]} />
              <Text style={[styles.rotulo, { color: colors.textSecondary }]}>en {DIAS_PERIODO} días</Text>
              <Text style={[styles.detalle, { color: colors.textMuted }]}>
                {duracion(d.minutosLectura)} leyendo · {duracion(d.minutosVoz)} escuchando
              </Text>
            </View>
          </View>

          <View style={tarjeta}>
            <AppText variant="subtitle" nivel={2}>
              Minutos por día
            </AppText>
            <Text style={[styles.detalle, { color: colors.textSecondary }]} accessibilityLiveRegion="polite">
              {mejor ? `Tu mejor día: ${diaLegible(mejor.fecha)}, ${duracion(mejor.minutos)}.` : ' '}
            </Text>
            <View
              style={[styles.grafico, { height: altoGrafico, borderBottomColor: colors.border }]}
              testID="grafico-dias"
            >
              {dias.map((x, i) => {
                const alto = x.minutos > 0 ? Math.max(4, Math.round((x.minutos / max) * altoGrafico)) : 0
                return (
                  <View
                    key={x.fecha}
                    accessible
                    accessibilityRole="image"
                    accessibilityLabel={`${diaLegible(x.fecha)}: ${x.minutos ? duracion(x.minutos) : 'sin lectura'}`}
                    style={styles.columna}
                    testID={`dia-${x.fecha}`}
                    {...({
                      title: `${diaLegible(x.fecha)}: ${x.minutos ? duracion(x.minutos) : 'sin lectura'}`,
                    } as object)}
                  >
                    <View
                      style={[
                        styles.barra,
                        {
                          height: alto,
                          backgroundColor: x.fecha === mejor?.fecha ? colors.primary : colors.primaryLight,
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
            <View style={styles.ejes}>
              <Text style={[styles.detalle, { color: colors.textMuted }]}>{diaLegible(dias[0].fecha)}</Text>
              <Text style={[styles.detalle, { color: colors.textMuted }]}>hoy</Text>
            </View>
          </View>

          {d.libros?.length ? (
            <View style={tarjeta}>
              <AppText variant="subtitle" nivel={2}>
                Con más tiempo
              </AppText>
              {d.libros.map((l) => (
                <Pressable
                  key={l.ejemplarId}
                  onPress={() => navigation.navigate('Libro', { id: l.ejemplarId })}
                  accessibilityRole="button"
                  accessibilityLabel={`${estado.titulos[l.ejemplarId] ?? 'Un libro'}: ${duracion(l.minutos)}. Abrir la ficha`}
                  style={[styles.libro, { borderBottomColor: colors.border }, web({ cursor: 'pointer' })]}
                >
                  <Text style={[styles.libroTitulo, { color: colors.text }]} numberOfLines={2}>
                    {estado.titulos[l.ejemplarId] ?? 'Un libro que ya no está'}
                  </Text>
                  <Text style={[styles.detalle, { color: colors.textSecondary }]}>{duracion(l.minutos)}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </>
      )
    cuerpo = (
      <>
        {metaVista}
        {ultimos}
        {anioVista}
        {leidoVista}
      </>
    )
  }

  return (
    <Sala testID="pantalla-estadisticas">
      <Encabezado titulo="Tus lecturas" atras />
      <ScrollView contentContainerStyle={styles.contenido}>{cuerpo}</ScrollView>
    </Sala>
  )
}

const styles = StyleSheet.create({
  contenido: { padding: 16, gap: 16, paddingBottom: 120, maxWidth: 760, width: '100%', alignSelf: 'center' },
  tarjeta: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 10 },
  cifras: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  cifra: { flexGrow: 1, flexBasis: 220, gap: 4 },
  numero: { fontFamily: fuentes.tituloNegrita, fontSize: 44, lineHeight: 48, fontVariant: ['lining-nums'] },
  rotulo: { fontFamily: fuentes.uiMedia, fontSize: fontSize.sm },
  record: {
    alignSelf: 'flex-start',
    fontFamily: fuentes.uiMedia,
    fontSize: fontSize.xs,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  detalle: { fontFamily: fuentes.ui, fontSize: fontSize.xs, fontVariant: ['lining-nums', 'tabular-nums'] },
  grafico: { flexDirection: 'row', alignItems: 'flex-end', gap: 2, borderBottomWidth: 1 },
  columna: { flex: 1, height: '100%', justifyContent: 'flex-end', minWidth: 6 },
  barra: { width: '100%', borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  ejes: { flexDirection: 'row', justifyContent: 'space-between' },
  libro: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 48,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  libroTitulo: { flex: 1, fontFamily: fuentes.titulo, fontSize: fontSize.md, fontVariant: ['lining-nums'] },
})

export default EstadisticasScreen
