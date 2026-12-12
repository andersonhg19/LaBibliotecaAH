import React from 'react'

import { fireEvent, render, waitFor } from '@testing-library/react-native'

import PanelTexto from '@componentes/reproductor/PanelTexto'
import { olvidarFrasesEnCache } from '@componentes/reproductor/useFrasesCapitulo'
import FichaLibro from '@pantallas/libro/FichaLibro'
import ReproductorScreen from '@pantallas/reproductor/ReproductorScreen'
import { anotacionesService, librosService, vocesService } from '@servicios/bibliotecaService'
import { CAPITULOS_DEMO, VOCES_DEMO, librosIniciales } from '@servicios/mock/datos'
import type { AnotacionDTO, EjemplarDTO } from '@tipos'
import { escucharLibro } from '@utils/escuchar'

import { Envoltura, conSesionAbierta, navDePrueba, ok } from '../../pruebas/entornoDePantallas'

/*
 * 0.6.2 · «Guardar frase» en el reproductor: un toque guarda lo que se acaba de oír (sin pausar), la tira ofrece
 * «Nota» y «Deshacer»; sin texto alineado en el capítulo el botón no aparece.
 */

jest.mock('@servicios/bibliotecaService')
jest.mock('@utils/escuchar', () => ({ ...jest.requireActual('@utils/escuchar'), escucharLibro: jest.fn() }))
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true, replace: jest.fn() }),
}))
jest.mock('@utils/progresoLocal', () => ({
  leerProgresoLocal: jest.fn(async () => null),
  guardarProgresoLocal: jest.fn(async () => undefined),
  esteDispositivo: () => 'PC',
}))

const mockMotor = {
  fraseOida: jest.fn((): unknown => ({ fraseId: 'c001-s00001', actualId: 'c001-s00002', capitulo: 1 })),
  pausar: jest.fn(),
  alternar: jest.fn(),
}
let mockEstadoVoz: Record<string, unknown> = {}
jest.mock('@contextos/VozContext', () => ({
  motor: new Proxy({}, { get: (_t, k: string) => (mockMotor as Record<string, unknown>)[k] ?? (() => undefined) }),
  useVoz: () => mockEstadoVoz,
  useVozSel: (elegir: (e: unknown) => unknown) => elegir(mockEstadoVoz),
}))

const LIBRO = librosIniciales().find((l) => l.id === 'ej-guardian') as EjemplarDTO
const FRASES = {
  frases: [
    { id: 'c001-s00000', texto: 'El faro.', esTitulo: true },
    { id: 'c001-s00001', texto: 'Era de noche.' },
    { id: 'c001-s00002', texto: 'Llovía sobre el muelle.', finParrafo: true },
  ],
}

const sonando = (fraseId: string | null) => ({
  libro: { ejemplarId: 'ej-guardian', titulo: LIBRO.titulo, autores: [], portadaUrl: null, capitulos: CAPITULOS_DEMO },
  capitulo: 1,
  vozId: 'edge.es-ES-AlvaroNeural',
  nombreVoz: 'Álvaro',
  velocidad: 1,
  fase: 'reproduciendo',
  posicion: 12,
  duracion: 600,
  fraseId,
  temporizador: null,
  guardado: { estado: 'nada' },
})

const abrir = () =>
  render(
    <ReproductorScreen
      navigation={navDePrueba()}
      route={{ key: 'r', name: 'Escuchar', params: { id: 'ej-guardian' } }}
    />,
    { wrapper: Envoltura },
  )

beforeEach(() => {
  jest.clearAllMocks()
  mockMotor.fraseOida.mockReturnValue({ fraseId: 'c001-s00001', actualId: 'c001-s00002', capitulo: 1 })
  olvidarFrasesEnCache()
  mockEstadoVoz = sonando('c001-s00002')
  globalThis.fetch = jest.fn(async () => ({ ok: true, status: 200, json: async () => FRASES })) as never
  conSesionAbierta()
  ;(librosService.detalle as jest.Mock).mockResolvedValue(ok({ ...LIBRO, capitulos: CAPITULOS_DEMO, progreso: null }))
  ;(vocesService.todas as jest.Mock).mockResolvedValue(ok(VOCES_DEMO))
  ;(anotacionesService.guardar as jest.Mock).mockImplementation(async (a) => ok({ ...a, id: 'an-1' }))
  ;(anotacionesService.borrar as jest.Mock).mockResolvedValue(ok(true))
})

