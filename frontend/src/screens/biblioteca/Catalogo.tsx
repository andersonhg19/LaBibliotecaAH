import React, { useCallback, useEffect, useRef, useState } from 'react'

import { FlatList, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native'

import AsyncStorage from '@react-native-async-storage/async-storage'

import Barra from '@componentes/atoms/Barra'
import Button from '@componentes/atoms/Button'
import Chip from '@componentes/atoms/Chip'
import Esqueleto from '@componentes/atoms/Esqueleto'
import Icono from '@componentes/atoms/Icono'
import Input from '@componentes/atoms/Input'
import Spinner from '@componentes/atoms/Spinner'
import AppText from '@componentes/atoms/Text'
import Portada from '@componentes/estanteria/Portada'
import { etiquetaLibro } from '@componentes/estanteria/tiposLibro'
import { ALTO_MINI } from '@componentes/lector/disenoLector'
import Acordeon from '@componentes/molecules/Acordeon'
import EmptyState from '@componentes/molecules/EmptyState'
import { BotonIcono } from '@componentes/molecules/Encabezado'
import EstadoError from '@componentes/molecules/EstadoError'
import FilaOpcion from '@componentes/molecules/FilaOpcion'
import Hoja from '@componentes/molecules/Hoja'
import MarcaSinConexion from '@componentes/molecules/MarcaSinConexion'
import { useQuitarDeLeyendo } from '@componentes/molecules/QuitarDeLeyendo'
import SeccionFacetas from '@componentes/molecules/SeccionFacetas'
import { useAuth } from '@contextos/AuthContext'
import { usePreferencias } from '@contextos/PreferenciasContext'
import { useTheme } from '@contextos/ThemeContext'
import { useToast } from '@contextos/ToastContext'
import { useVozSel } from '@contextos/VozContext'
import { mensajeDeError } from '@hooks/useCarga'
import { useEscape } from '@hooks/useCerrarConTeclado'
import { useFilaDesplazable } from '@hooks/useFilaDesplazable'
import { usePreparacion } from '@hooks/usePreparacion'
import {
  EstadoFiltros,
  FILTROS_INICIALES,
  GRUPOS_ORDEN,
  ORDENES,
  PESTANAS,
  TAMANO_PAGINA,
  aFiltroDTO,
  alternar,
  cambiarPestana,
  chipsActivos,
  claveFiltros,
  contarFiltros,
  cuentaDe,
  leerFiltrosGuardados,
  limpiarFiltros,
  paginasTrasRefresco,
  pestanasVisibles,
  refrescoDePaginas,
  resumenAnios,
  resumenValoracion,
  textoVerLibros,
} from '@logica/filtros'
import { autoresTexto, cuentaDePestana, duracion, fechaCorta, nombreEstado, plural } from '@logica/formato'
import { alEntrarEnLeyendo, esSoloRegistro, sincronizarLeyendo, tieneVoz } from '@logica/leyendo'
import { ESTADOS_LOTE, alternarSeleccion, avisoDeLote } from '@logica/lote'
import { HUECO_FLOTANTE, esApaisado } from '@pantallas/biblioteca/flotante'
import { librosService } from '@servicios/bibliotecaService'
import { fontSize, fuentes } from '@tema'
import { textoLegibleSobre } from '@tema/contraste'
import { LATON_PLANO, TINTA_LATON, placaActiva } from '@tema/materiales'
import { web } from '@tema/web'
import type { EjemplarDTO, EstadoLectura, FacetasDTO, Orden, Pestana } from '@tipos'
import { estadoElegible } from '@utils/aria'
import { MENSAJES, mensajeDelServidor } from '@utils/mensajes'

/** Abrir el catálogo en una pestaña y un orden ("Ver todos" de una balda). `n` cambia en cada pedido. */
export interface PedidoCatalogo {
  pestana: Pestana
  orden: Orden
  n: number
}

/** Los años de las facetas, de menor a mayor (vienen en orden descendente: BI-19). */
export function extremosDeAnios(anios: { nombre: string }[]): { min: string | undefined; max: string | undefined } {
  const n = anios.map((a) => Number(a.nombre)).filter((x) => Number.isFinite(x))
  if (!n.length) return { min: undefined, max: undefined }
  return { min: String(Math.min(...n)), max: String(Math.max(...n)) }
}

interface Props {
  cabecera: React.ReactElement
  onAbrir: (l: EjemplarDTO) => void
  version: number
  pedido?: PedidoCatalogo | null
  /** Avisa cuando se empieza o se termina de elegir varios (la pantalla esconde su «+» flotante). */
  onEligiendo?: (eligiendo: boolean) => void
  /** El ancho que tiene de verdad (en el PC, la ventana menos el panel de la ficha). Por defecto, la ventana. */
  ancho?: number
  /** ¿Su pantalla está a la vista? (con otra encima, Esc no sale de «Elegir»). */
  enfocada?: boolean
}

/**
 * Columnas de la cuadrícula. 0.7.2 (QA web): celdas de ~112 px; en el teléfono (390) caben 3 portadas de ~98 px
 * (las del atril miden 104 y se leen bien) en lugar de 2 enormes: se ve más biblioteca y se desplaza menos.
 */
export const columnasCatalogo = (ancho: number) => Math.max(2, Math.min(8, Math.floor((ancho - 24) / 112)))

/*
 * EL CATÁLOGO: el fichero de la biblioteca. Pestañas rápidas, búsqueda,
 * filtros que se combinan (alimentados por /libros/facetas), orden, y la
 * lista en rejilla de portadas o en fichas. Los filtros se recuerdan por
 * usuario: al volver, el catálogo está como lo dejaste.
 */
const Catalogo: React.FC<Props> = ({ cabecera, onAbrir, version, pedido, onEligiendo, ancho, enfocada = true }) => {
  const { colors, isDark } = useTheme()
  const { user } = useAuth()
  const ventana = useWindowDimensions()
  const { height } = ventana
  /* 0.5.6: con el panel de la ficha abierto en el PC, la rejilla se calcula con el ancho que queda (antes la última
     portada de cada fila quedaba debajo del panel). */
  const width = ancho ?? ventana.width
  const apaisado = esApaisado(height)
  const [lupaAbierta, setLupaAbierta] = useState(false)
  const { estiloMascara, propsFila } = useFilaDesplazable()
  const [filtros, setFiltros] = useState<EstadoFiltros>(FILTROS_INICIALES)
  const [listos, setListos] = useState(false)
  const [texto, setTexto] = useState('')
  const [libros, setLibros] = useState<EjemplarDTO[]>([])
  const [pagina, setPagina] = useState(0)
  const [totalPaginas, setTotalPaginas] = useState(1)
  const [total, setTotal] = useState<number | null>(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [rejilla, setRejilla] = useState(true)
  const [hoja, setHoja] = useState<'filtros' | 'orden' | 'opciones' | null>(null)
  const [facetas, setFacetas] = useState<FacetasDTO | null>(null)
  /* 0.5.4: elegir varios libros para cambiarles el estado a la vez. null = no se está eligiendo. */
  const [seleccion, setSeleccion] = useState<string[] | null>(null)
  const [hojaLote, setHojaLote] = useState(false)
  const [aplicando, setAplicando] = useState<EstadoLectura | null>(null)
  const [turnoCuentas, setTurnoCuentas] = useState(0)
  const { showToast } = useToast()
  const { prefs } = usePreferencias()
  const hayMini = useVozSel((v) => !!v.libro && v.fase !== 'inactivo')
  const seleccionando = seleccion !== null
  /* 0.5.6: el «+» flotante de la pantalla tapaba «Todos» de la barra de elección. */
  useEffect(() => {
    onEligiendo?.(seleccionando)
  }, [seleccionando, onEligiendo])
  useEffect(() => () => onEligiendo?.(false), [onEligiendo])
  /* 0.5.6: Esc sale de «Elegir» (en el PC). */
  useEscape(seleccionando && enfocada, () => setSeleccion(null))
  const turno = useRef(0)
  const filaPestanas = useRef<ScrollView>(null)
  const posiciones = useRef<Record<string, number>>({})

  /* Los filtros guardados de ESTE usuario. */
  useEffect(() => {
    AsyncStorage.getItem(claveFiltros(user?.userId))
      .then((g) => {
        const f = leerFiltrosGuardados(g ?? null)
        setFiltros(f)
        setTexto(f.texto)
      })
      .catch(() => {})
      .finally(() => setListos(true))
  }, [user?.userId])

  /* "Ver todos ›" de una balda: el catálogo se abre en esa pestaña y orden. */
  useEffect(() => {
    if (!pedido || !listos) return
    setFiltros((f) => ({ ...f, pestana: pedido.pestana, orden: pedido.orden }))
  }, [pedido, listos])

  /* La pestaña activa siempre a la vista (UX-01): la fila se desplaza hasta ella. */
  useEffect(() => {
    const x = posiciones.current[filtros.pestana]
    if (x != null) filaPestanas.current?.scrollTo({ x: Math.max(0, x - 24), animated: true })
  }, [filtros.pestana])

  useEffect(() => {
    if (!listos) return
    AsyncStorage.setItem(claveFiltros(user?.userId), JSON.stringify(filtros)).catch(() => {})
  }, [filtros, listos, user?.userId])

  /* La búsqueda espera a que dejes de escribir. */
  useEffect(() => {
    const t = setTimeout(() => setFiltros((f) => (f.texto === texto ? f : { ...f, texto })), 350)
    return () => clearTimeout(t)
  }, [texto])

  /* Lo último que se pidió (para «Reintentar» al pie) y la página en la que va (para el refresco). */
  const ultimoPedido = useRef<{ page: number; refresco: boolean }>({ page: 0, refresco: false })
  const paginaRef = useRef(0)
  useEffect(() => {
    paginaRef.current = pagina
  }, [pagina])

  /** `refresco`: poner al día TODAS las páginas ya cargadas (H06) en vez de volver a la primera. */
  const pedir = useCallback(
    async (page: number, refresco = false) => {
      const mio = ++turno.current
      ultimoPedido.current = { page, refresco }
      setCargando(true)
      setError(null)
      try {
        const size = refresco ? refrescoDePaginas(page).size : TAMANO_PAGINA
        const r = await librosService.todos(aFiltroDTO(filtros, refresco ? 0 : page, size))
        if (mio !== turno.current) return
        if (!r.correct) throw new Error(r.message)
        /* Los documentos tienen su archivador (BI-12): si el servidor aún los mezcla
           en las pestañas de libros (contrato v1.1), aquí no se pintan. */
        const lista =
          filtros.pestana === 'DOCUMENTOS' ? r.object.list : r.object.list.filter((l) => l.tipo !== 'DOCUMENTO')
        setLibros((prev) =>
          page === 0 || refresco ? lista : [...prev, ...lista.filter((l) => !prev.some((p) => p.id === l.id))],
        )
        if (refresco) {
          const p = paginasTrasRefresco(r.object.list.length, size, r.object.totalElements)
          setPagina(p.pagina)
          setTotalPaginas(p.totalPaginas)
        } else {
          setPagina(r.object.page)
          setTotalPaginas(r.object.totalPage)
        }
        setTotal(r.object.totalElements ?? null)
      } catch (e) {
        if (mio === turno.current) setError(mensajeDeError(e))
      } finally {
        if (mio === turno.current) setCargando(false)
      }
    },
    [filtros],
  )

  useEffect(() => {
    if (listos) pedir(0)
  }, [pedir, listos])

  /* Al volver de una ficha (`version` sube) se pone al día lo que ya se ve, sin perder páginas ni el sitio (H06). */
  const versionVista = useRef(version)
  useEffect(() => {
    if (!listos || version === versionVista.current) return
    versionVista.current = version
    pedir(paginaRef.current, true)
  }, [version, listos, pedir])

  /* Las facetas de la pestaña actual (BI-13) se piden CADA VEZ que se abre la hoja (BI-14): un género o una
     etiqueta nuevos aparecen sin recargar la página. Mientras llegan, se ven las
     anteriores. 0.5.4: también al entrar y al cambiar de pestaña o de libros, porque traen la cuenta de cada
     pestaña (los chips de arriba). */
  const hojaFiltros = hoja === 'filtros'
  useEffect(() => {
    if (!listos) return
    let vivo = true
    Promise.resolve()
      .then(() => librosService.facetas(filtros.pestana))
      .then((r) => {
        if (vivo && r?.correct) setFacetas(r.object)
      })
      .catch((e) => console.warn('[catalogo] facetas', e))
    return () => {
      vivo = false
    }
  }, [hojaFiltros, version, filtros.pestana, listos, turnoCuentas])

  /* Al cambiar de pestaña o de filtros, lo elegido se olvida (no se cambia nada que ya no se ve). */
  useEffect(() => {
    setSeleccion((s) => (s && s.length ? [] : s))
  }, [filtros])
  const puedeElegir = filtros.pestana !== 'DESEOS' && filtros.pestana !== 'DOCUMENTOS'
  useEffect(() => {
    if (!puedeElegir) setSeleccion(null)
  }, [puedeElegir])

  /** 0.5.4: el mismo estado para todos los elegidos (POST /libros/lote; todo o nada). */
  const aplicarEstado = async (estado: EstadoLectura) => {
    if (!seleccion?.length || aplicando) return
    setAplicando(estado)
    try {
      const r = await librosService.lote({ ids: seleccion, estado })
      if (!r.correct) throw Object.assign(new Error(r.message), { codigo: r.errorCode })
      showToast('success', avisoDeLote(seleccion.length, estado))
      if (estado === 'LEYENDO') r.object.forEach((l) => alEntrarEnLeyendo(l, prefs.vozId))
      sincronizarLeyendo()
      setHojaLote(false)
      setSeleccion(null)
      setTurnoCuentas((n) => n + 1)
      pedir(paginaRef.current, true)
    } catch (e) {
      showToast('error', MENSAJES.errorGuardar, mensajeDelServidor(e, MENSAJES.errorGuardar))
    } finally {
      setAplicando(null)
    }
  }

  const reemplazar = useCallback((l: EjemplarDTO) => setLibros((prev) => prev.map((x) => (x.id === l.id ? l : x))), [])
  usePreparacion(libros, reemplazar)
  /* C10.4: en la pestaña Leyendo, cada libro lleva un «⋯» para quitarlo de ahí sin entrar en la ficha. */
  /* 0.5.5: y las cuentas de las pestañas, que si no seguían diciendo «Leyendo 3» con dos libros. */
  const recargarLista = useCallback(() => {
    setTurnoCuentas((n) => n + 1)
    pedir(0)
  }, [pedir])
  const quitar = useQuitarDeLeyendo(recargarLista)
  const enLeyendo = (l: EjemplarDTO) => l.tipo === 'LIBRO' && l.estado === 'LEYENDO'
  /* Lo de «Leyendo» de cada libro: la marca sin conexión y el «⋯» (fuera del botón de la ficha: nada anidado). */
  const pieLeyendo = (item: EjemplarDTO) =>
    enLeyendo(item) ? (
      <View style={styles.pieLeyendo}>
        {tieneVoz(item) ? (
          <MarcaSinConexion ejemplarId={item.id} style={styles.flex} corta={rejilla} />
        ) : (
          <View style={styles.flex} />
        )}
        <BotonIcono
          icono="more"
          etiqueta={`Quitar «${item.titulo}» de Leyendo`}
          onPress={() => quitar.abrir(item)}
          tamano={20}
          testID={`catalogo-opciones-${item.id}`}
        />
      </View>
    ) : null

  const columnas = rejilla ? columnasCatalogo(width) : 1
  const anchoPortada = rejilla ? Math.floor((Math.min(width, 1400) - 24) / columnas) - 24 : 56
  const chips = chipsActivos(filtros)
  const nFiltros = contarFiltros(filtros)
  const ordenActual = ORDENES.find((o) => o.clave === filtros.orden)?.nombre ?? ''
  /* 0.5.5: las pestañas de estado ocasionales (Para después, Abandonados, Sin estado) solo si tienen algo. */
  const visibles = pestanasVisibles(facetas?.pestanas, filtros.pestana)
  const enLaPestana = cuentaDe(facetas?.pestanas, filtros.pestana)

  /* Una pestaña: su nombre y, aparte y más suave, cuántos hay (0.5.4). */
  const pestana = (p: (typeof PESTANAS)[number]) => {
    const activa = filtros.pestana === p.clave
    const n = cuentaDe(facetas?.pestanas, p.clave)
    return (
      <Pressable
        key={p.clave}
        onPress={() => setFiltros((f) => cambiarPestana(f, p.clave))}
        onLayout={(e) => {
          posiciones.current[p.clave] = e.nativeEvent.layout.x
        }}
        {...estadoElegible('tab', activa)}
        accessibilityLabel={n == null ? p.nombre : `${p.nombre}, ${cuentaDePestana(p.clave, n)}`}
        testID={`pestana-${p.clave}`}
        style={[
          styles.pestana,
          activa && { borderColor: colors.primaryLight },
          activa && web(placaActiva(isDark)),
          web({ cursor: 'pointer' }),
        ]}
      >
        <Text
          style={[
            styles.pestanaTexto,
            {
              color: activa ? colors.text : colors.textSecondary,
              fontFamily: activa ? fuentes.uiSemi : fuentes.ui,
            },
          ]}
        >
          {p.nombre}
          {n == null ? null : <Text style={[styles.pestanaCuenta, { color: colors.textSecondary }]}>{`  ${n}`}</Text>}
        </Text>
      </Pressable>
    )
  }

  /*
   * 0.6.0 · UNA SOLA FILA DE ESTADOS, sin rótulos («TU LECTURA», «MÁS» parecían un panel de administración): primero
   * el estado de tus libros y, tras un filete de latón, las otras listas (Favoritos · Deseos · Documentos). La fila
   * se desvanece por la derecha solo si sigue (QA RW-05), y la pestaña activa se lleva a la vista sola (UX-01).
   */
  const deLectura = visibles.filter((p) => p.grupo === 'lectura')
  const otrasListas = visibles.filter((p) => p.grupo === 'listas')
  const filaEstados = (
    <ScrollView
      ref={filaPestanas}
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.pestanas}
      accessibilityRole="tablist"
      accessibilityLabel="Qué libros ver"
      {...propsFila}
      style={[styles.flex, estiloMascara]}
      testID="fila-pestanas"
    >
      {deLectura.map(pestana)}
      <View
        style={[styles.filete, { backgroundColor: colors.primaryLight }]}
        accessible={false}
        testID="filete-listas"
      />
      {otrasListas.map(pestana)}
    </ScrollView>
  )

  const campoBusqueda = (
    <Input
      label=""
      accessibilityLabel="Buscar en tu biblioteca"
      value={texto}
      onChangeText={setTexto}
      placeholder={apaisado ? 'Buscar por título, autor, etiqueta…' : width < 360 ? 'Buscar…' : 'Buscar título, autor…'}
      testID="buscar"
      autoFocus={apaisado}
      compacto
    />
  )

  /* Filtros: el embudo con su cuenta en una placa de latón pequeña, solo si hay alguno puesto. */
  const botonFiltros = (
    <View style={styles.conInsignia}>
      <BotonIcono
        icono="filtro"
        etiqueta={`Filtros${nFiltros ? `, ${nFiltros} activos` : ''}`}
        activo={nFiltros > 0}
        onPress={() => setHoja('filtros')}
        testID="abrir-filtros"
      />
      {nFiltros ? (
        <View
          style={[styles.insignia, { backgroundColor: LATON_PLANO, borderColor: colors.surface }]}
          pointerEvents="none"
          accessible={false}
          testID="insignia-filtros"
        >
          <Text style={[styles.insigniaTexto, { color: TINTA_LATON }]}>{nFiltros}</Text>
        </View>
      ) : null}
    </View>
  )
  const botonOrden = (
    <BotonIcono
      icono="orden"
      etiqueta={`Ordenar: ${ordenActual}`}
      onPress={() => setHoja('orden')}
      testID="abrir-orden"
    />
  )
  /*
   * «Ver como» y «Elegir varios» se usan poco: van en una hoja (y elegir, también manteniendo pulsado un libro). El
   * botón lleva el icono de la vista actual (no otro «⋯»: el de la cabecera queda justo encima).
   */
  const botonOpciones = (
    <BotonIcono
      icono={rejilla ? 'rejilla' : 'lista'}
      etiqueta={seleccionando ? 'Vista y elegir (eligiendo)' : 'Vista y elegir varios'}
      activo={seleccionando ? true : undefined}
      onPress={() => setHoja('opciones')}
      testID="opciones-catalogo"
    />
  )

  /* Con filtros puestos (o buscando): cuántos quedan de cuántos, cada filtro quitable y «Limpiar». Sin filtros ni
     búsqueda, la fila no existe. Buscando sin filtros solo se dice la cuenta (la búsqueda se borra en su campo). */
  const filaActivos =
    chips.length || (filtros.texto && total != null) ? (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.activos}
        testID="filtros-activos"
      >
        {total != null ? (
          <Text style={[styles.cuenta, { color: colors.textSecondary }]} numberOfLines={1} testID="cuenta-catalogo">
            {enLaPestana != null && enLaPestana >= total ? `${total} de ${enLaPestana}` : plural(total, 'libro')}
          </Text>
        ) : null}
        {chips.map((c) => (
          <Chip key={c.clave} etiqueta={c.etiqueta} quitable onPress={() => setFiltros(c.quitar)} />
        ))}
        {chips.length ? (
          <Pressable
            onPress={() => setFiltros(limpiarFiltros)}
            accessibilityRole="button"
            accessibilityLabel="Quitar todos los filtros"
            testID="limpiar-filtros"
            style={({ pressed }) => [styles.enlace, pressed && { opacity: 0.7 }, web({ cursor: 'pointer' })]}
          >
            <Text style={[styles.enlaceTexto, { color: colors.primary }]}>Limpiar</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    ) : null

  /*
   * En horizontal (alto < 500, UX-12 y diseño 3) todo va en UNA fila junto a la
   * cabecera: la búsqueda plegada en una lupa, las pestañas, filtros y orden.
   * Así la cabecera del catálogo no pasa del 25 % del alto.
   */
  const buscando = apaisado && (lupaAbierta || !!texto)
  const controles = apaisado ? (
    <View style={styles.controlesApaisado} testID="controles-apaisados">
      <View style={styles.filaApaisada}>
        <View style={styles.cabeceraApaisada}>{cabecera}</View>
        {buscando ? (
          <>
            <View style={styles.flex}>{campoBusqueda}</View>
            <BotonIcono
              icono="close"
              etiqueta="Cerrar la búsqueda"
              onPress={() => {
                setTexto('')
                setLupaAbierta(false)
              }}
              testID="cerrar-busqueda"
            />
          </>
        ) : (
          <>
            <BotonIcono icono="search" etiqueta="Buscar" onPress={() => setLupaAbierta(true)} testID="abrir-busqueda" />
            {filaEstados}
            {botonFiltros}
            {botonOrden}
            {botonOpciones}
          </>
        )}
      </View>
      {filaActivos}
    </View>
  ) : (
    /*
     * 0.6.0 · DE PIE, DOS FILAS (antes seis franjas: 288 px de controles en un iPhone antes del primer libro):
     * la búsqueda con filtros, orden y «⋯» al lado, y la fila de estados. La tercera, solo con filtros puestos.
     */
    <>
      {cabecera}
      <View style={styles.controles} testID="controles-catalogo">
        <View style={styles.filaBusqueda}>
          <View style={styles.flex}>{campoBusqueda}</View>
          {botonFiltros}
          {botonOrden}
          {botonOpciones}
        </View>
        <View style={styles.filaPestanas}>{filaEstados}</View>
        {filaActivos}
      </View>
    </>
  )

  /* 0.5.4: eligiendo, tocar un libro lo marca o lo desmarca (casilla) en vez de abrir su ficha. */
  const tocarLibro = (item: EjemplarDTO) =>
    seleccionando ? setSeleccion((s) => alternarSeleccion(s ?? [], item.id)) : onAbrir(item)
  /* 0.6.0: mantener pulsado un libro empieza a elegir, con ese ya elegido (como en las fotos del teléfono). */
  const mantenerLibro = (item: EjemplarDTO) =>
    puedeElegir && item.tipo === 'LIBRO' && !seleccionando ? () => setSeleccion([item.id]) : undefined
  const comoBoton = (item: EjemplarDTO) =>
    seleccionando
      ? estadoElegible('checkbox', !!seleccion?.includes(item.id))
      : { accessibilityRole: 'button' as const }
  /* En la lista la casilla va delante de la miniatura (encima la tapaba); en la rejilla, sobre la esquina. */
  const marcaElegido = (item: EjemplarDTO, enLinea = false) =>
    seleccionando ? (
      <View
        style={[
          styles.marcaElegido,
          enLinea && styles.marcaEnLinea,
          seleccion?.includes(item.id)
            ? { backgroundColor: colors.primary, borderColor: colors.primary }
            : { backgroundColor: colors.card, borderColor: colors.border },
        ]}
        accessible={false}
      >
        {seleccion?.includes(item.id) ? (
          <Icono nombre="check" color={textoLegibleSobre(colors.primary)} tamano={16} />
        ) : null}
      </View>
    ) : null

  const renderLibro = ({ item }: { item: EjemplarDTO }) =>
    rejilla ? (
      /* 0.5.6: la celda llena el alto de la fila, así el pie de «Leyendo» (descarga y «⋯») queda a la misma
         altura en todas las portadas aunque un título ocupe una línea y otro dos. */
      <View style={{ width: anchoPortada + 24 }}>
        <Pressable
          onPress={() => tocarLibro(item)}
          onLongPress={mantenerLibro(item)}
          {...comoBoton(item)}
          accessibilityLabel={etiquetaLibro(item)}
          testID={`catalogo-${item.id}`}
          style={({ pressed }) => [
            styles.celda,
            styles.celdaCrece,
            { width: anchoPortada + 24 },
            pressed && { opacity: 0.8 },
            web({ cursor: 'pointer' }),
          ]}
        >
          {marcaElegido(item)}
          <Portada libro={item} ancho={anchoPortada} />
          <Text numberOfLines={2} style={[styles.celdaTitulo, { color: colors.text }]}>
            {item.titulo}
          </Text>
          <Text numberOfLines={1} style={[styles.celdaAutor, { color: colors.textSecondary }]}>
            {autoresTexto(item.autores)}
          </Text>
          {item.porcentaje > 0 && item.porcentaje < 100 ? (
            <Barra porcentaje={item.porcentaje} etiqueta={`Progreso de ${item.titulo}`} />
          ) : null}
        </Pressable>
        {enLeyendo(item) && !seleccionando ? <View style={styles.pieRejilla}>{pieLeyendo(item)}</View> : null}
      </View>
    ) : (
      <View style={[styles.fichaFila, { borderColor: colors.border, backgroundColor: colors.card }]}>
        <Pressable
          onPress={() => tocarLibro(item)}
          onLongPress={mantenerLibro(item)}
          {...comoBoton(item)}
          accessibilityLabel={etiquetaLibro(item)}
          testID={`catalogo-${item.id}`}
          style={({ pressed }) => [styles.ficha, pressed && { opacity: 0.85 }, web({ cursor: 'pointer' })]}
        >
          {marcaElegido(item, true)}
          <Portada libro={item} ancho={56} sombra={false} />
          <View style={styles.flex}>
            <Text numberOfLines={2} style={[styles.fichaTitulo, { color: colors.text }]}>
              {item.titulo}
            </Text>
            <Text numberOfLines={1} style={[styles.celdaAutor, { color: colors.textSecondary }]}>
              {autoresTexto(item.autores)}
              {item.anio ? ` · ${item.anio}` : ''}
            </Text>
            <Text style={[styles.fichaMeta, { color: colors.textMuted }]}>
              {item.tipo === 'LIBRO' ? nombreEstado(item.estado) : item.tipo === 'DESEO' ? 'Deseo' : 'Documento'}
              {item.estado === 'LEIDO' && item.fechaFin ? ` el ${fechaCorta(item.fechaFin)}` : ''}
              {esSoloRegistro(item) ? ' · solo registro' : ''}
              {item.formatoOriginal ? ` · ${item.formatoOriginal}` : ''}
              {item.minutosEstimados ? ` · ${duracion(item.minutosEstimados)}` : ''}
              {item.favorito ? ' · ♥ favorito' : ''}
              {item.nNotas ? ` · ${plural(item.nNotas, 'nota')}` : ''}
            </Text>
            {item.porcentaje > 0 ? (
              <Barra porcentaje={item.porcentaje} etiqueta={`Progreso de ${item.titulo}`} />
            ) : null}
            {enLeyendo(item) && tieneVoz(item) ? <MarcaSinConexion ejemplarId={item.id} /> : null}
          </View>
          {enLeyendo(item) || seleccionando ? null : <Icono nombre="right" color={colors.textMuted} />}
        </Pressable>
        {enLeyendo(item) && !seleccionando ? (
          <BotonIcono
            icono="more"
            etiqueta={`Quitar «${item.titulo}» de Leyendo`}
            onPress={() => quitar.abrir(item)}
            tamano={20}
            testID={`catalogo-opciones-${item.id}`}
          />
        ) : null}
      </View>
    )

  return (
    <>
      <FlatList
        key={`cols-${columnas}`}
        testID="catalogo"
        data={libros}
        keyExtractor={(l) => l.id}
        numColumns={columnas}
        renderItem={renderLibro}
        columnWrapperStyle={columnas > 1 ? styles.filaRejilla : undefined}
        contentContainerStyle={styles.contenido}
        ListHeaderComponent={
          quitar.aviso ? (
            <>
              {controles}
              {quitar.aviso}
            </>
          ) : (
            controles
          )
        }
        ListEmptyComponent={
          cargando ? (
            <Esqueleto variante="portadas" ancho={width} />
          ) : error ? (
            <EstadoError mensaje={error} onReintentar={() => pedir(0)} />
          ) : (
            <EmptyState
              title={filtros.texto ? `Nada coincide con «${filtros.texto}»` : 'Nada aquí todavía'}
              message={
                filtros.texto && nFiltros
                  ? `Ni el texto ni los ${plural(nFiltros, 'filtro')} dan resultados juntos.`
                  : filtros.texto
                    ? 'Prueba con otra palabra; da igual si escribes con tildes o mayúsculas.'
                    : nFiltros
                      ? 'Prueba quitando algún filtro.'
                      : 'Esta parte de la biblioteca aún está vacía.'
              }
              icon="search"
            >
              {filtros.texto ? (
                <Button
                  title="Limpiar la búsqueda"
                  variant="secondary"
                  onPress={() => {
                    setTexto('')
                    setFiltros((f) => ({ ...f, texto: '' }))
                  }}
                  testID="limpiar-busqueda"
                />
              ) : null}
              {nFiltros ? (
                <Button title="Quitar los filtros" variant="secondary" onPress={() => setFiltros(limpiarFiltros)} />
              ) : null}
            </EmptyState>
          )
        }
        ListFooterComponent={
          cargando && libros.length ? (
            <Spinner />
          ) : error && libros.length ? (
            /* H21: con libros en pantalla, un fallo al recargar o al traer más se dice aquí (antes, nada). */
            <View style={styles.pieError} testID="catalogo-error-pie" accessibilityRole="alert">
              <AppText variant="caption" color={colors.danger} align="center">
                {`No se pudo cargar más. ${error}`}
              </AppText>
              <Button
                title="Reintentar"
                variant="outline"
                testID="catalogo-reintentar"
                onPress={() => pedir(ultimoPedido.current.page, ultimoPedido.current.refresco)}
              />
            </View>
          ) : (
            <View style={styles.pie} />
          )
        }
        onEndReachedThreshold={0.5}
        onEndReached={() => {
          if (!cargando && pagina + 1 < totalPaginas) pedir(pagina + 1)
        }}
      />

      {quitar.hoja}
      {seleccionando ? (
        <View
          style={[
            styles.barraSeleccion,
            { backgroundColor: colors.surface, borderColor: colors.border, bottom: (hayMini ? ALTO_MINI : 0) + 12 },
            web({ position: 'fixed', boxShadow: '0 6px 24px rgba(0,0,0,0.25)' }),
          ]}
          testID="barra-seleccion"
          accessibilityRole="toolbar"
          accessibilityLabel="Libros elegidos"
        >
          <Text style={[styles.textoSeleccion, { color: colors.text }]} accessibilityLiveRegion="polite">
            {seleccion?.length ? plural(seleccion.length, 'elegido') : 'Toca los libros que quieras cambiar'}
          </Text>
          <Button
            title="Todos"
            variant="secondary"
            onPress={() => setSeleccion(libros.filter((l) => l.tipo === 'LIBRO').map((l) => l.id))}
            accessibilityLabel="Elegir todos los libros de la lista"
            testID="elegir-todos"
          />
          <Button
            title="Cambiar estado"
            onPress={() => setHojaLote(true)}
            disabled={!seleccion?.length}
            testID="cambiar-estado-lote"
          />
          <BotonIcono icono="close" etiqueta="Terminar de elegir" onPress={() => setSeleccion(null)} />
        </View>
      ) : null}
      <Hoja
        visible={hojaLote}
        titulo={seleccion?.length ? `Estado de ${plural(seleccion.length, 'libro')}` : 'Estado'}
        onCerrar={() => (aplicando ? undefined : setHojaLote(false))}
        ancho={480}
        testID="hoja-estado-lote"
      >
        <AppText variant="caption">
          Se aplica a todos los elegidos. «Por leer» y «Para después» no descargan nada; «Leyendo» prepara su voz y los
          guarda para escuchar sin conexión.
        </AppText>
        <View style={styles.opcionesLote} accessibilityRole="radiogroup" accessibilityLabel="Nuevo estado">
          {ESTADOS_LOTE.map((o) => (
            <Chip
              key={o.estado}
              rol="radio"
              etiqueta={o.titulo}
              icono={o.icono}
              activo={aplicando === o.estado}
              disabled={!!aplicando}
              onPress={() => void aplicarEstado(o.estado)}
              testID={`lote-${o.estado}`}
            />
          ))}
        </View>
      </Hoja>
      <Hoja visible={hoja === 'orden'} titulo="Ordenar por" onCerrar={() => setHoja(null)} ancho={440}>
        {/* 0.6.0: una columna de opciones por grupo (antes, fichas sueltas): la elegida, con la placa de latón. */}
        {GRUPOS_ORDEN.map((g) => (
          <View key={g.clave} style={styles.grupoOrden} accessibilityRole="radiogroup" accessibilityLabel={g.nombre}>
            <AppText variant="label">{g.nombre}</AppText>
            {ORDENES.filter((o) => o.grupo === g.clave).map((o) => (
              <FilaOpcion
                key={o.clave}
                titulo={o.nombre}
                elegida={filtros.orden === o.clave}
                onPress={() => {
                  setFiltros((f) => ({ ...f, orden: o.clave }))
                  setHoja(null)
                }}
                testID={`orden-${o.clave}`}
              />
            ))}
          </View>
        ))}
      </Hoja>

      <Hoja
        visible={hoja === 'opciones'}
        titulo="La lista"
        onCerrar={() => setHoja(null)}
        ancho={440}
        testID="hoja-opciones-catalogo"
      >
        <View accessibilityRole="radiogroup" accessibilityLabel="Ver como" style={styles.grupoOrden}>
          <AppText variant="label">Ver como</AppText>
          {(
            [
              [true, 'rejilla', 'Portadas', 'Las cubiertas, en estantes.'],
              [false, 'lista', 'Fichas', 'Con autor, año, estado y notas de cada libro.'],
            ] as const
          ).map(([esRejilla, icono, titulo, detalle]) => (
            <FilaOpcion
              key={icono}
              icono={icono}
              titulo={titulo}
              detalle={detalle}
              elegida={rejilla === esRejilla}
              onPress={() => {
                setHoja(null)
                setRejilla(esRejilla)
              }}
              testID={`vista-${icono}`}
            />
          ))}
        </View>
        {puedeElegir ? (
          <View style={styles.grupoOrden}>
            <AppText variant="label">Varios a la vez</AppText>
            <FilaOpcion
              icono={seleccionando ? 'close' : 'check'}
              titulo={seleccionando ? 'Terminar de elegir' : 'Elegir varios libros'}
              detalle={
                seleccionando ? undefined : 'Para cambiarles el estado a la vez. También manteniendo pulsado uno.'
              }
              onPress={() => {
                setHoja(null)
                setSeleccion((s) => (s ? null : []))
              }}
              testID="seleccionar"
            />
          </View>
        ) : null}
      </Hoja>

      {/*
       * 0.6.0 · LA HOJA DE FILTROS, PLEGADA: cada sección es un acordeón que dice en su cabecera lo que llevas
       * elegido; enseña los seis valores con más libros y «Ver los N»; Autor trae su buscador cuando son muchos. El
       * pie queda fijo con «Limpiar» y «Ver N libros» (la lista de detrás ya se filtró en vivo: es su cuenta).
       */}
      <Hoja
        visible={hoja === 'filtros'}
        titulo="Filtros"
        onCerrar={() => setHoja(null)}
        testID="hoja-filtros"
        pie={
          <>
            <Button
              title="Limpiar"
              variant="secondary"
              onPress={() => setFiltros(limpiarFiltros)}
              disabled={!nFiltros}
              style={styles.flex}
              testID="filtros-limpiar"
            />
            <Button
              title={textoVerLibros(total)}
              onPress={() => setHoja(null)}
              style={styles.flexDoble}
              testID="filtros-ver"
            />
          </>
        }
      >
        {!facetas ? (
          <Spinner />
        ) : (
          <View>
            <SeccionFacetas
              titulo="Género"
              valores={facetas.generos.map((x) => x.nombre)}
              cuentas={facetas.generos}
              activos={filtros.generos}
              onAlternar={(v) => setFiltros((f) => ({ ...f, generos: alternar(f.generos, v) }))}
              plegable={{ abierta: true, testID: 'faceta-genero' }}
            />
            <SeccionFacetas
              titulo="Autor"
              valores={facetas.autores.map((x) => x.nombre)}
              cuentas={facetas.autores}
              activos={filtros.autores}
              onAlternar={(v) => setFiltros((f) => ({ ...f, autores: alternar(f.autores, v) }))}
              plegable={{ buscable: true, testID: 'faceta-autor' }}
            />
            <SeccionFacetas
              titulo="Etiqueta"
              valores={facetas.etiquetas.map((x) => x.nombre)}
              cuentas={facetas.etiquetas}
              activos={filtros.etiquetas}
              onAlternar={(v) => setFiltros((f) => ({ ...f, etiquetas: alternar(f.etiquetas, v) }))}
              plegable={{ testID: 'faceta-etiqueta' }}
            />
            {/* 0.7.0: solo si tienes libros de alguna saga (plegada, como Etiqueta). */}
            {facetas.sagas?.length ? (
              <SeccionFacetas
                titulo="Saga"
                valores={facetas.sagas.map((x) => x.nombre)}
                cuentas={facetas.sagas}
                activos={filtros.sagas}
                onAlternar={(v) => setFiltros((f) => ({ ...f, sagas: alternar(f.sagas, v) }))}
                plegable={{ testID: 'faceta-saga' }}
              />
            ) : null}
            <Acordeon
              titulo="Calificación y notas"
              resumen={resumenValoracion(filtros)}
              abierta={filtros.calificacionMin != null || filtros.conNotas}
              testID="faceta-valoracion"
            >
              <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Calificación mínima">
                {[3, 3.5, 4, 4.5, 5].map((c) => (
                  <Chip
                    key={c}
                    rol="radio"
                    etiqueta={`${String(c).replace('.', ',')}★`}
                    accessibilityLabel={`${String(c).replace('.', ',')} estrellas o más`}
                    activo={filtros.calificacionMin === c}
                    onPress={() => setFiltros((f) => ({ ...f, calificacionMin: f.calificacionMin === c ? null : c }))}
                  />
                ))}
              </View>
              <View style={styles.chips}>
                <Chip
                  etiqueta="Con notas"
                  icono="nota"
                  activo={filtros.conNotas}
                  onPress={() => setFiltros((f) => ({ ...f, conNotas: !f.conNotas }))}
                />
              </View>
            </Acordeon>
            <Acordeon
              titulo="Año"
              resumen={resumenAnios(filtros)}
              abierta={filtros.anioDesde != null || filtros.anioHasta != null}
              testID="faceta-anio"
            >
              {filtros.anioDesde != null && filtros.anioHasta != null && filtros.anioDesde > filtros.anioHasta ? (
                <Text style={[styles.aviso, { color: colors.warning }]}>⚠ {MENSAJES.rangoAniosInvertido}</Text>
              ) : null}
              <View style={styles.anios}>
                <View style={styles.flex}>
                  <Input
                    label="Desde"
                    keyboardType="number-pad"
                    value={filtros.anioDesde != null ? String(filtros.anioDesde) : ''}
                    onChangeText={(t) =>
                      setFiltros((f) => ({ ...f, anioDesde: /^\d{1,4}$/.test(t) ? Number(t) : null }))
                    }
                    placeholder={extremosDeAnios(facetas.anios).min}
                  />
                </View>
                <View style={styles.flex}>
                  <Input
                    label="Hasta"
                    keyboardType="number-pad"
                    value={filtros.anioHasta != null ? String(filtros.anioHasta) : ''}
                    onChangeText={(t) =>
                      setFiltros((f) => ({ ...f, anioHasta: /^\d{1,4}$/.test(t) ? Number(t) : null }))
                    }
                    placeholder={extremosDeAnios(facetas.anios).max}
                  />
                </View>
              </View>
            </Acordeon>
            <SeccionFacetas
              titulo="Formato"
              valores={facetas.formatos.map((x) => x.nombre)}
              cuentas={facetas.formatos}
              activos={filtros.formatos}
              onAlternar={(v) => setFiltros((f) => ({ ...f, formatos: alternar(f.formatos, v) }))}
              plegable={{ testID: 'faceta-formato' }}
            />
          </View>
        )}
      </Hoja>
    </>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  contenido: { paddingBottom: HUECO_FLOTANTE, maxWidth: 1400, width: '100%', alignSelf: 'center' },
  controles: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4, gap: 4 },
  pestanas: { gap: 6, paddingBottom: 4, paddingRight: 28 },
  pestana: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  aviso: { fontFamily: fuentes.ui, fontSize: fontSize.xs },
  pestanaTexto: { fontSize: fontSize.sm },
  /* 0.6.0: la búsqueda con filtros, orden y «⋯» al lado; debajo, la fila de estados. */
  filaBusqueda: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  filaPestanas: { flexDirection: 'row', marginTop: 2 },
  /* El filete de latón que separa el estado de tus libros de las otras listas (hace el trabajo de los rótulos). */
  filete: { width: 1, height: 24, alignSelf: 'center', marginHorizontal: 6, opacity: 0.7 },
  conInsignia: { position: 'relative' },
  insignia: {
    position: 'absolute',
    top: 2,
    right: 0,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  insigniaTexto: { fontFamily: fuentes.uiSemi, fontSize: fontSize.xs, lineHeight: 16, fontVariant: ['tabular-nums'] },
  activos: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 4, paddingBottom: 4, paddingRight: 16 },
  enlace: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 6 },
  enlaceTexto: { fontFamily: fuentes.uiSemi, fontSize: fontSize.sm, textDecorationLine: 'underline' },
  flexDoble: { flex: 2 },
  pestanaCuenta: { fontFamily: fuentes.ui, fontSize: fontSize.xs, fontVariant: ['tabular-nums'] },
  grupoOrden: { gap: 4, marginBottom: 8 },
  opcionesLote: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  marcaElegido: {
    position: 'absolute',
    top: 6,
    left: 6,
    zIndex: 2,
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  marcaEnLinea: { position: 'relative', top: 0, left: 0 },
  barraSeleccion: {
    position: 'absolute',
    left: 12,
    right: 12,
    zIndex: 20,
    maxWidth: 720,
    alignSelf: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  textoSeleccion: { flex: 1, minWidth: 120, fontFamily: fuentes.uiMedia, fontSize: fontSize.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  cuenta: { fontFamily: fuentes.ui, fontSize: fontSize.xs, fontVariant: ['lining-nums'] },
  controlesApaisado: { paddingHorizontal: 8, paddingTop: 4, paddingBottom: 4 },
  filaApaisada: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  cabeceraApaisada: { flexShrink: 0 },
  filaRejilla: { paddingHorizontal: 12, gap: 0 },
  celdaCrece: { flexGrow: 1 },
  celda: { padding: 12, gap: 6, alignItems: 'flex-start', minHeight: 44 },
  celdaTitulo: { fontFamily: fuentes.tituloNegrita, fontSize: fontSize.md, lineHeight: 20 },
  celdaAutor: { fontFamily: fuentes.ui, fontSize: fontSize.xs },
  /* La tarjeta de la lista; dentro, el botón de la ficha y (en Leyendo) el «⋯» a su lado. */
  fichaFila: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginVertical: 5,
    paddingRight: 4,
    borderRadius: 10,
    borderWidth: 1,
  },
  ficha: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, minHeight: 44 },
  pieRejilla: { paddingHorizontal: 12, marginTop: -6 },
  pieLeyendo: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  fichaTitulo: { fontFamily: fuentes.tituloNegrita, fontSize: fontSize.md },
  fichaMeta: { fontFamily: fuentes.ui, fontSize: fontSize.xs, marginVertical: 3 },
  anios: { flexDirection: 'row', gap: 10 },
  pie: { height: 40 },
  pieError: { alignItems: 'center', gap: 8, paddingVertical: 16, paddingHorizontal: 24 },
})

export default Catalogo
