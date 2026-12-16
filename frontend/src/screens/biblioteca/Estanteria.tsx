import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { StyleSheet, View } from 'react-native'

import AsyncStorage from '@react-native-async-storage/async-storage'

import Esqueleto from '@componentes/atoms/Esqueleto'
import Spinner from '@componentes/atoms/Spinner'
import Atril from '@componentes/estanteria/Atril'
import BarraBaldas from '@componentes/estanteria/BarraBaldas'
import CitaDelDia from '@componentes/estanteria/CitaDelDia'
import Estante from '@componentes/estanteria/Estante'
import Mueble, { Modulo } from '@componentes/estanteria/Mueble'
import { ModoEstante } from '@componentes/estanteria/tiposLibro'
import AvisoSinRed from '@componentes/molecules/AvisoSinRed'
import { BotonIcono } from '@componentes/molecules/Encabezado'
import EstadoError from '@componentes/molecules/EstadoError'
import { useQuitarDeLeyendo } from '@componentes/molecules/QuitarDeLeyendo'
import { useAuth } from '@contextos/AuthContext'
import { useToast } from '@contextos/ToastContext'
import { exigir, useCarga } from '@hooks/useCarga'
import { usePreparacion } from '@hooks/usePreparacion'
import {
  Agrupacion,
  PREFERENCIAS_INICIALES,
  PreferenciasEstanteria,
  agruparLibros,
  claveEstanteria,
  leerPreferenciasEstanteria,
} from '@logica/agrupar'
import { guardarCopiaEstanteria, leerCopiaEstanteria } from '@logica/copiaEstanteria'
import { EstadoFiltros, aFiltroDTO, contarFiltros } from '@logica/filtros'
import { sincronizarLeyendo, vinoDeCopia } from '@logica/leyendo'
import type { CitaDelDia as Cita } from '@logica/notas'
import { movimientoDeOrden } from '@logica/orden'
import { estantesService, librosService } from '@servicios/bibliotecaService'
import type { EjemplarDTO, EntradaDTO, EstanteDTO, Orden, PageDTO, Pestana, ResultDTO } from '@tipos'
import { MENSAJES } from '@utils/mensajes'

interface Props {
  modo: ModoEstante
  onAbrir: (l: EjemplarDTO) => void
  /** Cambia para pedir que se recargue (tras subir, borrar, volver de la ficha…). */
  version: number
  /** El ancho que tiene la estantería (sin el panel de la ficha del PC). */
  ancho: number
  /** "Ver todos" de una balda, o "Elegir un libro" del atril: abre el catálogo así. */
  onVerCatalogo?: (pestana: Pestana, orden: Orden) => void
  /** "Traer libros" desde una balda vacía. */
  onTraer?: () => void
  /** 0.6.0: tocar un libro del atril lo retoma (leer o escuchar); sin esto, abre la ficha. */
  onRetomar?: (l: EjemplarDTO) => void
  /** Pantalla baja (horizontal): el mueble sin lámpara, solo el haz (UX-12). */
  apaisado?: boolean
  /** 0.7.1: tocar la cita del día abre el lector en ese lugar; sin esto, no se enseña. */
  onIrACita?: (c: Cita) => void
}

interface Datos {
  leyendo: EjemplarDTO[]
  /** 0.5.4: «Por leer», a mano en su balda (sin copia en el dispositivo); vacío = la balda no sale. */
  porLeer: EjemplarDTO[]
  totalPorLeer: number | null
  recientes: EjemplarDTO[]
  /** Cuántos libros hay en total (para "24 de 40"); null si no se sabe. */
  totalRecientes: number | null
  estantes: { estante: EstanteDTO; libros: EjemplarDTO[] }[]
  /** Todos los libros (con los filtros puestos): solo al agrupar por género/autor o al filtrar. */
  todos: EjemplarDTO[] | null
  /** Con qué agrupación se pidieron (al cambiarla, hasta que llegan los nuevos, se espera). */
  agrupar: Agrupacion
}