describe('Guardar la frase que se acaba de oír', () => {
  it('un toque guarda la frase oída como resaltado, con su texto, sin pausar la voz', async () => {
    const r = abrir()
    await waitFor(() => expect(r.getByTestId('boton-guardar-frase')).toBeTruthy())
    fireEvent.press(r.getByTestId('boton-guardar-frase'))
    await waitFor(() => expect(r.getByTestId('aviso-frase-guardada')).toBeTruthy())
    expect(anotacionesService.guardar).toHaveBeenCalledWith(
      expect.objectContaining({
        ejemplarId: 'ej-guardian',
        tipo: 'RESALTADO',
        fraseInicio: 'c001-s00001',
        textoCitado: 'Era de noche.',
        capitulo: 1,
      }),
    )
    expect(mockMotor.pausar).not.toHaveBeenCalled()
    expect(mockMotor.alternar).not.toHaveBeenCalled()
  })

  it('«Deshacer» borra lo que se acaba de guardar', async () => {
    const r = abrir()
    await waitFor(() => expect(r.getByTestId('boton-guardar-frase')).toBeTruthy())
    fireEvent.press(r.getByTestId('boton-guardar-frase'))
    await waitFor(() => expect(r.getByTestId('frase-deshacer')).toBeTruthy())
    fireEvent.press(r.getByTestId('frase-deshacer'))
    await waitFor(() => expect(anotacionesService.borrar).toHaveBeenCalledWith('an-1'))
    expect(r.queryByTestId('aviso-frase-guardada')).toBeNull()
  })

  it('«Nota» la añade sin salir del reproductor', async () => {
    const r = abrir()
    await waitFor(() => expect(r.getByTestId('boton-guardar-frase')).toBeTruthy())
    fireEvent.press(r.getByTestId('boton-guardar-frase'))
    await waitFor(() => expect(r.getByTestId('frase-nota')).toBeTruthy())
    fireEvent.press(r.getByTestId('frase-nota'))
    fireEvent.changeText(r.getByTestId('frase-nota-texto'), 'La noche del faro')
    fireEvent.press(r.getByTestId('frase-nota-guardar'))
    await waitFor(() =>
      expect(anotacionesService.guardar).toHaveBeenLastCalledWith(
        expect.objectContaining({ id: 'an-1', tipo: 'NOTA', nota: 'La noche del faro' }),
      ),
    )
  })

  it('sin el texto del capítulo guarda un marcador en esa frase', async () => {
    globalThis.fetch = jest.fn(async () => ({ ok: false, status: 404, json: async () => ({}) })) as never
    const r = abrir()
    await waitFor(() => expect(r.getByTestId('boton-guardar-frase')).toBeTruthy())
    fireEvent.press(r.getByTestId('boton-guardar-frase'))
    await waitFor(() =>
      expect(anotacionesService.guardar).toHaveBeenCalledWith(
        expect.objectContaining({ tipo: 'MARCADOR', fraseInicio: 'c001-s00001', textoCitado: null }),
      ),
    )
  })

  const pulsar = async () => {
    const r = abrir()
    await waitFor(() => expect(r.getByTestId('boton-guardar-frase')).toBeTruthy())
    fireEvent.press(r.getByTestId('boton-guardar-frase'))
    return r
  }

  it('si lo «oído» es el título del capítulo, guarda la frase que ya suena', async () => {
    mockMotor.fraseOida.mockReturnValue({ fraseId: 'c001-s00000', actualId: 'c001-s00001', capitulo: 1 })
    await pulsar()
    await waitFor(() =>
      expect(anotacionesService.guardar).toHaveBeenCalledWith(expect.objectContaining({ fraseInicio: 'c001-s00001' })),
    )
  })

  it('si solo ha sonado el título, no guarda nada (no hay cita todavía)', async () => {
    mockMotor.fraseOida.mockReturnValue({ fraseId: 'c001-s00000', actualId: 'c001-s00000', capitulo: 1 })
    const r = await pulsar()
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalled())
    expect(anotacionesService.guardar).not.toHaveBeenCalled()
    expect(r.queryByTestId('aviso-frase-guardada')).toBeNull()
  })

  it('mientras el capítulo carga (aún no hay frase oída), no guarda y no rompe', async () => {
    mockMotor.fraseOida.mockReturnValue(null)
    await pulsar()
    expect(anotacionesService.guardar).not.toHaveBeenCalled()
  })

  it('dos toques seguidos sobre la misma frase la guardan una sola vez', async () => {
    const r = await pulsar()
    await waitFor(() => expect(r.getByTestId('aviso-frase-guardada')).toBeTruthy())
    fireEvent.press(r.getByTestId('boton-guardar-frase'))
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalled())
    expect(anotacionesService.guardar).toHaveBeenCalledTimes(1)
  })

  it('si el capítulo no tiene frases alineadas (no hay frase sonando), el botón no aparece', async () => {
    mockEstadoVoz = sonando(null)
    const r = abrir()
    await waitFor(() => expect(r.getByTestId('boton-ver-texto')).toBeTruthy())
    expect(r.queryByTestId('boton-guardar-frase')).toBeNull()
  })
})

