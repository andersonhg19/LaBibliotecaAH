import React from 'react'

import AsyncStorage from '@react-native-async-storage/async-storage'
import { fireEvent, render, waitFor } from '@testing-library/react-native'

import { PreferenciasProvider } from '@contextos/PreferenciasContext'
import { ThemeProvider } from '@contextos/ThemeContext'
import { diaLegible, fechaCasa, rellenarDias, textoRacha } from '@logica/estadisticas'
import { anioCasa } from '@logica/metaAnual'
import { PRIMER_ANIO_CON_SESIONES } from '@logica/rangoLecturas'
import EstadisticasScreen, { pedirLeidos } from '@pantallas/estadisticas/EstadisticasScreen'
import { librosService } from '@servicios/bibliotecaService'
import { obtenerResumen } from '@servicios/sesionesService'

/*
 * F12 · «Tus lecturas» (contrato C4, GET /sesiones/resumen; 0.6.0 por rangos): la meta del año y la racha arriba;
 * debajo, un rango (este mes, este año, años anteriores, todo) con sus libros terminados, su tiempo y lo leído de su
 * inicio a su fin.
 */

jest.mock('@servicios/bibliotecaService')
jest.mock('@servicios/sesionesService', () => ({ obtenerResumen: jest.fn() }))
const mockNavigate = jest.fn()
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn(), canGoBack: () => true }),
}))
const mResumen = obtenerResumen as jest.Mock
const mTodos = librosService.todos as jest.Mock
const ok = <T,>(object: T) => ({ correct: true, message: 'OK', errorCode: 0, object })

const Envoltura: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <ThemeProvider>
    <PreferenciasProvider>{children}</PreferenciasProvider>
  </ThemeProvider>
)

const anio = anioCasa()
const hoy = fechaCasa(new Date())
const resumen = (o: Record<string, unknown> = {}) =>
  ok({ minutosLectura: 20, minutosVoz: 10, dias: [], rachaActual: 2, rachaMaxima: 5, libros: [], ...o })
const leidos = (...libros: Record<string, unknown>[]) =>
  ok({
    page: 0,
    size: 200,
    totalPage: 1,
    list: libros.map((l, i) => ({ id: `l${i}`, titulo: `Libro ${i}`, autores: [], ...l })),
  })

describe('lógica', () => {
  it('rellena los días sin lectura con 0 y en orden', () => {
    const d = rellenarDias([{ fecha: '2026-11-03', minutos: 12.4 }], '2026-11-01', '2026-11-04')
    expect(d).toEqual([
      { fecha: '2026-11-01', minutos: 0 },
      { fecha: '2026-11-02', minutos: 0 },
      { fecha: '2026-11-03', minutos: 12 },
      { fecha: '2026-11-04', minutos: 0 },
    ])
  })
  it('el día va en la hora de la casa y los textos', () => {
    expect(fechaCasa(new Date('2026-11-14T02:00:00Z'))).toBe('2026-11-13')
    expect(diaLegible('2026-11-03')).toBe('mar 3 nov')
    expect(textoRacha(0)).toBe('Sin racha todavía')
    expect(textoRacha(1)).toBe('1 día')
    expect(textoRacha(7)).toBe('7 días seguidos')
  })
})

