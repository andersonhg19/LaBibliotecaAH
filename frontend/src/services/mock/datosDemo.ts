import type { CandidatoDatosDTO, EjemplarDTO, SugerenciaDatosDTO } from '@tipos'

/*
 * 0.7.0 · DEMO de «Buscar datos»: lo que respondería Open Library para los libros de la demostración (todos de
 * dominio público). Las portadas son SVG en data: (las de verdad llegan como JPEG desde el servidor).
 */

const SABIDOS: Record<string, Partial<CandidatoDatosDTO>> = {
  'ej-subido': {
    titulo: 'Cuentos de la Alhambra',
    autores: ['Washington Irving'],
    anio: 1832,
    editorial: 'Ediciones del Patio',
    sinopsis: 'Leyendas y estampas de la Alhambra de Granada, escritas mientras el autor vivía en el palacio.',
    generos: ['Cuentos', 'Viajes'],
  },
  'ej-trafalgar': {
    sinopsis: 'Gabriel Araceli, ya anciano, recuerda cómo vivió de muchacho la batalla de Trafalgar.',
    editorial: 'Imprenta de José María Pérez',
    saga: 'Episodios nacionales',
    numeroSaga: 1,
  },
  'ej-perfecta': {
    sinopsis: 'Pepe Rey llega a Orbajosa para casarse con su prima Rosario y choca con la intolerancia del pueblo.',
    editorial: 'Imprenta de José María Pérez',
    saga: 'Novelas de la primera época',
    numeroSaga: 1,
  },
}

/** Una tapa de cuero sencilla con el título, como SVG en data: (la demo no sale a internet). */
export function tapaDemo(titulo: string, color = '#5B1F1A'): string {
  const t = titulo.replace(/[<&>"]/g, '').slice(0, 40)
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300" viewBox="0 0 200 300">` +
    `<rect width="200" height="300" fill="${color}"/>` +
    `<rect x="12" y="12" width="176" height="276" fill="none" stroke="#C9A24A" stroke-width="2"/>` +
    `<text x="100" y="150" fill="#E8C872" font-family="Georgia, serif" font-size="16" text-anchor="middle">${t}</text>` +
    `</svg>`
  return `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`
}

/** Las miniaturas de los últimos candidatos, por su portadaId (para «aplicar» en la demo). */
export const miniaturasDemo = new Map<number, string>()

export function candidatosDemo(l: EjemplarDTO): CandidatoDatosDTO[] {
  const sabido = SABIDOS[l.id] ?? {}
  const titulo = sabido.titulo ?? l.titulo
  const base: CandidatoDatosDTO = {
    clave: `/works/OL${l.id.length}W`,
    titulo,
    subtitulo: l.subtitulo,
    autores: sabido.autores ?? l.autores,
    anio: l.anio ?? sabido.anio ?? null,
    editorial: sabido.editorial ?? l.editorial ?? 'Ediciones del Patio',
    isbn: null,
    sinopsis: sabido.sinopsis ?? l.sinopsis ?? `Edición de dominio público de «${titulo}».`,
    generos: sabido.generos ?? l.generos,
    saga: sabido.saga ?? null,
    numeroSaga: sabido.numeroSaga ?? null,
    portadaId: 1000 + Object.keys(SABIDOS).indexOf(l.id) + 2,
    portadaMiniatura: null,
  }
  const otra: CandidatoDatosDTO = {
    ...base,
    clave: `${base.clave}-b`,
    editorial: 'Biblioteca clásica',
    anio: base.anio ? base.anio + 40 : null,
    sinopsis: null,
    saga: null,
    numeroSaga: null,
    portadaId: base.portadaId! + 500,
  }
  return [base, otra].map((c, i) => {
    const mini = tapaDemo(titulo, i === 0 ? '#5B1F1A' : '#1F3A2B')
    miniaturasDemo.set(c.portadaId!, mini)
    return { ...c, portadaMiniatura: mini }
  })
}

/** 0.7.2: el libro de la demostración con datos encontrados solos, pendientes de revisar. */
export const SUGERIDO_DEMO = 'ej-perfecta'

/** La sugerencia de ese libro (null en los demás o si ya se aplicó o descartó en esta visita). */
export function sugerenciaDemo(l: EjemplarDTO, quitadas: Set<string>): SugerenciaDatosDTO | null {
  if (l.id !== SUGERIDO_DEMO || quitadas.has(l.id)) return null
  return {
    motivo: 'Open Library tiene un libro parecido del mismo autor',
    confianza: 'MEDIA',
    candidato: candidatosDemo(l)[0],
  }
}