/** 0.7.2: ¿lo guardado tiene la forma de la estantería por colecciones? (W-01) */
export function esCopiaDeEstanteria(d: unknown): d is Datos {
  const x = d as Partial<Datos> | null
  return (
    !!x &&
    x.agrupar === 'COLECCIONES' &&
    Array.isArray(x.leyendo) &&
    Array.isArray(x.porLeer) &&
    Array.isArray(x.recientes) &&
    Array.isArray(x.estantes) &&
    x.estantes.every((e) => !!e && typeof e === 'object' && !!e.estante && Array.isArray(e.libros))
  )
}

/** Página grande (el máximo del servidor) y tope de páginas al traer toda la biblioteca. */
const PAGINA_TODOS = 200
const MAX_PAGINAS_TODOS = 10

/**
 * TODOS LOS LIBROS (con los filtros de la estantería) para agrupar en el
 * cliente: hasta 2000, en páginas de 200. Solo libros (sin documentos ni deseos).
 */
export async function pedirTodos(filtros: EstadoFiltros): Promise<EjemplarDTO[]> {
  const libros: EjemplarDTO[] = []
  for (let page = 0; page < MAX_PAGINAS_TODOS; page++) {
    const r = exigir(await librosService.todos(aFiltroDTO(filtros, page, PAGINA_TODOS)))
    if (!r) break
    libros.push(...r.list.filter((l) => l.tipo === 'LIBRO'))
    if (page + 1 >= (r.totalPage ?? 1) || !r.list.length) break
  }
  return libros
}

/** Cuántos se enseñan en "Recién llegados". */
export const EN_RECIENTES = 24
const POR_PAGINA = 48

/**
 * RECIÉN LLEGADOS SOLO CON LIBROS (BI-02). Antes se pedían los 30 más recientes
 * de TODO y se quitaban los documentos DESPUÉS: con 32 documentos subidos al
 * final, la balda salía vacía aunque hubiera libros. Ahora, si el servidor aún
 * mezcla documentos en "Todo" (contrato v1.1), se siguen pidiendo páginas hasta
 * reunir 24 libros, y el total se corrige restando los documentos. Con el
 * contrato v1.2 (documentos fuera de las pestañas) basta la primera página.
 */
export async function pedirRecientes(
  primera?: PageDTO<EjemplarDTO>,
): Promise<{ libros: EjemplarDTO[]; total: number | null }> {
  const libros: EjemplarDTO[] = []
  let total: number | null = null
  let mezcla = false
  for (let page = 0; page < 4; page++) {
    /* 0.7.4: la primera página puede venir ya en la entrada (/libros/entrada): la misma petición, sin repetirla. */
    const r =
      page === 0 && primera
        ? primera
        : exigir(await librosService.todos({ pestana: 'TODO', orden: 'RECIENTES', page, size: POR_PAGINA }))
    if (!r) break
    if (page === 0) total = r.totalElements ?? null
    if (r.list.some((l) => l.tipo !== 'LIBRO')) mezcla = true
    libros.push(...r.list.filter((l) => l.tipo === 'LIBRO'))
    if (libros.length >= EN_RECIENTES || page + 1 >= (r.totalPage ?? 1) || !mezcla) break
  }
  if (mezcla && total != null) {
    try {
      const docs = exigir(await librosService.todos({ pestana: 'DOCUMENTOS', orden: 'RECIENTES', page: 0, size: 1 }))
      total = docs?.totalElements != null ? Math.max(libros.length, total - docs.totalElements) : null
    } catch (e) {
      console.warn('[estanteria] no se pudo contar los documentos', e)
      total = null
    }
  }
  return { libros: libros.slice(0, EN_RECIENTES), total }
}

/**
 * 0.5.4 · «POR LEER» en la entrada: los libros que elegiste tener a mano, lo último elegido primero. Solo se
 * PIDEN (portadas y datos): nada se descarga para leer sin conexión, eso es solo de «Leyendo». Si falla, la
 * estantería sigue sin esta balda.
 */
const porLeerDe = (r: PageDTO<EjemplarDTO> | null | undefined) => ({
  libros: (r?.list ?? []).filter((l) => l.tipo === 'LIBRO'),
  total: r?.totalElements ?? null,
})

