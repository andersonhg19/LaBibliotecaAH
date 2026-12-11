import React from 'react'

import AsyncStorage from '@react-native-async-storage/async-storage'
import { fireEvent, render, waitFor } from '@testing-library/react-native'

import { PreferenciasProvider } from '@contextos/PreferenciasContext'
import { ThemeProvider } from '@contextos/ThemeContext'
import { diaLegible, fechaCasa, periodo, rellenarDias, textoRacha } from '@logica/estadisticas'
import { anioCasa } from '@logica/metaAnual'
import EstadisticasScreen, { DIAS_PERIODO, pedirLeidos } from '@pantallas/estadisticas/EstadisticasScreen'
import { librosService } from '@servicios/bibliotecaService'
import { obtenerResumen } from '@servicios/sesionesService'

/* F12 · estadísticas: minutos por día y racha (contrato C4, GET /sesiones/resumen). */

jest.mock('@servicios/bibliotecaService')
jest.mock('@servicios/sesionesService', () => ({ obtenerResumen: jest.fn() }))
const mockNavigate = jest.fn()
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn(), canGoBack: () => true }),
}))
const mResumen = obtenerResumen as jest.Mock
const ok = <T,>(object: T) => ({ correct: true, message: 'OK', errorCode: 0, object })

const Envoltura: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <ThemeProvider>
    <PreferenciasProvider>{children}</PreferenciasProvider>
  </ThemeProvider>
)

describe('lógica', () => {
  it('el periodo va en la hora de la casa (Bogotá, UTC−5)', () => {
    // 14 nov 02:00 UTC = 13 nov 21:00 en Bogotá
    const ahora = new Date('2026-11-14T02:00:00Z')
    expect(fechaCasa(ahora)).toBe('2026-11-13')
    expect(periodo(30, ahora)).toEqual({ desde: '2026-10-15', hasta: '2026-11-13' })
  })
  it('rellena los días sin lectura con 0 y en orden', () => {
    const d = rellenarDias([{ fecha: '2026-11-03', minutos: 12.4 }], '2026-11-01', '2026-11-04')
    expect(d).toEqual([
      { fecha: '2026-11-01', minutos: 0 },
      { fecha: '2026-11-02', minutos: 0 },
      { fecha: '2026-11-03', minutos: 12 },
      { fecha: '2026-11-04', minutos: 0 },
    ])
  })
  it('textos', () => {
    expect(diaLegible('2026-11-03')).toBe('mar 3 nov')
    expect(textoRacha(0)).toBe('Sin racha todavía')
    expect(textoRacha(1)).toBe('1 día')
    expect(textoRacha(7)).toBe('7 días seguidos')
  })
})

const ANUAL_VACIO = { minutosLectura: 0, minutosVoz: 0, dias: [], rachaActual: 0, rachaMaxima: 0, libros: [] }

describe('pantalla', () => {
  beforeEach(() => jest.clearAllMocks())
  it('racha, minutos, una barra por día y los libros con más tiempo', async () => {
    const { desde, hasta } = periodo(DIAS_PERIODO)
    mResumen.mockResolvedValueOnce(
      ok({
        minutosLectura: 90,
        minutosVoz: 30,
        dias: [{ fecha: hasta, minutos: 45 }],
        rachaActual: 4,
        rachaMaxima: 9,
        libros: [{ ejemplarId: 'e1', minutos: 70 }],
      }),
    )
    mResumen.mockResolvedValueOnce(ok(ANUAL_VACIO))
    ;(librosService.detalle as jest.Mock).mockResolvedValue(ok({ titulo: 'El faro' }))
    const r = render(<EstadisticasScreen />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByText('4')).toBeTruthy())
    expect(mResumen).toHaveBeenCalledWith(desde, hasta)
    expect(r.getByText('Tu mejor racha: 9 días seguidos')).toBeTruthy()
    expect(r.getByText('2 h')).toBeTruthy()
    expect(r.getByText('1 h 30 min leyendo · 30 min escuchando')).toBeTruthy()
    expect(r.getByTestId('grafico-dias').props.children).toHaveLength(DIAS_PERIODO)
    expect(r.getByText('El faro')).toBeTruthy()
    expect(r.getByText(new RegExp(`Tu mejor día: ${diaLegible(hasta)}, 45 min`))).toBeTruthy()
  })
  it('con un servidor sin la ruta (404) dice que llegará pronto', async () => {
    mResumen.mockRejectedValue({ response: { status: 404 } })
    const r = render(<EstadisticasScreen />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByText('Pronto')).toBeTruthy())
  })
  it('sin lecturas: lo explica', async () => {
    mResumen.mockResolvedValue(
      ok({ minutosLectura: 0, minutosVoz: 0, dias: [], rachaActual: 0, rachaMaxima: 0, libros: [] }),
    )
    const r = render(<EstadisticasScreen />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByText('Aún no hay lecturas')).toBeTruthy())
  })
})

