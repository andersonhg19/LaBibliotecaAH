import { ordenarAnotaciones } from '@logica/anotaciones'
import { fechaCasa } from '@logica/estadisticas'
import { fechaCorta } from '@logica/formato'
import type { AnotacionDTO, EjemplarDTO, TipoAnotacion } from '@tipos'

/** 0.7.1: la cita del día guardada en el dispositivo, una clave por cuenta (lleva texto de sus notas). */
export const PREFIJO_CITA_DEL_DIA = '@biblioteca_ah_cita_del_dia_'

/*
 * MIS NOTAS: filtrar, buscar y ordenar las anotaciones de todos los libros.
 * Lógica pura (la pantalla solo pinta): se prueba sin montar nada.
 */

export interface GrupoNotas {
  libro: EjemplarDTO
  notas: AnotacionDTO[]
}

export interface FiltroNotas {
  texto: string
  /** Hex del color, o null = todos. */
  color: string | null
  /** RESALTADO (subrayado), NOTA, MARCADOR, o null = todos. */
  tipo: TipoAnotacion | null
}

export const FILTRO_NOTAS_INICIAL: FiltroNotas = { texto: '', color: null, tipo: null }

/** Sin tildes ni mayúsculas: "Lámpara" se encuentra escribiendo "lampara". */
export const normalizar = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export function cumpleFiltro(a: AnotacionDTO, libro: EjemplarDTO, f: FiltroNotas): boolean {
  if (f.tipo && a.tipo !== f.tipo) return false
  if (f.color && (a.color ?? '').toLowerCase() !== f.color.toLowerCase()) return false
  const q = normalizar(f.texto.trim())
  if (!q) return true
  return [a.textoCitado, a.nota, libro.titulo, ...(libro.autores ?? [])].some((x) => x && normalizar(x).includes(q))
}

/** Los grupos con solo lo que pasa el filtro (y sin grupos vacíos). */
export function filtrarGrupos(grupos: GrupoNotas[], f: FiltroNotas): GrupoNotas[] {
  return grupos
    .map((g) => ({ libro: g.libro, notas: g.notas.filter((a) => cumpleFiltro(a, g.libro, f)) }))
    .filter((g) => g.notas.length > 0)
}

/** Vista "Todas": cada nota con su libro, de la más nueva a la más vieja. */
export function porFecha(grupos: GrupoNotas[]): { libro: EjemplarDTO; nota: AnotacionDTO }[] {
  return grupos
    .flatMap((g) => g.notas.map((nota) => ({ libro: g.libro, nota })))
    .sort((a, b) => (b.nota.creado ?? '').localeCompare(a.nota.creado ?? ''))
}

/** Lo que se le pasa al lector para abrir el libro justo en una cita (por su frase o, en lo antiguo, su CFI). */
export const lugarDeLaCita = (id: string, a: Pick<AnotacionDTO, 'fraseInicio' | 'cfi'>) => ({
  id,
  ...(a.fraseInicio ? { frase: a.fraseInicio } : {}),
  ...(a.cfi ? { cfi: a.cfi } : {}),
})

/** La cita lista para copiar o compartir: «…» — Autor, Título. */
export function citaParaCompartir(a: AnotacionDTO, libro: EjemplarDTO): string {
  const autor = libro.autores?.length ? `${libro.autores.join(', ')}, ` : ''
  const cita = a.textoCitado ? `«${a.textoCitado.trim()}»\n— ${autor}${libro.titulo}` : `${libro.titulo}`
  return a.nota ? `${cita}\n\nMi nota: ${a.nota.trim()}` : cita
}

/**
 * 0.6.2 «Copiar todas» (pestaña Notas de la ficha): las citas y notas del libro en orden de lectura, con el título y
 * el autor una sola vez arriba. Los marcadores sin texto no aportan nada al copiarlas: se omiten.
 */
