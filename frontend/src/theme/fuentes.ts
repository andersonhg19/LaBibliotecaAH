/*
 * TIPOGRAFÍA DE LA BIBLIOTECA.
 *
 * Tres voces, como en una biblioteca de verdad:
 *   · Cormorant Garamond para los títulos (rótulos de estante, portadas, lomos).
 *   · Inter para la interfaz (botones, etiquetas, cifras).
 *   · Literata para leer (y EB Garamond / Lora como alternativas en el lector).
 *
 * Los nombres son los que registra expo-font (los de @expo-google-fonts, que se usaban antes). Si la
 * fuente aún no cargó, el navegador cae en la serif / sans del sistema: por eso
 * cada familia lleva su respaldo en `familiaWeb`.
 *
 * 0.7.2 (QA web, rendimiento): las fuentes van en WOFF2 desde public/fuentes (antes 5,2 MB de TTF). Las de la
 * interfaz, recortadas a los alfabetos latinos y la puntuación (public/fuentes/ui); Literata es UN solo archivo para
 * la interfaz y el lector (antes iba dos veces).
 */
export const fuentes = {
  titulo: 'CormorantGaramond_600SemiBold',
  tituloNegrita: 'CormorantGaramond_700Bold',
  tituloCursiva: 'CormorantGaramond_500Medium_Italic',
  ui: 'Inter_400Regular',
  uiMedia: 'Inter_500Medium',
  uiSemi: 'Inter_600SemiBold',
  uiNegrita: 'Inter_700Bold',
  lectura: 'Literata_400Regular',
} as const

/** Dónde está cada fuente de la interfaz (expo-font las registra con estos nombres al arrancar). */
export const ARCHIVOS_FUENTES_APP: Record<(typeof fuentes)[keyof typeof fuentes], string> = {
  CormorantGaramond_600SemiBold: '/fuentes/ui/CormorantGaramond-600.woff2',
  CormorantGaramond_700Bold: '/fuentes/ui/CormorantGaramond-700.woff2',
  CormorantGaramond_500Medium_Italic: '/fuentes/ui/CormorantGaramond-500-cursiva.woff2',
  Inter_400Regular: '/fuentes/ui/Inter-400.woff2',
  Inter_500Medium: '/fuentes/ui/Inter-500.woff2',
  Inter_600SemiBold: '/fuentes/ui/Inter-600.woff2',
  Inter_700Bold: '/fuentes/ui/Inter-700.woff2',
  Literata_400Regular: '/fuentes/Literata-Regular.woff2',
}

/** Las familias que ofrece el lector, con el nombre que ve el usuario. */
export const FUENTES_LECTOR = [
  {
    clave: 'literata',
    nombre: 'Literata',
    css: "'Literata', Georgia, serif",
    archivo: 'Literata-Regular.woff2',
    cursiva: 'Literata-Italic.woff2',
  },
  {
    clave: 'garamond',
    nombre: 'EB Garamond',
    css: "'EB Garamond', Garamond, serif",
    archivo: 'EBGaramond-Regular.woff2',
    cursiva: 'EBGaramond-Italic.woff2',
  },
  {
    clave: 'lora',
    nombre: 'Lora',
    css: "'Lora', Georgia, serif",
    archivo: 'Lora-Regular.woff2',
    cursiva: 'Lora-Italic.woff2',
  },
  /*
   * 0.4.0 (F13): dos letras pensadas para leer mejor. Atkinson Hyperlegible
   * (Braille Institute) distingue bien las letras parecidas (I l 1, O 0); la
   * OpenDyslexic, con la base más pesada, ayuda a algunas personas con
   * dislexia. Las dos con licencia OFL 1.1 (public/fuentes/OFL-*.txt).
   */
  {
    clave: 'atkinson',
    nombre: 'Atkinson Hyperlegible',
    css: "'Atkinson Hyperlegible', Verdana, sans-serif",
    archivo: 'AtkinsonHyperlegible-Regular.woff2',
    cursiva: 'AtkinsonHyperlegible-Italic.woff2',
  },
  {
    clave: 'opendyslexic',
    nombre: 'OpenDyslexic',
    css: "'OpenDyslexic', Verdana, sans-serif",
    archivo: 'OpenDyslexic-Regular.woff2',
    cursiva: 'OpenDyslexic-Italic.woff2',
  },
] as const

/** El formato de @font-face según la extensión del archivo. */
export const formatoFuente = (archivo: string): string => (archivo.endsWith('.woff2') ? 'woff2' : 'truetype')

export type ClaveFuenteLector = (typeof FUENTES_LECTOR)[number]['clave']
