import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native'

import { useNavigation } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'

import CifraViva from '@componentes/atoms/CifraViva'
import Esqueleto from '@componentes/atoms/Esqueleto'
import EmptyState from '@componentes/molecules/EmptyState'
import Encabezado from '@componentes/molecules/Encabezado'
import EstadoError from '@componentes/molecules/EstadoError'
import Sala from '@componentes/molecules/Sala'
import Segmentos from '@componentes/molecules/Segmentos'
import { useTheme } from '@contextos/ThemeContext'
import { textoRacha } from '@logica/estadisticas'
import { acotarMeta, anioCasa, fechaDeFin, librosDelAnio } from '@logica/metaAnual'
import {
  type Rango,
  agruparLeidos,
  aniosConLibros,
  barrasDelRango,
  juntarResumenes,
  rangosDisponibles,
  tramosDelRango,
} from '@logica/rangoLecturas'
import type { Rutas } from '@navegacion/linking'
import LoLeido from '@pantallas/estadisticas/LoLeido'
import MetaDelAnio from '@pantallas/estadisticas/MetaDelAnio'
import ResumenDelRango from '@pantallas/estadisticas/ResumenDelRango'
import { librosService } from '@servicios/bibliotecaService'
import { obtenerResumen } from '@servicios/sesionesService'
import { fontSize, fuentes } from '@tema'
import { panel } from '@tema/materiales'
import { web } from '@tema/web'
import type { EjemplarDTO, ResumenSesionesDTO } from '@tipos'
import { mensajeDelServidor } from '@utils/mensajes'
import { guardarMeta, leerMeta } from '@utils/metaGuardada'

/*
 * TUS LECTURAS (F12, contrato C4; 0.6.0 por rangos). Arriba lo de ahora: la meta del año y la racha. Debajo, un
 * rango a elegir —«Este mes», «Este año», cada año anterior con libros terminados y «Todo»— y, para él, los libros
 * terminados, el tiempo leyendo y escuchando con sus barras (días, meses o años), y lo leído de su inicio a su fin
 * («3 sep → 21 oct · 48 días»). Los libros salen de la pestaña «Leídos» (`fechaInicio`, v1.12, y `fechaFin`); el
 * tiempo, de `/sesiones/resumen` (hasta 366 días por petición: «Todo» pide un año cada vez).
 */

/** Páginas de «Leídos» (de 200) que se miran: hasta 2000 libros. */
const MAX_PAGINAS_LEIDOS = 10
/** El rango con el que se abre la sala. */
export const RANGO_INICIAL = 'anio'

/** Lo que hace falta de cada leído: para contar, agrupar y fechar «Lo que has leído». */
export type Leido = Pick<EjemplarDTO, 'id' | 'titulo' | 'autores' | 'fechaInicio' | 'fechaFin'>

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

/** El tiempo de un rango (los tramos de «Todo», juntos). Un 404/405 sube: el servidor aún no tiene C4. */
async function pedirTiempo(r: Rango, primerAnio: number): Promise<ResumenSesionesDTO | null> {
  const partes = await Promise.all(
    tramosDelRango(r, primerAnio).map(async (t) => {
      const res = await obtenerResumen(t.desde, t.hasta)
      if (!res.correct) throw new Error(res.message)
      return res.object
    }),
  )
  return juntarResumenes(partes)
}

const sinRuta = (e: unknown): boolean => {
  const st = (e as { response?: { status?: number } } | null)?.response?.status
  return st === 404 || st === 405
}

type Estado =
  | { tipo: 'cargando' }
  | { tipo: 'sinServidor' }
  | { tipo: 'error'; mensaje: string }
  | { tipo: 'listo'; leidos: Leido[] | null; racha: { actual: number; maxima: number } }