/* Magia de la UI: la meta del año, «Tu año hasta hoy» y el sello de la mejor racha. */
describe('la meta del año y tu año en libros', () => {
  const anio = anioCasa()
  const getItem = AsyncStorage.getItem as jest.Mock
  const setItem = AsyncStorage.setItem as jest.Mock
  const leidos = (...fechas: string[]) =>
    ok({ page: 0, size: 200, totalPage: 1, list: fechas.map((f, i) => ({ id: `l${i}`, fechaFin: f })) })
  const resumen = (o: Record<string, unknown> = {}) =>
    ok({ minutosLectura: 20, minutosVoz: 10, dias: [], rachaActual: 2, rachaMaxima: 5, libros: [], ...o })

  beforeEach(() => {
    jest.clearAllMocks()
    mResumen.mockReset()
    ;(librosService.todos as jest.Mock).mockReset()
    getItem.mockReset()
    getItem.mockResolvedValue(null)
    ;(librosService.detalle as jest.Mock).mockImplementation(async (id: string) =>
      ok({ titulo: id === 'e9' ? 'La isla' : 'El faro' }),
    )
  })

  it('cuenta los libros terminados este año, pide el año entero y la meta se sube con +', async () => {
    mResumen.mockResolvedValueOnce(resumen()).mockResolvedValueOnce(resumen())
    ;(librosService.todos as jest.Mock).mockResolvedValue(
      leidos(`${anio}-02-01T15:00:00Z`, `${anio}-03-01T00:00:00Z`, `${anio - 1}-06-01T15:00:00Z`),
    )
    const r = render(<EstadisticasScreen />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByTestId('meta-anual')).toBeTruthy())
    expect(mResumen).toHaveBeenNthCalledWith(2, `${anio}-01-01`, periodo(DIAS_PERIODO).hasta)
    expect(librosService.todos).toHaveBeenCalledWith({ pestana: 'LEIDOS', orden: 'TERMINADO', page: 0, size: 200 })
    expect(r.getByTestId('meta-hechos').props.children).toBe('2')
    expect(r.getByText('de 12')).toBeTruthy()
    expect(r.getByText(`Tu meta de ${anio}`)).toBeTruthy()
    fireEvent.press(r.getByTestId('meta-mas'))
    expect(r.getByText('de 13')).toBeTruthy()
    expect(setItem).toHaveBeenCalledWith('@biblioteca_ah_meta_anual', '13')
    fireEvent.press(r.getByTestId('meta-menos'))
    fireEvent.press(r.getByTestId('meta-menos'))
    expect(r.getByText('de 11')).toBeTruthy()
  })

  it('con la meta cumplida lo dice y la celebra una vez por año', async () => {
    getItem.mockImplementation(async (k: string) => (k === '@biblioteca_ah_meta_anual' ? '2' : null))
    mResumen.mockResolvedValueOnce(resumen()).mockResolvedValueOnce(resumen())
    ;(librosService.todos as jest.Mock).mockResolvedValue(leidos(`${anio}-02-01T15:00:00Z`, `${anio}-02-09T15:00:00Z`))
    const r = render(<EstadisticasScreen />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByText('¡Meta cumplida! Lo que venga es de regalo.')).toBeTruthy())
    await waitFor(() => expect(setItem).toHaveBeenCalledWith(`@biblioteca_ah_meta_celebrada_${anio}`, '1'))
    expect(r.getByTestId('meta-mas')).toBeTruthy()
  })

  it('sin «Leídos» (servidor que falla) no enseña la meta, pero sí lo demás', async () => {
    mResumen.mockResolvedValueOnce(resumen()).mockResolvedValueOnce(resumen())
    ;(librosService.todos as jest.Mock).mockRejectedValue(new Error('sin red'))
    const r = render(<EstadisticasScreen />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByText('días de racha')).toBeTruthy())
    expect(r.queryByTestId('meta-anual')).toBeNull()
  })

  it('tu año hasta hoy: libros, tiempo, días, mejor racha, mes y el libro que más te acompañó', async () => {
    mResumen.mockResolvedValueOnce(resumen()).mockResolvedValueOnce(
      resumen({
        minutosLectura: 400,
        minutosVoz: 200,
        dias: [
          { fecha: `${anio}-01-10`, minutos: 100 },
          { fecha: `${anio}-01-11`, minutos: 0 },
          { fecha: `${anio}-01-12`, minutos: 300 },
          { fecha: `${anio}-02-02`, minutos: 200 },
        ],
        rachaMaxima: 21,
        libros: [
          { ejemplarId: 'e1', minutos: 100 },
          { ejemplarId: 'e9', minutos: 480 },
        ],
      }),
    )
    ;(librosService.todos as jest.Mock).mockResolvedValue(leidos(`${anio}-02-01T15:00:00Z`))
    const r = render(<EstadisticasScreen />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByTestId('tu-anio')).toBeTruthy())
    expect(r.getByText(`Tu ${anio} hasta hoy`)).toBeTruthy()
    expect(r.getByTestId('anio-libros').props.accessibilityLabel).toBe('1 libro terminado')
    expect(r.getByTestId('anio-tiempo').props.accessibilityLabel).toBe('10 h leyendo y escuchando')
    expect(r.getByTestId('anio-dias').props.accessibilityLabel).toBe('3 días con lectura')
    expect(r.getByTestId('anio-racha').props.accessibilityLabel).toBe('21 días, tu mejor racha')
    expect(r.getByTestId('anio-mes').props.accessibilityLabel).toBe('enero tu mes más lector (6 h 40 min)')
    expect(r.getByTestId('anio-libro').props.accessibilityLabel).toBe('La isla el que más te acompañó (8 h)')
  })

  it('la racha de hoy es la mejor de siempre: sello', async () => {
    mResumen.mockResolvedValueOnce(resumen({ rachaActual: 4, rachaMaxima: 4 })).mockResolvedValueOnce(ok(ANUAL_VACIO))
    const r = render(<EstadisticasScreen />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByTestId('racha-record')).toBeTruthy())
    expect(r.queryByTestId('tu-anio')).toBeNull()
  })

  it('una racha corta o por debajo de la mejor no lleva sello', async () => {
    mResumen.mockResolvedValueOnce(resumen({ rachaActual: 2, rachaMaxima: 2 })).mockResolvedValueOnce(ok(ANUAL_VACIO))
    const r = render(<EstadisticasScreen />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByText('días de racha')).toBeTruthy())
    expect(r.queryByTestId('racha-record')).toBeNull()
  })
})

