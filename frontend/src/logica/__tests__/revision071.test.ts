import AsyncStorage from '@react-native-async-storage/async-storage'

import { olvidarCopiasDeLaCuenta } from '@contextos/AuthContext'
import { PREFIJO_CITA_DEL_DIA, escaparMd } from '@logica/notas'
import { fuentePortada, urlPortadaPropia } from '@servicios/archivos'
import { esquemaDeseo, validar, validarDatosLibro } from '@validaciones/index'

/*
 * Revisión de la 0.7.1: el ISBN de antes no impide guardar, el de los deseos se normaliza, la portada nueva cambia de
 * URL, la cita del día se borra al cerrar sesión y el Markdown no convierte líneas en títulos ni en código.
 */

jest.mock('@servicios/api', () => ({ ...jest.requireActual('@servicios/api'), tokenActual: () => 'tok' }))

const campos = {
  titulo: 'La casa del faro',
  autores: '',
  anio: '',
  editorial: '',
  sinopsis: '',
  generos: '',
  etiquetas: '',
  saga: '',
  numeroSaga: '',
}

describe('El ISBN de la ficha solo viaja si cambió', () => {
  it('uno antiguo que no es ISBN-10/13 no impide guardar el resto, y no se envía', () => {
    const v = validarDatosLibro({ ...campos, isbn: '84-376-0494' }, '84-376-0494')
    expect(v.ok).toBe(true)
    expect(v.datos && 'isbn' in v.datos).toBe(false)
    expect(v.datos?.titulo).toBe('La casa del faro')
  })

  it('si se cambia, se valida y se envía limpio', () => {
    expect(validarDatosLibro({ ...campos, isbn: 'pendiente' }, '84-376-0494').ok).toBe(false)
    const v = validarDatosLibro({ ...campos, isbn: '978-0-306-40615-7' }, null)
    expect(v.datos?.isbn).toBe('9780306406157')
  })

  it('vaciarlo lo borra (viaja null)', () => {
    const v = validarDatosLibro({ ...campos, isbn: '' }, '9780306406157')
    expect(v.ok).toBe(true)
    expect(v.datos?.isbn).toBeNull()
  })
})

describe('El ISBN de un deseo', () => {
  it('se normaliza y uno imposible no vale', () => {
    expect(validar(esquemaDeseo, { titulo: 'Un deseo', isbn: '978-0-306-40615-7' }).datos?.isbn).toBe('9780306406157')
    expect(validar(esquemaDeseo, { titulo: 'Un deseo', isbn: '' }).datos?.isbn).toBeUndefined()
    expect(validar(esquemaDeseo, { titulo: 'Un deseo', isbn: 'pendiente' }).ok).toBe(false)
  })
})

describe('La portada propia cambia de URL al aplicar otra', () => {
  it('lleva ?v= con su versión y después el token', () => {
    const url = urlPortadaPropia('ej-1', 1765700000000)
    expect(url).toMatch(/\/portadas\/ej-1\.jpg\?v=1765700000000&t=tok$/)
    expect(urlPortadaPropia('ej-1')).toMatch(/\/portadas\/ej-1\.jpg\?t=tok$/)
    expect(fuentePortada({ id: 'ej-1', portadaPropia: true, portadaVersion: 2 })).toContain('.jpg?v=2&')
  })
})

describe('La cita del día al cerrar sesión', () => {
  it('se borran las de todas las cuentas y nada más', async () => {
    ;(AsyncStorage.getAllKeys as jest.Mock).mockResolvedValueOnce([
      `${PREFIJO_CITA_DEL_DIA}7`,
      `${PREFIJO_CITA_DEL_DIA}11`,
      '@biblioteca_ah_preferencias',
    ])
    await olvidarCopiasDeLaCuenta()
    expect(AsyncStorage.removeMany).toHaveBeenCalledWith([`${PREFIJO_CITA_DEL_DIA}7`, `${PREFIJO_CITA_DEL_DIA}11`])
  })

  it('sin almacenamiento no lanza', async () => {
    ;(AsyncStorage.getAllKeys as jest.Mock).mockRejectedValueOnce(new Error('sin almacenamiento'))
    await expect(olvidarCopiasDeLaCuenta()).resolves.toBeUndefined()
  })
})

describe('Markdown sin sorpresas', () => {
  it('una línea de solo === o --- no convierte la anterior en título', () => {
    expect(escaparMd('Hola\n===\nAdiós\n---')).toBe('Hola\n\\===\nAdiós\n\\---')
  })

  it('una sangría de 4 espacios o un tabulador no se vuelve bloque de código', () => {
    expect(escaparMd('    código\n\totra')).toBe('código\notra')
  })
})