const EstadisticasScreen: React.FC = () => {
  const { colors, isDark } = useTheme()
  const navigation = useNavigation<NativeStackNavigationProp<Rutas>>()
  const { width } = useWindowDimensions()
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' })
  const [clave, setClave] = useState(RANGO_INICIAL)
  const [tiempos, setTiempos] = useState<Record<string, ResumenSesionesDTO | null | 'cargando'>>({})
  const [titulos, setTitulos] = useState<Record<string, string>>({})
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

  const leidos = estado.tipo === 'listo' ? estado.leidos : null
  const rangos = useMemo(() => rangosDisponibles(aniosConLibros(leidos ?? [])), [leidos])
  const rango = rangos.find((r) => r.clave === clave) ?? rangos[1]
  const primerAnio = useMemo(() => Math.min(anio, ...aniosConLibros(leidos ?? [])), [anio, leidos])
  const pedidos = useRef(new Set<string>())

  const cargar = useCallback(async () => {
    setEstado({ tipo: 'cargando' })
    pedidos.current.clear()
    setTiempos({})
    const inicial = rangosDisponibles([]).find((r) => r.clave === RANGO_INICIAL)!
    try {
      const [l, t] = await Promise.all([pedirLeidos(), pedirTiempo(inicial, anio)])
      pedidos.current.add(RANGO_INICIAL)
      setTiempos({ [RANGO_INICIAL]: t })
      setEstado({
        tipo: 'listo',
        leidos: l,
        racha: { actual: t?.rachaActual ?? 0, maxima: t?.rachaMaxima ?? 0 },
      })
    } catch (e) {
      if (sinRuta(e)) setEstado({ tipo: 'sinServidor' })
      else setEstado({ tipo: 'error', mensaje: mensajeDelServidor(e, 'No se pudieron cargar tus lecturas.') })
    }
  }, [anio])

  useEffect(() => {
    void cargar()
  }, [cargar])

  /* El tiempo de cada rango se pide la primera vez que se elige y se guarda para volver a él sin esperar. */
  useEffect(() => {
    if (estado.tipo !== 'listo' || pedidos.current.has(rango.clave)) return
    pedidos.current.add(rango.clave)
    setTiempos((t) => ({ ...t, [rango.clave]: 'cargando' }))
    pedirTiempo(rango, primerAnio)
      .catch(() => null)
      .then((t) => setTiempos((ts) => ({ ...ts, [rango.clave]: t })))
  }, [estado.tipo, rango, primerAnio])

  /* Servidores anteriores a C4 con título: el de los libros con más tiempo se pide a la ficha. */
  /* null = se pidió y falló (no «cargando»). */
  const tiempo = rango.clave in tiempos ? tiempos[rango.clave] : 'cargando'
  useEffect(() => {
    if (tiempo === 'cargando' || tiempo == null) return
    const faltan = (tiempo.libros ?? []).slice(0, 5).filter((l) => !l.titulo && !titulos[l.ejemplarId])
    if (!faltan.length) return
    void Promise.all(
      faltan.map(async (l) => {
        try {
          const d = await librosService.detalle(l.ejemplarId)
          return d.correct ? ([l.ejemplarId, d.object.titulo] as const) : null
        } catch {
          return null /* un libro borrado: queda sin título */
        }
      }),
    ).then((pares) => {
      const nuevos = Object.fromEntries(pares.filter((p): p is readonly [string, string] => p != null))
      if (Object.keys(nuevos).length) setTitulos((t) => ({ ...t, ...nuevos }))
    })
  }, [tiempo, titulos])

  const tarjeta = [
    styles.tarjeta,
    { backgroundColor: colors.surface, borderColor: colors.border },
    web(panel(isDark, colors)),
  ]
  const abrir = useCallback((id: string) => navigation.navigate('Libro', { id }), [navigation])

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
    const { racha } = estado
    const grupos = leidos ? agruparLeidos(leidos, rango) : []
    const enRango = grupos.reduce((n, g) => n + g.libros.length, 0)
    const ultimoLeido = leidos?.find((l) => fechaDeFin(l.fechaFin))
    const ultimo = ultimoLeido ? { titulo: ultimoLeido.titulo, fin: fechaDeFin(ultimoLeido.fechaFin)! } : null
    const barras = tiempo !== 'cargando' && tiempo ? barrasDelRango(tiempo.dias ?? [], rango, primerAnio) : []
    /* La racha de hoy es la mejor de siempre (y ya son unos días): se celebra con un sello que brilla. */
    const record = racha.actual >= 3 && racha.actual >= racha.maxima
    cuerpo = (
      <>
        <View style={tarjeta}>
          {leidos && meta != null ? (
            <MetaDelAnio anio={anio} hechos={librosDelAnio(leidos, anio)} meta={meta} onCambiarMeta={cambiarMeta} />
          ) : null}
          <View
            style={[styles.racha, leidos && meta != null && { borderTopColor: colors.border, ...styles.rachaConMeta }]}
            accessible
            accessibilityLabel={`Racha: ${textoRacha(racha.actual)}. Tu mejor racha: ${textoRacha(racha.maxima)}`}
            testID="racha"
          >
            <CifraViva valor={racha.actual} style={[styles.rachaNumero, { color: colors.text }]} />
            <View style={styles.rachaTextos}>
              <Text style={[styles.rotulo, { color: colors.textSecondary }]}>
                {racha.actual === 1 ? 'día de racha' : 'días de racha'}
              </Text>
              <Text style={[styles.detalle, { color: colors.textMuted }]}>
                Tu mejor racha: {textoRacha(racha.maxima)}
              </Text>
            </View>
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
          </View>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.rangos}
          style={styles.rangosFila}
        >
          <Segmentos
            opciones={rangos.map((r) => ({ clave: r.clave, nombre: r.nombre, testID: `rango-${r.clave}-elegir` }))}
            valor={rango.clave}
            onCambiar={setClave}
            etiqueta="Qué tiempo mirar"
            testID="rangos"
          />
        </ScrollView>

        <View style={tarjeta}>
          <ResumenDelRango
            rango={rango}
            libros={leidos ? enRango : null}
            resumen={tiempo}
            barras={barras}
            titulos={titulos}
            onAbrir={abrir}
          />
        </View>

        {leidos ? (
          <View style={tarjeta}>
            <LoLeido grupos={grupos} rango={rango} ultimo={ultimo} anioHoy={anio} onAbrir={abrir} />
          </View>
        ) : null}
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
  tarjeta: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 12 },
  racha: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12 },
  rachaConMeta: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 12 },
  rachaNumero: { fontFamily: fuentes.tituloNegrita, fontSize: 34, lineHeight: 38, fontVariant: ['lining-nums'] },
  rachaTextos: { flex: 1, minWidth: 120, gap: 2 },
  rotulo: { fontFamily: fuentes.uiMedia, fontSize: fontSize.sm },
  record: {
    alignSelf: 'center',
    fontFamily: fuentes.uiMedia,
    fontSize: fontSize.xs,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  detalle: { fontFamily: fuentes.ui, fontSize: fontSize.xs, fontVariant: ['lining-nums', 'tabular-nums'] },
  rangosFila: { flexGrow: 0, marginVertical: -4 },
  rangos: { paddingVertical: 4 },
})

export default EstadisticasScreen