describe('la pantalla', () => {
  const getItem = AsyncStorage.getItem as jest.Mock
  const setItem = AsyncStorage.setItem as jest.Mock
  beforeEach(() => {
    jest.clearAllMocks()
    mResumen.mockReset()
    mTodos.mockReset()
    getItem.mockReset()
    getItem.mockResolvedValue(null)
    ;(librosService.detalle as jest.Mock).mockResolvedValue(ok({ titulo: 'El faro' }))
  })

  it('se abre en «Este año»: pide el año entero, la racha y los libros del año, de su inicio a su fin', async () => {
    mResumen.mockResolvedValue(
      resumen({
        minutosLectura: 400,
        minutosVoz: 200,
        dias: [
          { fecha: `${anio}-01-10`, minutos: 100 },
          { fecha: `${anio}-01-11`, minutos: 50 },
          { fecha: `${anio}-02-02`, minutos: 450 },
        ],
        rachaActual: 4,
        rachaMaxima: 9,
        libros: [
          { ejemplarId: 'e9', titulo: 'La isla', minutos: 480 },
          { ejemplarId: 'e1', minutos: 100 },
        ],
      }),
    )
    mTodos.mockResolvedValue(
      leidos(
        {
          titulo: 'El faro',
          autores: ['Ana Ruiz'],
          fechaInicio: `${anio}-02-01T15:00:00Z`,
          fechaFin: `${anio}-02-20T15:00:00Z`,
        },
        { titulo: 'El río', fechaFin: `${anio - 1}-06-01T15:00:00Z` },
      ),
    )
    const r = render(<EstadisticasScreen />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByTestId('rango-titular')).toBeTruthy())
    expect(mResumen).toHaveBeenCalledWith(`${anio}-01-01`, hoy)
    expect(mTodos).toHaveBeenCalledWith({ pestana: 'LEIDOS', orden: 'TERMINADO', page: 0, size: 200 })
    expect(r.getByText(`1 libro en ${anio}`)).toBeTruthy()
    expect(r.getByText('Tu mejor racha: 9 días seguidos')).toBeTruthy()
    expect(r.getByTestId('rango-tiempo').props.accessibilityLabel).toBe(
      '10 h leyendo y escuchando: 6 h 40 min leyendo y 3 h 20 min escuchando',
    )
    expect(r.getByTestId('rango-dias').props.accessibilityLabel).toBe('3 días con lectura')
    expect(r.getByTestId('rango-racha').props.accessibilityLabel).toBe('2 días, la racha más larga')
    expect(r.getByTestId('rango-destacado').props.children).toBe(
      'Tu mes más lector: febrero (7 h 30 min). Te acompañó más «La isla» (8 h).',
    )
    expect(r.getByTestId('grafico-rango').props.children.length).toBeGreaterThan(0)
    expect(r.getByLabelText('El faro, de Ana Ruiz. 1 feb → 20 feb · 19 días. Abrir la ficha')).toBeTruthy()
    expect(r.getByText('febrero')).toBeTruthy()
    expect(r.queryByText('El río')).toBeNull()
    fireEvent.press(r.getByLabelText(/^El faro, de Ana Ruiz/))
    expect(mockNavigate).toHaveBeenCalledWith('Libro', { id: 'l0' })
  })

  it('los libros con más tiempo van plegados; el título que falta se pide a la ficha', async () => {
    mResumen.mockResolvedValue(
      resumen({
        dias: [{ fecha: hoy, minutos: 30 }],
        libros: [
          { ejemplarId: 'e9', titulo: 'La isla', minutos: 20 },
          { ejemplarId: 'e1', minutos: 10 },
        ],
      }),
    )
    mTodos.mockResolvedValue(leidos())
    const r = render(<EstadisticasScreen />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByTestId('rango-ver-libros')).toBeTruthy())
    expect(r.queryByText('El faro')).toBeNull()
    fireEvent.press(r.getByTestId('rango-ver-libros'))
    await waitFor(() => expect(r.getByText('El faro')).toBeTruthy())
    expect(librosService.detalle).toHaveBeenCalledWith('e1')
    expect(librosService.detalle).not.toHaveBeenCalledWith('e9')
  })

  it('cambiar de rango pide su tiempo una sola vez y filtra lo leído; «Todo» pide desde que hay sesiones', async () => {
    mResumen.mockResolvedValue(resumen())
    mTodos.mockResolvedValue(
      leidos(
        { titulo: 'Del año en curso', fechaFin: `${anio}-02-20T15:00:00Z` },
        { titulo: 'Hace dos', fechaInicio: `${anio - 2}-03-01T15:00:00Z`, fechaFin: `${anio - 2}-03-04T15:00:00Z` },
        { titulo: 'Sin día', fechaFin: null },
      ),
    )
    const r = render(<EstadisticasScreen />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByTestId(`rango-a${anio - 2}-elegir`)).toBeTruthy())
    expect(r.queryByTestId(`rango-a${anio - 1}-elegir`)).toBeNull()

    fireEvent.press(r.getByTestId(`rango-a${anio - 2}-elegir`))
    await waitFor(() => expect(r.getByText(`1 libro en ${anio - 2}`)).toBeTruthy())
    expect(mResumen).toHaveBeenLastCalledWith(`${anio - 2}-01-01`, `${anio - 2}-12-31`)
    expect(r.getByText('1 mar → 4 mar · 3 días')).toBeTruthy()
    expect(r.queryByText('Del año en curso')).toBeNull()

    const antesDeTodo = mResumen.mock.calls.length
    fireEvent.press(r.getByTestId('rango-todo-elegir'))
    await waitFor(() => expect(r.getByText('3 libros en total')).toBeTruthy())
    /* «Todo» pide el tiempo solo desde que hay sesiones, no desde el libro más viejo: ningún año vacío. */
    const deTodo = mResumen.mock.calls.slice(antesDeTodo).map(([desde]) => desde)
    expect(deTodo[0]).toBe(`${PRIMER_ANIO_CON_SESIONES}-01-01`)
    expect(deTodo).toHaveLength(anio - PRIMER_ANIO_CON_SESIONES + 1)
    expect(mResumen).toHaveBeenLastCalledWith(`${anio}-01-01`, hoy)
    expect(r.getByText('Sin fecha')).toBeTruthy()

    const llamadas = mResumen.mock.calls.length
    fireEvent.press(r.getByTestId(`rango-a${anio - 2}-elegir`))
    await waitFor(() => expect(r.getByText(`1 libro en ${anio - 2}`)).toBeTruthy())
    expect(mResumen.mock.calls.length).toBe(llamadas)
  })

  it('un rango vacío lo dice con dignidad y recuerda el último libro terminado', async () => {
    mResumen.mockResolvedValue(resumen({ minutosLectura: 0, minutosVoz: 0 }))
    mTodos.mockResolvedValue(leidos({ titulo: 'El faro', fechaFin: `${anio - 1}-10-21T15:00:00Z` }))
    const r = render(<EstadisticasScreen />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByTestId('rango-mes-elegir')).toBeTruthy())
    fireEvent.press(r.getByTestId('rango-mes-elegir'))
    await waitFor(() => expect(r.getByTestId('rango-sin-tiempo')).toBeTruthy())
    expect(r.getByText('Ningún libro terminado este mes')).toBeTruthy()
    expect(r.getByTestId('leido-vacio').props.children.join('')).toBe(
      `Ningún libro terminado este mes. El último fue «El faro», el 21 oct ${anio - 1}.`,
    )
  })

  it('si el tiempo de un rango falla, se ven igual sus libros', async () => {
    mResumen.mockResolvedValueOnce(resumen()).mockRejectedValueOnce(new Error('sin red'))
    mTodos.mockResolvedValue(leidos({ titulo: 'El faro', fechaFin: `${anio}-02-20T15:00:00Z` }))
    const r = render(<EstadisticasScreen />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByTestId('rango-todo-elegir')).toBeTruthy())
    fireEvent.press(r.getByTestId('rango-todo-elegir'))
    await waitFor(() => expect(r.getByText('No se pudo contar el tiempo de este rango.')).toBeTruthy())
    expect(r.getByText('El faro')).toBeTruthy()
  })

  it('con un servidor sin la ruta (404) dice que llegará pronto', async () => {
    mResumen.mockRejectedValue({ response: { status: 404 } })
    mTodos.mockResolvedValue(leidos())
    const r = render(<EstadisticasScreen />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByText('Pronto')).toBeTruthy())
  })

  it('la meta del año cuenta los terminados este año y se sube con +', async () => {
    mResumen.mockResolvedValue(resumen())
    mTodos.mockResolvedValue(
      leidos(
        { fechaFin: `${anio}-02-01T15:00:00Z` },
        { fechaFin: `${anio}-03-01T00:00:00Z` },
        { fechaFin: `${anio - 1}-06-01T15:00:00Z` },
      ),
    )
    const r = render(<EstadisticasScreen />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByTestId('meta-anual')).toBeTruthy())
    expect(r.getByTestId('meta-hechos').props.children).toBe('2')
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
    mResumen.mockResolvedValue(resumen())
    mTodos.mockResolvedValue(leidos({ fechaFin: `${anio}-02-01T15:00:00Z` }, { fechaFin: `${anio}-02-09T15:00:00Z` }))
    const r = render(<EstadisticasScreen />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByText('¡Meta cumplida! Lo que venga es de regalo.')).toBeTruthy())
    await waitFor(() => expect(setItem).toHaveBeenCalledWith(`@biblioteca_ah_meta_celebrada_${anio}`, '1'))
  })

  it('sin «Leídos» (servidor que falla) no enseña la meta ni la lista, pero sí la racha y el tiempo', async () => {
    mResumen.mockResolvedValue(resumen())
    mTodos.mockRejectedValue(new Error('sin red'))
    const r = render(<EstadisticasScreen />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByText('días de racha')).toBeTruthy())
    expect(r.queryByTestId('meta-anual')).toBeNull()
    expect(r.queryByTestId('lo-leido')).toBeNull()
    expect(r.queryByTestId('rango-titular')).toBeNull()
    expect(r.getByTestId('rango-tiempo')).toBeTruthy()
  })

  it('la racha de hoy es la mejor de siempre: sello; corta o por debajo, sin sello', async () => {
    mTodos.mockResolvedValue(leidos())
    mResumen.mockResolvedValue(resumen({ rachaActual: 4, rachaMaxima: 4 }))
    const r = render(<EstadisticasScreen />, { wrapper: Envoltura })
    await waitFor(() => expect(r.getByTestId('racha-record')).toBeTruthy())
    r.unmount()
    mResumen.mockResolvedValue(resumen({ rachaActual: 2, rachaMaxima: 2 }))
    const r2 = render(<EstadisticasScreen />, { wrapper: Envoltura })
    await waitFor(() => expect(r2.getByText('días de racha')).toBeTruthy())
    expect(r2.queryByTestId('racha-record')).toBeNull()
  })
})