describe('los leídos, página a página (la misma consulta que la pestaña «Leídos»)', () => {
  const pagina = (fechas: (string | null)[], totalPage: number) =>
    ok({ page: 0, size: 200, totalPage, list: fechas.map((f, i) => ({ id: `l${i}`, fechaFin: f })) })
  beforeEach(() => (librosService.todos as jest.Mock).mockReset())

  it('pide todas las páginas que haya, en el orden de «Leídos»', async () => {
    ;(librosService.todos as jest.Mock)
      .mockResolvedValueOnce(pagina(['2026-05-01T15:00:00Z', '2026-02-01T15:00:00Z'], 2))
      .mockResolvedValueOnce(pagina(['2025-11-01T15:00:00Z', null], 2))
    expect(await pedirLeidos()).toHaveLength(4)
    expect(librosService.todos).toHaveBeenCalledTimes(2)
    expect(librosService.todos).toHaveBeenLastCalledWith({ pestana: 'LEIDOS', orden: 'TERMINADO', page: 1, size: 200 })
  })
  it('si falla la primera, null; si falla después, lo que ya tenía', async () => {
    ;(librosService.todos as jest.Mock).mockResolvedValueOnce({ correct: false, message: 'no', errorCode: 103 })
    expect(await pedirLeidos()).toBeNull()
    ;(librosService.todos as jest.Mock)
      .mockResolvedValueOnce(pagina(['2026-05-01T15:00:00Z'], 2))
      .mockResolvedValueOnce({ correct: false, message: 'no', errorCode: 103 })
    expect(await pedirLeidos()).toHaveLength(1)
  })
})

