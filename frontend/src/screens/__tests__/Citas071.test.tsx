import React from 'react'

import AsyncStorage from '@react-native-async-storage/async-storage'
import { fireEvent, render, waitFor } from '@testing-library/react-native'

import CitaDelDia, { cargarCitaDelDia, claveCitaDelDia } from '@componentes/estanteria/CitaDelDia'
import AjustesScreen from '@pantallas/ajustes/AjustesScreen'
import FichaLibro from '@pantallas/libro/FichaLibro'
import NotasScreen from '@pantallas/notas/NotasScreen'
import { anotacionesService, librosService, vocesService } from '@servicios/bibliotecaService'
import { CAPITULOS_DEMO, librosIniciales } from '@servicios/mock/datos'
import type { AnotacionDTO, EjemplarDTO } from '@tipos'
import { descargarTexto } from '@utils/compartirCita'

import { Envoltura, conSesionAbierta, navDePrueba, ok } from '../../pruebas/entornoDePantallas'

/*
 * 0.7.1 · Repasar y exportar tus citas: la cita del día en la entrada, «Descargar» en la ficha y en Mis notas, y
 * los ajustes nuevos («Tus citas»).
 */

jest.mock('@servicios/bibliotecaService')
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true, replace: jest.fn() }),
}))
jest.mock('@contextos/VozContext', () => ({
  motor: new Proxy({}, { get: () => () => undefined }),
  useVoz: () => ({}),
  useVozSel: (elegir: (e: unknown) => unknown) => elegir({}),
}))

const LIBRO = librosIniciales().find((l) => l.id === 'ej-guardian') as EjemplarDTO
const pagina = (list: EjemplarDTO[]) => ok({ list, total: list.length, page: 0, size: 100 })
const NOTAS = [
  {
    id: 'n1',
    ejemplarId: 'ej-guardian',
    tipo: 'RESALTADO',
    color: '#E8B04B',
    textoCitado: 'Era de noche y el faro giraba sobre el agua quieta.',
    nota: null,
    fraseInicio: 'c001-s00001',
    cfi: null,
    capitulo: 1,
    creado: '2026-12-10T12:00:00Z',
  },
  {
    id: 'n2',
    ejemplarId: 'ej-guardian',
    tipo: 'NOTA',
    color: '#9DB89A',
    textoCitado: 'Llovía.',
    nota: 'Qué *frío*',
    fraseInicio: null,
    cfi: 'epubcfi(/6/4)',
    capitulo: 0,
  },
] as AnotacionDTO[]

/** Un DOM mínimo para «descargar»: captura el archivo (Blob) y el nombre del enlace. */
function conDescarga() {
  const g = globalThis as Record<string, unknown>
  const antes = { document: g.document, nav: g.navigator, crear: URL.createObjectURL, soltar: URL.revokeObjectURL }
  const hechas: { nombre: string; blob: Blob }[] = []
  let ultimo: Blob | null = null
  URL.createObjectURL = jest.fn((b: Blob) => {
    ultimo = b
    return 'blob:x'
  })
  URL.revokeObjectURL = jest.fn()
  Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'Escritorio' }, configurable: true })
  g.document = {
    createElement: () => {
      const a = {
        style: {},
        download: '',
        click: () => hechas.push({ nombre: a.download, blob: ultimo as Blob }),
        remove: () => undefined,
      }
      return a
    },
    body: { appendChild: () => undefined },
  }
  return {
    hechas,
    restaurar: () => {
      g.document = antes.document
      Object.defineProperty(globalThis, 'navigator', { value: antes.nav, configurable: true })
      URL.createObjectURL = antes.crear
      URL.revokeObjectURL = antes.soltar
    },
  }
}

beforeEach(() => {
  jest.clearAllMocks()
  ;(AsyncStorage.getItem as jest.Mock).mockImplementation(async () => null)
  conSesionAbierta()
  ;(librosService.detalle as jest.Mock).mockResolvedValue(ok({ ...LIBRO, capitulos: CAPITULOS_DEMO, progreso: null }))
  ;(librosService.todos as jest.Mock).mockResolvedValue(pagina([{ ...LIBRO, nNotas: 2 }]))
  ;(anotacionesService.todas as jest.Mock).mockResolvedValue(ok(NOTAS))
  ;(vocesService.todas as jest.Mock).mockResolvedValue(ok([]))
})