export async function pedirPorLeer(): Promise<{ libros: EjemplarDTO[]; total: number | null }> {
  try {
    return porLeerDe(
      exigir(await librosService.todos({ pestana: 'POR_LEER', orden: 'RECIENTES', page: 0, size: EN_RECIENTES })),
    )
  } catch (e) {
    console.warn('[estanteria] no se pudo traer «Por leer»', e)
    return { libros: [], total: null }
  }
}

/** 0.7.4: el servidor no conoce /libros/entrada (uno anterior a la 0.7.4): no se vuelve a preguntar en la sesión. */
let sinEntrada = false
/** Para las pruebas: la próxima carga vuelve a probar /libros/entrada. */
export const olvidarSinEntrada = () => {
  sinEntrada = false
}

/**
 * 0.7.4 · LA ENTRADA EN UNA PETICIÓN. Antes eran tres /libros/all (Leyendo, Por leer, Recién llegados) y
 * /estantes/all, y después un /estantes/{id}/libros por estante, en cascada. Ahora /libros/entrada (contrato
 * v1.16) da todo eso junto, con las mismas páginas. Null = hay que pedirlo como antes: un servidor sin la ruta
 * (404/405, se recuerda) o una respuesta que no es un ResultDTO. Cualquier otro fallo (sin red, 5xx) sube como
 * siempre: lo atiende useCarga (reintentos) con la última estantería guardada.
 */
export async function pedirEntrada(): Promise<ResultDTO<EntradaDTO> | null> {
  if (sinEntrada) return null
  try {
    const r = await librosService.entrada()
    return r && typeof r === 'object' && 'correct' in r ? r : null
  } catch (e) {
    const estado = (e as { response?: { status?: number } } | null)?.response?.status
    if (estado === 404 || estado === 405) {
      sinEntrada = true
      return null
    }
    throw e
  }
}

/**
 * 0.6.0 · SIN REPETIR LO DE AL LADO: «Recién llegados» va justo bajo el atril y «Por leer»; enseñar otra vez los
 * mismos libros dos baldas seguidas parecía un fallo. Quita los que ya se ven arriba; si no quedara ninguno (una
 * biblioteca pequeña), deja la balda como estaba antes que enseñarla vacía.
 */
export function sinRepetir(recientes: EjemplarDTO[], ...yaVistos: EjemplarDTO[][]): EjemplarDTO[] {
  const vistos = new Set(yaVistos.flat().map((l) => l.id))
  const quedan = recientes.filter((l) => !vistos.has(l.id))
  return quedan.length ? quedan : recientes
}

/** Cuántas columnas de mueble caben (módulos de ~420 px en el PC; una en el teléfono). */
export const columnasDeMueble = (ancho: number) => (ancho >= 1240 ? 3 : ancho >= 820 ? 2 : 1)

/**
 * Cómo se reparten n baldas en filas de como mucho `columnas` módulos, LLENANDO
 * cada fila (sin huecos a la derecha) y equilibradas: 4 en 3 columnas → 2 + 2.
 */
export function filasDeModulos(n: number, columnas: number): number[] {
  if (n <= 0) return []
  const c = Math.max(1, Math.min(columnas, n))
  const filas = Math.ceil(n / c)
  const base = Math.floor(n / filas)
  const resto = n % filas
  return Array.from({ length: filas }, (_, i) => base + (i < resto ? 1 : 0))
}

/*
 * LA ESTANTERÍA: un mueble de verdad. Arriba el ATRIL con lo que estás
 * leyendo; debajo las baldas: "Recién llegados" (por fecha de llegada),
 * "Favoritos" (en el orden que tú decidas, arrastrando) y tus colecciones. En
 * el PC las baldas se reparten en módulos lado a lado.
 */