describe('lo que has leído, y cuándo', () => {
  const anio = anioCasa()
  const libro = (id: string, titulo: string, fechaFin: string | null, autores: string[] = []) => ({
    id,
    titulo,
    autores,
    fechaFin,
  })
  beforeEach(() => {
    jest.clearAllMocks()
    mResumen.mockReset()
    ;(librosService.todos as jest.Mock).mockReset()
    mResumen.mockResolvedValue(
      ok({ minutosLectura: 20, minutosVoz: 0, dias: [], rachaActual: 2, rachaMaxima: 5, libros: [] }),
    )
  })

  it('por meses, con su fecha; los años anteriores al pedirlo; cada libro abre su ficha', async () => {
    ;(librosService.todos as jest.Mock).mockResolvedValue(
      ok({
        page: 0,
        size: 200,
        totalPage: 1,
        list: [
          libro('a', 'El faro', `${anio}-03-20T15:00:00Z`, ['Ana Ruiz']),
          libro('b', 'La isla', `${anio}-03-02T00:00:00Z`),
          libro('c', 'El río', `${anio - 1}-11-01T15:00:00Z`),
          libro('d', 'Sin día', null),
        ],
      }),
    )
    const r = render(<EstadisticasScreen />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByTestId('lo-leido')).toBeTruthy())
    expect(r.getByText('4 libros terminados, del último al primero.')).toBeTruthy()
    expect(r.getByText(`marzo de ${anio} · 2`)).toBeTruthy()
    expect(
      r.getByLabelText(`El faro, de Ana Ruiz. Terminado el ${diaLegible(`${anio}-03-20`)}. Abrir la ficha`),
    ).toBeTruthy()
    expect(r.queryByText(`noviembre de ${anio - 1} · 1`)).toBeNull()
    fireEvent.press(r.getByTestId('leido-ver-todo'))
    expect(r.getByText(`noviembre de ${anio - 1} · 1`)).toBeTruthy()
    expect(r.getByText('Sin fecha · 1')).toBeTruthy()
    expect(r.queryByTestId('leido-ver-todo')).toBeNull()
    fireEvent.press(r.getByLabelText(/^La isla\./))
    expect(mockNavigate).toHaveBeenCalledWith('Libro', { id: 'b' })
  })

  it('si este año aún no hay nada, enseña todo sin botón', async () => {
    ;(librosService.todos as jest.Mock).mockResolvedValue(
      ok({ page: 0, size: 200, totalPage: 1, list: [libro('c', 'El río', `${anio - 1}-11-01T15:00:00Z`)] }),
    )
    const r = render(<EstadisticasScreen />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByText(`noviembre de ${anio - 1} · 1`)).toBeTruthy())
    expect(r.getByText('1 libro terminado, del último al primero.')).toBeTruthy()
    expect(r.queryByTestId('leido-ver-todo')).toBeNull()
  })

  it('sin leídos, no hay lista', async () => {
    ;(librosService.todos as jest.Mock).mockResolvedValue(ok({ page: 0, size: 200, totalPage: 1, list: [] }))
    const r = render(<EstadisticasScreen />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByText('días de racha')).toBeTruthy())
    expect(r.queryByTestId('lo-leido')).toBeNull()
  })
})
