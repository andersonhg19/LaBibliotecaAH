import React from 'react'

import { fireEvent, render, waitFor } from '@testing-library/react-native'

import { PreferenciasProvider } from '@contextos/PreferenciasContext'
import { ThemeProvider } from '@contextos/ThemeContext'
import ReproductorScreen, { EXTENSION_MIN } from '@pantallas/reproductor/ReproductorScreen'
import { librosService, vocesService } from '@servicios/bibliotecaService'
import { CAPITULOS_DEMO, VOCES_DEMO, librosIniciales } from '@servicios/mock/datos'
import type { EjemplarDTO } from '@tipos'
import { celebrarFin } from '@utils/confeti'

/*
 * MAGIA DE LA UI EN EL REPRODUCTOR (documentación/magia-ui.md): la silueta
 * mientras carga (no una rueda), «+5 min» en el temporizador y la celebración
 * al terminar el libro escuchándolo.
 */

jest.mock('@servicios/bibliotecaService')
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true, replace: jest.fn() }),
}))
jest.mock('@utils/confeti', () => ({
  celebrarFin: jest.fn(async () => ({ primera: true, confeti: false })),
  cuandoSeVea: (fn: () => void) => {
    fn()
    return () => {}
  },
}))

const mockMotor = { extenderTemporizador: jest.fn(), setTemporizador: jest.fn(), alternar: jest.fn() }
let mockEstadoVoz: Record<string, unknown> = { libro: null, fase: 'inactivo' }
jest.mock('@contextos/VozContext', () => ({
  motor: new Proxy({}, { get: (_t, k: string) => (mockMotor as Record<string, unknown>)[k] ?? (() => undefined) }),
  useVoz: () => mockEstadoVoz,
  useVozSel: (elegir: (e: unknown) => unknown) => elegir(mockEstadoVoz),
}))

const ok = <T,>(object: T) => ({ correct: true, message: 'OK', errorCode: 0, object })
const LIBRO = librosIniciales().find((l) => l.id === 'ej-guardian') as EjemplarDTO
const nav = { navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true, replace: jest.fn() }

const Envoltura: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <ThemeProvider>
    <PreferenciasProvider>{children}</PreferenciasProvider>
  </ThemeProvider>
)

const pantalla = () => (
  <ReproductorScreen navigation={nav as never} route={{ key: 'r', name: 'Escuchar', params: { id: 'ej-guardian' } }} />
)

const voz = (o: Record<string, unknown> = {}) => ({
  libro: { ejemplarId: 'ej-guardian', titulo: LIBRO.titulo, autores: [], portadaUrl: null, capitulos: CAPITULOS_DEMO },
  capitulo: 1,
  vozId: 'edge.es-ES-AlvaroNeural',
  nombreVoz: 'Álvaro',
  velocidad: 1,
  fase: 'reproduciendo',
  mensaje: null,
  posicion: 10,
  duracion: 600,
  fraseId: 'c001-s00001',
  temporizador: null,
  tipoError: null,
  preparacion: null,
  vozPendiente: null,
  finDelLibro: false,
  ...o,
})

beforeEach(() => {
  jest.clearAllMocks()
  mockEstadoVoz = voz()
  ;(librosService.detalle as jest.Mock).mockResolvedValue(ok({ ...LIBRO, capitulos: CAPITULOS_DEMO, progreso: null }))
  ;(vocesService.todas as jest.Mock).mockResolvedValue(ok(VOCES_DEMO))
})

describe('mientras carga', () => {
  it('enseña la silueta del reproductor, no una rueda', async () => {
    let soltar: (v: unknown) => void = () => {}
    ;(librosService.detalle as jest.Mock).mockReturnValue(new Promise((res) => (soltar = res)))
    const r = render(pantalla(), { wrapper: Envoltura })
    expect(r.getByTestId('esqueleto-reproductor')).toBeTruthy()
    expect(r.getByLabelText('Cargando…')).toBeTruthy()
    soltar(ok({ ...LIBRO, capitulos: CAPITULOS_DEMO, progreso: null }))
    await waitFor(() => expect(r.queryByTestId('esqueleto-reproductor')).toBeNull())
  })
})

describe('«+5 min» en el temporizador', () => {
  it('solo con un temporizador por minutos, y alarga sin empezar de nuevo', async () => {
    mockEstadoVoz = voz({ temporizador: { tipo: 'minutos', minutos: 15, finEn: Date.now() + 60_000 } })
    const r = render(pantalla(), { wrapper: Envoltura })
    await waitFor(() => expect(r.getByTestId('extender-temporizador')).toBeTruthy())
    expect(r.getByLabelText(`Alargar el temporizador ${EXTENSION_MIN} minutos`)).toBeTruthy()
    fireEvent.press(r.getByTestId('extender-temporizador'))
    expect(mockMotor.extenderTemporizador).toHaveBeenCalledWith(5)
    // En las pruebas no hay <audio>: como en el iPhone, no se promete fundido.
    expect(r.getByText(/^Se apaga en \d+:\d\d\.$/)).toBeTruthy()
  })
  it('al final del capítulo o sin temporizador, no aparece', async () => {
    mockEstadoVoz = voz({ temporizador: { tipo: 'capitulo' } })
    const r = render(pantalla(), { wrapper: Envoltura })
    await waitFor(() => expect(r.getByTestId('barra-controles')).toBeTruthy())
    expect(r.queryByTestId('extender-temporizador')).toBeNull()
  })
})

describe('terminar el libro escuchándolo', () => {
  it('se celebra (una vez por libro: lo decide celebrarFin)', async () => {
    mockEstadoVoz = voz({ fase: 'pausado', finDelLibro: true })
    const r = render(pantalla(), { wrapper: Envoltura })
    await waitFor(() => expect(r.getByTestId('barra-controles')).toBeTruthy())
    expect(celebrarFin).toHaveBeenCalledWith('ej-guardian', expect.anything())
  })
  it('si suena OTRO libro que termina, este no se celebra', async () => {
    mockEstadoVoz = voz({
      fase: 'pausado',
      finDelLibro: true,
      libro: { ejemplarId: 'otro', titulo: 'Otro', autores: [], portadaUrl: null, capitulos: CAPITULOS_DEMO },
    })
    const r = render(pantalla(), { wrapper: Envoltura })
    await waitFor(() => expect(r.getByTestId('barra-controles')).toBeTruthy())
    expect(celebrarFin).not.toHaveBeenCalled()
  })
})