describe('Mantener pulsada una frase en «Ver texto»', () => {
  const panel = (visible: boolean) => (
    <PanelTexto
      visible={visible}
      onCerrar={jest.fn()}
      archivoId="arch-1"
      capitulo={1}
      titulo="Uno"
      fraseId={null}
      onTocarFrase={jest.fn()}
      ejemplarId="ej-guardian"
    />
  )

  afterEach(() => jest.useRealTimers())

  it('si el panel se cierra con el dedo apoyado, la frase no se guarda', async () => {
    const r = render(panel(true), { wrapper: Envoltura })
    await waitFor(() => expect(r.getByTestId('panel-frase-c001-s00001')).toBeTruthy())
    jest.useFakeTimers()
    fireEvent(r.getByTestId('panel-frase-c001-s00001'), 'pointerDown', { clientX: 5, clientY: 5 })
    r.rerender(panel(false))
    jest.advanceTimersByTime(2000)
    jest.useRealTimers()
    await new Promise((fin) => setTimeout(fin, 50))
    expect(anotacionesService.guardar).not.toHaveBeenCalled()
  })

  it('con el panel abierto, mantenerla pulsada sí la guarda', async () => {
    const r = render(panel(true), { wrapper: Envoltura })
    await waitFor(() => expect(r.getByTestId('panel-frase-c001-s00001')).toBeTruthy())
    jest.useFakeTimers()
    fireEvent(r.getByTestId('panel-frase-c001-s00001'), 'pointerDown', { clientX: 5, clientY: 5 })
    jest.advanceTimersByTime(2000)
    jest.useRealTimers()
    await waitFor(() =>
      expect(anotacionesService.guardar).toHaveBeenCalledWith(expect.objectContaining({ fraseInicio: 'c001-s00001' })),
    )
  })
})

describe('La pestaña Notas de la ficha', () => {
  const NOTAS = [
    {
      id: 'n1',
      ejemplarId: 'ej-guardian',
      tipo: 'RESALTADO',
      textoCitado: 'Era de noche.',
      fraseInicio: 'c001-s00001',
      capitulo: 1,
    },
    {
      id: 'n2',
      ejemplarId: 'ej-guardian',
      tipo: 'NOTA',
      textoCitado: 'Llovía.',
      nota: 'Qué frío',
      fraseInicio: null,
      cfi: 'epubcfi(/6/4)',
      capitulo: 1,
    },
  ] as AnotacionDTO[]

  const abrirNotas = async () => {
    ;(anotacionesService.todas as jest.Mock).mockResolvedValue(ok(NOTAS))
    const r = render(<FichaLibro ejemplarId="ej-guardian" />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByTestId('ficha-pestana-notas')).toBeTruthy())
    fireEvent.press(r.getByTestId('ficha-pestana-notas'))
    await waitFor(() => expect(r.getByTestId('copiar-todas-notas')).toBeTruthy())
    return r
  }

  it('«Escuchar desde aquí» solo en las citas con su frase, y empieza la voz en ella', async () => {
    const r = await abrirNotas()
    expect(r.queryByTestId('escuchar-nota-n2')).toBeNull()
    fireEvent.press(r.getByTestId('escuchar-nota-n1'))
    expect(escucharLibro).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'ej-guardian' }),
      expect.objectContaining({ desdeFrase: 'c001-s00001' }),
    )
  })

  it('«Copiar todas» copia el cuaderno del libro', async () => {
    const escribir = jest.fn(async () => undefined)
    Object.defineProperty(globalThis, 'navigator', {
      value: { clipboard: { writeText: escribir } },
      configurable: true,
    })
    const r = await abrirNotas()
    fireEvent.press(r.getByTestId('copiar-todas-notas'))
    await waitFor(() => expect(escribir).toHaveBeenCalled())
    const texto = (escribir.mock.calls[0] as unknown as [string])[0]
    expect(texto).toContain('«Era de noche.»')
    expect(texto).toContain('«Llovía.»\nMi nota: Qué frío')
  })
})