const Estanteria: React.FC<Props> = ({
  modo,
  onAbrir,
  version,
  ancho,
  onVerCatalogo,
  onTraer,
  onRetomar,
  apaisado = false,
  onIrACita,
}) => {
  const { showToast } = useToast()
  const { user } = useAuth()
  const [datos, setDatos] = useState<Datos | null>(null)
  /* 0.7.2 (W-01): lo que se ve es la última estantería guardada, no la de ahora (sin red al abrir). */
  const [deCopia, setDeCopia] = useState(false)
  const hayDatos = useRef(false)
  hayDatos.current = datos != null
  const [ordenando, setOrdenando] = useState(false)
  const ordenEnCurso = useRef(false)
  /* Cómo agrupar y filtrar las baldas: se recuerda POR USUARIO, como los filtros del catálogo. */
  const [prefs, setPrefs] = useState<PreferenciasEstanteria>(PREFERENCIAS_INICIALES)
  const [listos, setListos] = useState(false)
  const { agrupar, filtros } = prefs
  const filtrando = contarFiltros(filtros) > 0
  /* Lo que cambia QUÉ se pide (el orden de las baldas solo cambia cómo se pinta). */
  const claveFiltros = JSON.stringify([filtros.autores, filtros.generos, filtros.formatos])

  useEffect(() => {
    AsyncStorage.getItem(claveEstanteria(user?.userId))
      .then((g) => setPrefs(leerPreferenciasEstanteria(g)))
      .catch(() => {})
      .finally(() => setListos(true))
  }, [user?.userId])

  const cambiarPrefs = useCallback(
    (p: PreferenciasEstanteria) => {
      setPrefs(p)
      AsyncStorage.setItem(claveEstanteria(user?.userId), JSON.stringify(p)).catch(() => {})
    },
    [user?.userId],
  )

  const tarea = useCallback(async () => {
    const porColecciones = agrupar === 'COLECCIONES'
    const juntos = porColecciones && !filtrando ? await pedirEntrada() : null
    let leyendo: ResultDTO<PageDTO<EjemplarDTO>>
    let porLeer: { libros: EjemplarDTO[]; total: number | null } | null
    let recientes: { libros: EjemplarDTO[]; total: number | null } | null
    let conLibros: { estante: EstanteDTO; libros: EjemplarDTO[] }[]
    let todos: EjemplarDTO[] | null
    if (juntos) {
      const e = exigir(juntos) as EntradaDTO
      /* La marca deCopia (service worker) es de toda la respuesta: «Leyendo» la hereda (sincronizarLeyendo). */
      leyendo = { ...juntos, object: e.leyendo }
      porLeer = porLeerDe(e.porLeer)
      recientes = await pedirRecientes(e.recientes)
      conLibros = (e.estantes ?? []).map((x) => ({ estante: x.estante, libros: x.libros ?? [] }))
      todos = null
    } else {
      const [ley, pl, rec, estantes, tds] = await Promise.all([
        librosService.todos({ pestana: 'LEYENDO', orden: 'ULTIMO_ABIERTO', page: 0, size: 20 }),
        porColecciones && !filtrando ? pedirPorLeer() : null,
        porColecciones && !filtrando ? pedirRecientes() : null,
        porColecciones ? estantesService.todos() : null,
        !porColecciones || filtrando ? pedirTodos(filtros) : null,
      ])
      const lista = estantes ? (exigir(estantes) ?? []) : []
      leyendo = ley
      porLeer = pl
      recientes = rec
      todos = tds
      conLibros = await Promise.all(
        lista.map(async (e) => ({ estante: e, libros: exigir(await estantesService.libros(e.id)) ?? [] })),
      )
    }
    conLibros.sort((a, b) => (a.estante.tipo === 'FAVORITOS' ? -1 : b.estante.tipo === 'FAVORITOS' ? 1 : 0))
    /* Filtrando por colecciones: cada balda enseña solo los libros que pasan el filtro. */
    const pasan = todos ? new Set(todos.map((l) => l.id)) : null
    const paginaLeyendo = exigir(leyendo)
    const enAtril = (paginaLeyendo?.list ?? []).filter((l) => l.tipo === 'LIBRO')
    /* C10.3: al cargar «Leyendo» (al abrir la app y tras cada cambio) se ajustan las copias sin conexión, en
       segundo plano. Si la página no trae todos, se pide la lista entera: lo que falte en ella se borraría. */
    const completa = paginaLeyendo != null && (paginaLeyendo.totalElements ?? 0) <= paginaLeyendo.list.length
    /* Una lista que el service worker sacó de su copia (sin red o red lenta) no decide qué copias se borran. */
    if (!vinoDeCopia(leyendo)) sincronizarLeyendo(completa ? paginaLeyendo.list : undefined)
    const nuevos: Datos = {
      leyendo: enAtril,
      porLeer: porLeer?.libros ?? [],
      totalPorLeer: porLeer?.total ?? null,
      recientes: recientes ? recientes.libros : (todos ?? []).slice(0, EN_RECIENTES),
      totalRecientes: recientes ? recientes.total : (todos?.length ?? null),
      estantes: pasan ? conLibros.map((e) => ({ ...e, libros: e.libros.filter((l) => pasan.has(l.id)) })) : conLibros,
      todos,
      agrupar,
    }
    setDatos(nuevos)
    setDeCopia(false)
    if (porColecciones && !filtrando) void guardarCopiaEstanteria(user?.userId, nuevos)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- claveFiltros resume autores/géneros/formatos
  }, [agrupar, claveFiltros, user?.userId])
  const { cargando, error, sinRed, cargar } = useCarga(tarea)

  /* W-01: mientras llega la de ahora, la última que se vio (solo la vista de siempre: colecciones sin filtros). */
  useEffect(() => {
    if (!listos || agrupar !== 'COLECCIONES' || filtrando) return
    let vivo = true
    void leerCopiaEstanteria(user?.userId, esCopiaDeEstanteria).then((c) => {
      if (!vivo || !c || hayDatos.current) return
      setDatos(c)
      setDeCopia(true)
    })
    return () => {
      vivo = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al abrir (o cambiar de cuenta)
  }, [listos, user?.userId])

  useEffect(() => {
    if (listos) cargar()
  }, [cargar, version, listos])

  const reemplazar = useCallback((l: EjemplarDTO) => {
    setDatos(
      (d) =>
        d && {
          ...d,
          leyendo: d.leyendo.map((x) => (x.id === l.id ? l : x)),
          porLeer: d.porLeer.map((x) => (x.id === l.id ? l : x)),
          recientes: d.recientes.map((x) => (x.id === l.id ? l : x)),
          estantes: d.estantes.map((e) => ({ ...e, libros: e.libros.map((x) => (x.id === l.id ? l : x)) })),
          todos: d.todos && d.todos.map((x) => (x.id === l.id ? l : x)),
        },
    )
  }, [])
  usePreparacion(datos?.recientes ?? [], reemplazar)
  /* C10.4: «⋯» en cada libro del atril → hoja para quitarlo de «Leyendo» (con «Deshacer»). */
  const quitar = useQuitarDeLeyendo(cargar, onRetomar ? onAbrir : undefined)

  const reordenar = async (estanteId: string, desde: number, hasta: number) => {
    /* Un movimiento a la vez (BI-28): dos toques seguidos no mandan dos órdenes cruzadas. */
    if (ordenEnCurso.current) return
    const actual = datos?.estantes.find((e) => e.estante.id === estanteId)
    if (!actual) return
    const mov = movimientoDeOrden(actual.libros, desde, hasta)
    if (!mov) return
    const antes = actual.libros
    const poner = (libros: EjemplarDTO[]) =>
      setDatos(
        (d) => d && { ...d, estantes: d.estantes.map((e) => (e.estante.id === estanteId ? { ...e, libros } : e)) },
      )
    ordenEnCurso.current = true
    poner(mov.lista)
    try {
      const r = await estantesService.ordenar(estanteId, mov.cuerpo)
      if (!r.correct) throw new Error(r.message)
    } catch (e) {
      console.error('[estanteria] no se pudo ordenar', e)
      poner(antes)
      showToast('error', MENSAJES.ordenFallo)
    } finally {
      ordenEnCurso.current = false
    }
  }

  /* Por género o autor: las baldas salen de agrupar todos los libros (si el filtro es de
     ese mismo tipo, solo sus baldas). */
  const grupos = useMemo(() => {
    if (agrupar === 'COLECCIONES' || !datos?.todos || datos.agrupar !== agrupar) return null
    return agruparLibros(datos.todos, agrupar, prefs.orden, agrupar === 'GENERO' ? filtros.generos : filtros.autores)
  }, [agrupar, datos?.todos, datos?.agrupar, prefs.orden, filtros.generos, filtros.autores])

  const barra = <BarraBaldas prefs={prefs} onCambiar={cambiarPrefs} version={version} />
  const quitarFiltros = () => cambiarPrefs({ ...prefs, filtros: PREFERENCIAS_INICIALES.filtros })

  if (cargando && !datos)
    return (
      <View testID="estanteria">
        {barra}
        {/* F3: la silueta de las baldas mientras llegan los libros. */}
        <Esqueleto variante="baldas" ancho={ancho} />
      </View>
    )
  if (error && !datos)
    return (
      <View testID="estanteria">
        {barra}
        <EstadoError mensaje={error} onReintentar={cargar} />
      </View>
    )
  if (!datos) return null

  const columnas = columnasDeMueble(ancho)
  const escala = columnas > 1 ? 1.08 : 1
  const anchoDe = (n: number) => {
    const filas = filasDeModulos(n, columnas)
    const porFila = Math.max(...filas, 1)
    return { filas, anchoBalda: Math.max(280, (ancho - 40) / porFila - (porFila > 1 ? 12 : 0)) }
  }

  /* Cambiando de agrupación, mientras llegan los libros, una espera y no baldas vacías. */
  const esperando = datos.agrupar !== agrupar || (agrupar !== 'COLECCIONES' && !grupos)
  const conPorLeer = !grupos && datos.porLeer.length > 0
  const nBaldas = grupos ? Math.max(1, grupos.length) : 1 + (conPorLeer ? 1 : 0) + datos.estantes.length
  const { filas, anchoBalda } = anchoDe(nBaldas)

  const baldasPorGrupo = (gs: NonNullable<typeof grupos>): React.ReactElement[] =>
    gs.length
      ? gs.map((g, i) => (
          <Estante
            key={`grupo-${g.clave}`}
            id={`grupo-${g.clave}`}
            indiceBalda={i}
            titulo={g.nombre}
            libros={g.libros}
            modo={modo}
            onAbrir={onAbrir}
            anchoBalda={anchoBalda}
            escala={escala}
            acciones={
              g.resto || gs.length < 2 ? null : (
                <BotonIcono
                  icono="filtro"
                  etiqueta={`Ver solo ${g.nombre}`}
                  onPress={() =>
                    cambiarPrefs({
                      ...prefs,
                      filtros:
                        agrupar === 'GENERO'
                          ? { ...filtros, generos: [g.nombre] }
                          : { ...filtros, autores: [g.nombre] },
                    })
                  }
                  testID={`solo-${g.clave}`}
                  tamano={20}
                />
              )
            }
          />
        ))
      : [
          <Estante
            key="nada"
            id="nada"
            titulo={filtrando ? 'Nada coincide' : 'Sin libros'}
            libros={[]}
            modo={modo}
            onAbrir={onAbrir}
            anchoBalda={anchoBalda}
            escala={escala}
            vacio={
              filtrando
                ? 'Ningún libro pasa estos filtros. Prueba quitando alguno.'
                : 'Aquí aparecen los libros que vas trayendo.'
            }
            accionVacio={
              filtrando
                ? { titulo: 'Quitar filtros', icono: 'close', onPress: quitarFiltros }
                : onTraer
                  ? { titulo: 'Traer libros', icono: 'upload', onPress: onTraer }
                  : undefined
            }
          />,
        ]

  const desplazar = conPorLeer ? 1 : 0
  const baldaPorLeer = conPorLeer ? (
    <Estante
      key="por-leer"
      id="por-leer"
      indiceBalda={0}
      titulo="Por leer"
      libros={datos.porLeer}
      total={datos.totalPorLeer}
      onVerTodos={onVerCatalogo ? () => onVerCatalogo('POR_LEER', 'RECIENTES') : undefined}
      modo={modo}
      onAbrir={onAbrir}
      anchoBalda={anchoBalda}
      escala={escala}
      vacio="Marca libros como «Por leer» y los tendrás aquí, a mano."
    />
  ) : null
  const baldas: React.ReactElement[] = grupos
    ? baldasPorGrupo(grupos)
    : [
        ...(baldaPorLeer ? [baldaPorLeer] : []),
        <Estante
          key="recientes"
          id="recientes"
          indiceBalda={desplazar}
          titulo={filtrando ? 'Lo que coincide' : 'Recién llegados'}
          libros={filtrando ? datos.recientes : sinRepetir(datos.recientes, datos.leyendo, datos.porLeer)}
          total={datos.totalRecientes}
          onVerTodos={onVerCatalogo && !filtrando ? () => onVerCatalogo('TODO', 'RECIENTES') : undefined}
          modo={modo}
          onAbrir={onAbrir}
          anchoBalda={anchoBalda}
          escala={escala}
          vacio={filtrando ? 'Ningún libro pasa estos filtros.' : 'Aquí aparecen los libros que vas trayendo.'}
          accionVacio={
            filtrando
              ? { titulo: 'Quitar filtros', icono: 'close', onPress: quitarFiltros }
              : onTraer
                ? { titulo: 'Traer libros', icono: 'upload', onPress: onTraer }
                : undefined
          }
        />,
        ...datos.estantes.map(({ estante, libros }, i) => (
          <Estante
            key={estante.id}
            indiceBalda={i + 1 + desplazar}
            id={estante.id}
            titulo={estante.nombre}
            libros={libros}
            modo={modo}
            colorMadera={estante.colorMadera}
            onAbrir={onAbrir}
            anchoBalda={anchoBalda}
            escala={escala}
            ordenable={estante.tipo === 'FAVORITOS'}
            ordenando={estante.tipo === 'FAVORITOS' && ordenando}
            onAlternarOrden={() => setOrdenando((o) => !o)}
            onReordenar={(d, h) => reordenar(estante.id, d, h)}
            vacio={
              estante.tipo === 'FAVORITOS'
                ? 'Marca un libro con ♥ y aparecerá aquí.'
                : 'Añade libros a esta colección desde su ficha, en «Datos».'
            }
          />
        )),
      ]

  return (
    <View testID="estanteria">
      {barra}
      {(deCopia || sinRed) && error ? <AvisoSinRed copia={deCopia} onReintentar={cargar} /> : null}
      {quitar.aviso}
      {quitar.hoja}
      <Mueble testID="mueble" grande={columnas > 1} apaisado={apaisado}>
        <Atril
          libros={datos.leyendo}
          onAbrir={onRetomar ?? onAbrir}
          onOpciones={quitar.abrir}
          /* 0.5.4: lo que llega ya no es «Por leer» (llega sin estado): sin nada elegido, a todo el catálogo. */
          onElegir={() => onVerCatalogo?.(datos.porLeer.length ? 'POR_LEER' : 'TODO', 'RECIENTES')}
          anchoPortada={apaisado ? 88 : columnas > 1 ? 140 : 104}
        />
        {onIrACita ? (
          <View style={styles.cita}>
            <CitaDelDia onIr={onIrACita} version={version} />
          </View>
        ) : null}
        {esperando ? (
          <Spinner />
        ) : columnas > 1 ? (
          filas.map((n, f) => {
            const desde = filas.slice(0, f).reduce((a, b) => a + b, 0)
            return (
              <View key={f} style={styles.modulos}>
                {baldas.slice(desde, desde + n).map((b, i) => (
                  <Modulo key={b.key} ancho={`${100 / n}%`} conSeparador={i > 0}>
                    {b}
                  </Modulo>
                ))}
              </View>
            )
          })
        ) : (
          baldas
        )}
      </Mueble>
    </View>
  )
}

const styles = StyleSheet.create({
  modulos: { flexDirection: 'row' },
  cita: { paddingHorizontal: 14 },
})

export default Estanteria