export function cuadernoDelLibro(lista: readonly AnotacionDTO[], libro: EjemplarDTO): string {
  const autor = libro.autores?.length ? ` — ${libro.autores.join(', ')}` : ''
  const entradas = conTexto(lista).map((a) => {
    const cita = a.textoCitado?.trim() ? `«${a.textoCitado.trim()}»` : ''
    const nota = a.nota?.trim() ? `Mi nota: ${a.nota.trim()}` : ''
    return [cita, nota].filter(Boolean).join('\n')
  })
  return [`${libro.titulo}${autor}`, ...entradas].join('\n\n')
}

/** Las anotaciones que dicen algo (cita o nota): un marcador suelto no aporta nada al copiar ni al exportar. */
const conTexto = (lista: readonly AnotacionDTO[]) => lista.filter((a) => a.textoCitado?.trim() || a.nota?.trim())

/*
 * 0.7.1 · EXPORTAR EL CUADERNO A UN ARCHIVO (.md), como el «Exportar» de Kindle o Readwise: el mismo contenido que
 * «Copiar todas», pero con estructura (libro, capítulo, cita, nota y fecha) para guardarlo o abrirlo en otra app.
 */

/** Escapa lo que Markdown leería como formato (un «#» al empezar, asteriscos, corchetes…), y nada más. */
export const escaparMd = (t: string) =>
  t
    /* Revisión 0.7.1: una sangría de 4 espacios (o un tabulador) sería un bloque de código: fuera. */
    .replace(/^(?: {4,}|\t)[ \t]*/gm, '')
    .replace(/([\\`*_[\]{}<>#|~])/g, '\\$1')
    /* Revisión 0.7.1: una línea de solo «===» o «---» convertiría la anterior en título (setext). */
    .replace(/^([ \t]*)(=+|-+)([ \t]*)$/gm, '$1\\$2$3')
    .replace(/^(\s*)([-+])(\s)/gm, '$1\\$2$3')
    .replace(/^(\s*\d+)\.(\s)/gm, '$1\\.$2')

/** Un texto en cita de Markdown: cada línea con su «> » (una línea en blanco queda como «>»). */
const enCita = (t: string) =>
  escaparMd(t.trim())
    .split(/\r?\n/)
    .map((l) => (l.trim() ? `> ${l}` : '>'))
    .join('\n')

function libroEnMd(g: GrupoNotas, nivel: 1 | 2): string[] {
  const h = '#'.repeat(nivel)
  const autores = g.libro.autores?.filter(Boolean) ?? []
  const partes = [`${h} ${escaparMd(g.libro.titulo)}`]
  if (autores.length) partes.push(`*${escaparMd(autores.join(', '))}*`)
  let capitulo: number | null = null
  for (const a of ordenarAnotaciones(conTexto(g.notas))) {
    const cap = a.capitulo ?? 0
    if (cap !== capitulo) {
      capitulo = cap
      partes.push(`${h}# Capítulo ${cap + 1}`)
    }
    if (a.textoCitado?.trim()) partes.push(enCita(a.textoCitado))
    if (a.nota?.trim()) partes.push(`**Mi nota:** ${escaparMd(a.nota.trim())}`)
    const fecha = fechaCorta(a.creado)
    if (fecha) partes.push(`_${fecha}_`)
  }
  return partes
}

/**
 * El cuaderno en Markdown. Un libro: su título arriba. Varios («Mis notas»): un título general y cada libro en su
 * sección. Las citas en orden de lectura, agrupadas por capítulo; los marcadores sin texto se omiten.
 */
export function cuadernoMarkdown(grupos: readonly GrupoNotas[], ahora: Date = new Date()): string {
  const conAlgo = grupos.filter((g) => conTexto(g.notas).length)
  const pie = `_Exportado de La Biblioteca AH el ${fechaCorta(ahora.toISOString())}._`
  if (conAlgo.length === 1) return [...libroEnMd(conAlgo[0], 1), '---', pie].join('\n\n') + '\n'
  const cuerpo = conAlgo.flatMap((g) => libroEnMd(g, 2))
  return ['# Mis notas', ...cuerpo, '---', pie].join('\n\n') + '\n'
}

