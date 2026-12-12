import { LECTOR_PAPEL } from '@componentes/lector/disenoLector'
import { COLORES_RESALTADO, LARGO_CONTEXTO } from '@logica/anotaciones'
import type { AnotacionDTO } from '@tipos'

/*
 * 0.6.2 · «GUARDAR ESTA FRASE» MIENTRAS SE ESCUCHA (como el «+Clip» de Audible o el marcador de Libby: un toque,
 * sin pausar, y la nota después). Se guarda en la misma tabla de anotaciones que el lector (sin migración):
 *
 *   · Con el texto del capítulo (frases/cap-NNN.json): un RESALTADO de la frase entera, anclado por su id de frase
 *     (offsets 0…largo) y con la cita y su contexto (tercera ancla). El lector lo pinta al abrir ese capítulo.
 *   · Sin texto (no se pudo leer el capítulo): un MARCADOR en esa frase; nada se pierde.
 */

/** Una frase del texto del capítulo (lo que trae frases/cap-NNN.json). */
export interface FraseConTexto {
  id: string
  texto: string
  esTitulo?: boolean
}

/**
 * Qué frase se guarda de verdad. Un título de capítulo no es una cita: si lo «oído» es el título (se pulsó justo
 * al empezar el capítulo), vale la frase que ya suena si no es otro título; si no hay ninguna, null (no hay nada
 * que guardar todavía). `actualId` es la que suena (puede ser la misma).
 */
export function fraseGuardable(
  oidaId: string,
  actualId: string | null | undefined,
  frases: readonly FraseConTexto[] | null,
): string | null {
  const esTitulo = (id: string) => !!frases?.find((f) => f.id === id)?.esTitulo
  if (!esTitulo(oidaId)) return oidaId
  if (actualId && actualId !== oidaId && !esTitulo(actualId)) return actualId
  return null
}

/** El color de lo guardado escuchando: el ámbar de siempre (el primero de los resaltados). */
export const COLOR_FRASE_GUARDADA = COLORES_RESALTADO[0].hex

const unir = (frases: readonly FraseConTexto[]) => frases.map((f) => f.texto).join(' ')

/** La anotación que guarda la frase `fraseId` del capítulo; MARCADOR si no hay texto para ella. */
export function anotacionDeFrase(
  ejemplarId: string,
  capitulo: number,
  fraseId: string,
  frases: readonly FraseConTexto[] | null,
): AnotacionDTO {
  const k = frases ? frases.findIndex((f) => f.id === fraseId) : -1
  const texto = k >= 0 && frases ? frases[k].texto.trim() : ''
  const base = {
    ejemplarId,
    cfi: null,
    fraseInicio: fraseId,
    offsetInicio: 0,
    fraseFin: fraseId,
    versionTexto: 1,
    nota: null,
    capitulo,
  }
  if (!texto || !frases) {
    return {
      ...base,
      tipo: 'MARCADOR',
      color: LECTOR_PAPEL.cinta,
      offsetFin: 0,
      textoCitado: null,
      prefijo: null,
      sufijo: null,
    }
  }
  return {
    ...base,
    tipo: 'RESALTADO',
    color: COLOR_FRASE_GUARDADA,
    offsetFin: frases[k].texto.length,
    textoCitado: texto,
    // El contexto, como en el texto: lo de antes acaba en el espacio que separa las frases (y lo de después empieza en él).
    prefijo: k > 0 ? `${unir(frases.slice(Math.max(0, k - 2), k))} `.slice(-LARGO_CONTEXTO) : null,
    sufijo: k < frases.length - 1 ? ` ${unir(frases.slice(k + 1, k + 3))}`.slice(0, LARGO_CONTEXTO) : null,
  }
}