describe('Descargar las notas en un archivo', () => {
  it('desde la ficha: un .md con el título, los capítulos en orden y las notas escapadas', async () => {
    const r = render(<FichaLibro ejemplarId="ej-guardian" />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByTestId('ficha-pestana-notas')).toBeTruthy())
    fireEvent.press(r.getByTestId('ficha-pestana-notas'))
    await waitFor(() => expect(r.getByTestId('descargar-notas')).toBeTruthy())
    expect(r.getByTestId('copiar-todas-notas')).toBeTruthy()
    const d = conDescarga()
    try {
      fireEvent.press(r.getByTestId('descargar-notas'))
      await waitFor(() => expect(d.hechas).toHaveLength(1))
      expect(d.hechas[0].nombre).toMatch(/^notas-[a-z0-9-]+-\d{4}-\d{2}-\d{2}\.md$/)
      expect(d.hechas[0].blob.type).toBe('text/markdown;charset=utf-8')
      const md = await d.hechas[0].blob.text()
      expect(md.startsWith(`# ${LIBRO.titulo}`)).toBe(true)
      expect(md.indexOf('## Capítulo 1')).toBeLessThan(md.indexOf('## Capítulo 2'))
      expect(md).toContain('**Mi nota:** Qué \\*frío\\*')
      expect(md).toContain('_10 dic 2026_')
    } finally {
      d.restaurar()
    }
  })

  it('en el teléfono, con hoja de compartir que acepta archivos, se comparte el archivo', async () => {
    const compartir = jest.fn(async () => undefined)
    Object.defineProperty(globalThis, 'navigator', {
      value: { userAgent: 'iPhone', share: compartir, canShare: () => true },
      configurable: true,
    })
    expect(await descargarTexto('notas.md', '# Hola')).toBe('compartida')
    const archivo = (compartir.mock.calls[0] as unknown as [{ files: File[] }])[0].files[0]
    expect(archivo.name).toBe('notas.md')
    // Cancelar la hoja no es un error.
    compartir.mockRejectedValueOnce(Object.assign(new Error('x'), { name: 'AbortError' }))
    expect(await descargarTexto('notas.md', '# Hola')).toBe('cancelada')
  })

  it('desde Mis notas: todas (o lo filtrado) y cada libro por separado', async () => {
    const d = conDescarga()
    try {
      const r = render(<NotasScreen navigation={navDePrueba()} route={{ key: 'n', name: 'Notas' }} />, {
        wrapper: Envoltura,
      })
      await waitFor(() => expect(r.getByTestId('descargar-mis-notas')).toBeTruthy())
      fireEvent.press(r.getByTestId('descargar-mis-notas'))
      await waitFor(() => expect(d.hechas).toHaveLength(1))
      fireEvent.press(r.getByTestId('descargar-notas-ej-guardian'))
      await waitFor(() => expect(d.hechas).toHaveLength(2))
      expect(d.hechas[1].nombre.startsWith('notas-')).toBe(true)
      expect(await d.hechas[1].blob.text()).toContain('> Era de noche')
    } finally {
      d.restaurar()
    }
  })
})

describe('La cita del día en la entrada', () => {
  it('se elige entre tus citas, se guarda para el resto del día y no vuelve a pedirse', async () => {
    const guardado: Record<string, string> = {}
    ;(AsyncStorage.getItem as jest.Mock).mockImplementation(async (k: string) => guardado[k] ?? null)
    ;(AsyncStorage.setItem as jest.Mock).mockImplementation(async (k: string, v: string) => {
      guardado[k] = v
    })
    const hoy = new Date('2026-12-14T15:00:00Z')
    const c = await cargarCitaDelDia('1', hoy)
    // «Llovía.» es demasiado corta: solo vale la otra.
    expect(c).toMatchObject({ anotacionId: 'n1', ejemplarId: 'ej-guardian', dia: '2026-12-14' })
    expect(JSON.parse(guardado[claveCitaDelDia('1')]).recientes).toEqual(['n1'])
    ;(librosService.todos as jest.Mock).mockClear()
    expect(await cargarCitaDelDia('1', hoy)).toEqual(c)
    expect(librosService.todos).not.toHaveBeenCalled()
  })

  it('sin citas no se pinta nada', async () => {
    ;(librosService.todos as jest.Mock).mockResolvedValue(pagina([]))
    const r = render(<CitaDelDia onIr={jest.fn()} />, { wrapper: Envoltura })
    await waitFor(() => expect(librosService.todos).toHaveBeenCalled())
    expect(r.queryByTestId('cita-del-dia')).toBeNull()
  })

  it('tocarla lleva al lugar de la cita', async () => {
    const onIr = jest.fn()
    const r = render(<CitaDelDia onIr={onIr} />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByTestId('cita-del-dia')).toBeTruthy())
    expect(r.getByText(`— ${LIBRO.titulo}`)).toBeTruthy()
    expect(r.getByTestId('cita-del-dia').props.accessibilityLabel).toContain('Ir al lugar')
    fireEvent.press(r.getByTestId('cita-del-dia'))
    expect(onIr).toHaveBeenCalledWith(
      expect.objectContaining({ ejemplarId: 'ej-guardian', fraseInicio: 'c001-s00001' }),
    )
  })

  it('oculta en Ajustes: ni se pide ni se pinta', async () => {
    ;(AsyncStorage.getItem as jest.Mock).mockImplementation(async (k: string) =>
      k === '@biblioteca_ah_preferencias' ? JSON.stringify({ citaDelDia: false }) : null,
    )
    const r = render(<CitaDelDia onIr={jest.fn()} />, { wrapper: Envoltura })
    await new Promise((res) => setTimeout(res, 20))
    expect(r.queryByTestId('cita-del-dia')).toBeNull()
    expect(librosService.todos).not.toHaveBeenCalled()
  })
})

describe('Ajustes → Tus citas', () => {
  it('se oculta la cita del día y «siguiente» pasa a guardar la frase (apagado de fábrica)', async () => {
    const r = render(<AjustesScreen navigation={navDePrueba()} route={{ key: 'a', name: 'Ajustes' }} />, {
      wrapper: Envoltura,
    })
    await waitFor(() => expect(r.getByTestId('siguiente-capitulo')).toBeTruthy())
    expect(r.getByTestId('siguiente-capitulo').props.accessibilityState).toMatchObject({ checked: true })
    fireEvent.press(r.getByTestId('siguiente-frase'))
    await waitFor(() =>
      expect(r.getByTestId('siguiente-frase').props.accessibilityState).toMatchObject({ checked: true }),
    )
    expect(r.getByText(/guarda la frase que acabas de oír/)).toBeTruthy()
    fireEvent.press(r.getByTestId('ajuste-cita-del-dia'))
    await waitFor(() => expect(r.getByText('Cita del día: no')).toBeTruthy())
    expect(AsyncStorage.setItem).toHaveBeenCalledWith(
      '@biblioteca_ah_preferencias',
      expect.stringContaining('"botonSiguiente":"frase"'),
    )
  })
})