describe('los leídos, página a página (la misma consulta que la pestaña «Leídos»)', () => {
  const pagina = (fechas: (string | null)[], totalPage: number) =>
    ok({ page: 0, size: 200, totalPage, list: fechas.map((f, i) => ({ id: `l${i}`, fechaFin: f })) })
  beforeEach(() => mTodos.mockReset())

  it('pide todas las páginas que haya, en el orden de «Leídos»', async () => {
    mTodos
      .mockResolvedValueOnce(pagina(['2026-05-01T15:00:00Z', '2026-02-01T15:00:00Z'], 2))
      .mockResolvedValueOnce(pagina(['2025-11-01T15:00:00Z', null], 2))
    expect(await pedirLeidos()).toHaveLength(4)
    expect(mTodos).toHaveBeenCalledTimes(2)
    expect(mTodos).toHaveBeenLastCalledWith({ pestana: 'LEIDOS', orden: 'TERMINADO', page: 1, size: 200 })
  })
  it('si falla la primera, null; si falla después, lo que ya tenía', async () => {
    mTodos.mockResolvedValueOnce({ correct: false, message: 'no', errorCode: 103 })
    expect(await pedirLeidos()).toBeNull()
    mTodos
      .mockResolvedValueOnce(pagina(['2026-05-01T15:00:00Z'], 2))
      .mockResolvedValueOnce({ correct: false, message: 'no', errorCode: 103 })
    expect(await pedirLeidos()).toHaveLength(1)
  })
})