/** Un nombre de archivo que vale en cualquier sistema: «notas-cien-anos-de-soledad-2026-12-14.md». */
export function nombreArchivoNotas(titulo: string | null, ahora: Date = new Date()): string {
  const base = titulo
    ? normalizar(titulo)
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60)
        .replace(/-+$/, '')
    : ''
  return `${titulo ? `notas-${base || 'libro'}` : 'mis-notas'}-${fechaCasa(ahora)}.md`
}

/*
 * 0.7.1 · LA CITA DEL DÍA (el repaso de Readwise): una de tus citas en la entrada, la misma todo el día y otra al
 * siguiente, sin repetir las que ya salieron hace poco.
 */

/** Lo que se guarda de la cita del día (en el dispositivo, para no volver a pedirla en todo el día). */
export interface CitaDelDia {
  dia: string
  anotacionId: string
  ejemplarId: string
  texto: string
  titulo: string
  fraseInicio: string | null
  cfi: string | null
}

/** Cuántas citas recientes se evitan antes de repetir. */
export const CITAS_RECIENTES = 30
/** Una cita más corta que esto («sí», «capítulo 3») no dice nada sola en la entrada. */
export const LARGO_MINIMO_CITA = 25

/** Un número estable a partir de un texto (FNV-1a): el mismo día da siempre la misma elección. */
export function semilla(texto: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/** Las citas que valen para el día: subrayados o notas con texto citado de cierto largo. */
export function citasCandidatas(grupos: readonly GrupoNotas[]): { libro: EjemplarDTO; nota: AnotacionDTO }[] {
  return grupos.flatMap((g) =>
    g.notas
      .filter((a) => a.id && a.tipo !== 'MARCADOR' && (a.textoCitado?.trim().length ?? 0) >= LARGO_MINIMO_CITA)
      .map((nota) => ({ libro: g.libro, nota })),
  )
}

/**
 * La cita de `dia` («2026-12-14»): determinista (ordenadas por id y elegida con la semilla del día), evitando las
 * `recientes` mientras quede alguna sin salir. null si no hay ninguna.
 */
export function elegirCitaDelDia(
  candidatas: readonly { libro: EjemplarDTO; nota: AnotacionDTO }[],
  dia: string,
  recientes: readonly string[] = [],
): CitaDelDia | null {
  if (!candidatas.length) return null
  const ordenadas = [...candidatas].sort((a, b) => (a.nota.id ?? '').localeCompare(b.nota.id ?? ''))
  const nuevas = ordenadas.filter((c) => !recientes.includes(c.nota.id ?? ''))
  const pool = nuevas.length ? nuevas : ordenadas
  const { libro, nota } = pool[semilla(dia) % pool.length]
  return {
    dia,
    anotacionId: nota.id ?? '',
    ejemplarId: libro.id,
    texto: (nota.textoCitado ?? '').trim(),
    titulo: libro.titulo,
    fraseInicio: nota.fraseInicio,
    cfi: nota.cfi,
  }
}

/** Los libros de los que se miran las citas cada día (no todos: la entrada no debe pedir 100 cuadernos). */
export const LIBROS_POR_DIA = 8

/** Qué libros (con notas) se miran hoy: un orden barajado con la semilla del día, estable todo el día. */
export function librosDelDia<T extends { id: string }>(libros: readonly T[], dia: string, n = LIBROS_POR_DIA): T[] {
  return [...libros]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((l) => ({ l, k: semilla(`${dia}:${l.id}`) }))
    .sort((a, b) => a.k - b.k)
    .slice(0, n)
    .map((x) => x.l)
}

/** Cuántas notas hay en total en unos grupos. */
export const totalNotas = (grupos: GrupoNotas[]) => grupos.reduce((n, g) => n + g.notas.length, 0)
