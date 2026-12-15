/*
 * AUDITORÍA 2026-12-05 · el service worker (public/sw-logica.js, lo que decide; public/sw.js lo usa).
 *   H01: al instalar se guardan foliate-js y las fuentes del lector (leer sin conexión no dependía de haber
 *        abierto el lector con red en ESTA versión);
 *   H05: una lectura servida desde la copia lleva la marca `deCopia` (la web no borra copias por una lista vieja);
 *   H07: las portadas del catálogo se guardan sin el token (que cambia cada pocas horas) y por usuario;
 *   H16: nunca se guarda el index.html bajo una URL de JS o fuente (`serve -s` lo da con 200 a lo que no existe),
 *        y el index.html, el service worker y el manifiesto se sirven con `no-cache`.
 */
import fs from 'node:fs'
import path from 'node:path'

interface SwAuditoria {
  PRECARGA_LECTOR: string[]
  FUENTES_A_DEMANDA: string[]
  CACHE_PORTADAS: string
  CABECERA_COPIA: string
  esPortada(ruta: string | null): boolean
  clavePortada(url: string): string
  marcarComoCopia(texto: string): string | null
  guardableComoApp(r: { status: number; type: string; headers: Headers } | null, url: string): boolean
  estrategia(p: { url: string; metodo?: string; origen: string; modo?: string }): string | null
  rutaApi(u: string): string | null
}

const L = require('../../../public/sw-logica.js') as SwAuditoria
const PUBLICO = path.join(__dirname, '..', '..', '..', 'public')

const API = 'https://casa.ejemplo:7051/BIBLIOTECA-SERVICE/biblioteca/v1'
const token = (payload: object) =>
  `xx.${Buffer.from(JSON.stringify(payload)).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')}.firma`

const respuesta = (tipo: string, status = 200) => ({
  status,
  type: 'basic',
  headers: new Headers({ 'content-type': tipo }),
})

describe('H01 · lo que el lector necesita se guarda al instalar', () => {
  const listar = (dir: string, ext: RegExp): string[] =>
    fs
      .readdirSync(path.join(PUBLICO, dir), { withFileTypes: true })
      .flatMap((e) =>
        e.isDirectory()
          ? listar(path.join(dir, e.name), ext)
          : ext.test(e.name)
            ? [`/${path.join(dir, e.name).split(path.sep).join('/')}`]
            : [],
      )

  it('entre la precarga y las de a demanda está EXACTAMENTE foliate-js y las fuentes que hay en public/', () => {
    const hay = [...listar('foliate', /\.js$/), ...listar('fuentes', /\.(ttf|woff2)$/)].sort()
    expect([...L.PRECARGA_LECTOR, ...L.FUENTES_A_DEMANDA].sort()).toEqual(hay)
  })

  it('0.7.2: se precargan solo las fuentes de siempre (interfaz y Literata), en WOFF2', () => {
    const fuentes = L.PRECARGA_LECTOR.filter((u) => u.startsWith('/fuentes/'))
    expect(fuentes.every((u) => u.endsWith('.woff2'))).toBe(true)
    expect(fuentes).toContain('/fuentes/Literata-Regular.woff2')
    expect(fuentes.filter((u) => /EBGaramond|Lora|Atkinson|OpenDyslexic/.test(u))).toEqual([])
  })

  it('0.7.2: las fuentes de la interfaz que registra la app son las que se precargan', () => {
    const { ARCHIVOS_FUENTES_APP } = require('@tema/fuentes') as { ARCHIVOS_FUENTES_APP: Record<string, string> }
    for (const u of Object.values(ARCHIVOS_FUENTES_APP)) expect(L.PRECARGA_LECTOR).toContain(u)
  })

  it('todo lo de la lista es «app» para el service worker (se sirve de su caché sin red)', () => {
    for (const u of [...L.PRECARGA_LECTOR, ...L.FUENTES_A_DEMANDA])
      expect(L.estrategia({ url: `https://casa.ejemplo:7050${u}`, origen: 'https://casa.ejemplo:7050' })).toBe('app')
  })
})

describe('H16 · el index.html nunca se guarda con otro nombre', () => {
  it('un JS o una fuente que llega como HTML (archivo que ya no existe) no se guarda', () => {
    expect(L.guardableComoApp(respuesta('text/html; charset=utf-8'), 'https://w/_expo/static/js/web-viejo.js')).toBe(
      false,
    )
    expect(L.guardableComoApp(respuesta('text/html'), 'https://w/fuentes/Lora-Regular.ttf')).toBe(false)
  })

  it('lo que es lo que dice ser, sí; y el HTML bajo su propia URL, también', () => {
    expect(L.guardableComoApp(respuesta('application/javascript'), 'https://w/_expo/static/js/web-1.js')).toBe(true)
    expect(L.guardableComoApp(respuesta('font/ttf'), 'https://w/fuentes/Lora-Regular.ttf')).toBe(true)
    expect(L.guardableComoApp(respuesta('text/html'), 'https://w/index.html')).toBe(true)
    expect(L.guardableComoApp(respuesta('application/javascript', 404), 'https://w/a.js')).toBe(false)
    expect(L.guardableComoApp(null, 'https://w/a.js')).toBe(false)
  })

  it('serve.json: index.html, el service worker y el manifiesto sin caché; los paquetes con huella, inmutables', () => {
    const config = JSON.parse(fs.readFileSync(path.join(PUBLICO, 'serve.json'), 'utf8')) as {
      headers: { source: string; headers: { key: string; value: string }[] }[]
    }
    const cache = (source: string) =>
      config.headers.find((h) => h.source === source)?.headers.find((x) => x.key === 'Cache-Control')?.value
    const sinCache = config.headers.find((h) => h.source.includes('registro-sw.js'))
    expect(sinCache?.source).toEqual(expect.stringContaining('index.html'))
    expect(sinCache?.source).toEqual(expect.stringContaining('sw-logica.js'))
    expect(sinCache?.headers).toEqual([{ key: 'Cache-Control', value: 'no-cache' }])
    expect(cache('assets/**')).toMatch(/immutable/)
    expect(cache('_expo/**')).toMatch(/immutable/)
    // La CSP sigue en la regla general (scripts/csp.mjs la ajusta al construir).
    expect(config.headers[config.headers.length - 1].source).toBe('**')
  })
})

describe('H05 · lo servido desde la copia se distingue', () => {
  it('marca el JSON con `deCopia` y no toca lo que no es un objeto', () => {
    expect(JSON.parse(L.marcarComoCopia('{"correct":true,"object":{"list":[]}}') as string)).toEqual({
      correct: true,
      object: { list: [] },
      deCopia: true,
    })
    expect(L.marcarComoCopia('[1,2]')).toBeNull()
    expect(L.marcarComoCopia('no es json')).toBeNull()
    expect(L.CABECERA_COPIA).toBe('X-BAH-Copia')
  })
})

describe('H07 · portadas del catálogo sin el token y por usuario', () => {
  const portada = `${API}/archivos/a1/portada.jpg`

  it('el token que cambia no cambia la clave; otra cuenta tiene la suya', () => {
    const ana1 = L.clavePortada(`${portada}?t=${token({ sub: 'ana' })}`)
    const ana2 = L.clavePortada(`${portada}?t=${token({ sub: 'ana', iat: 2 })}`)
    const luis = L.clavePortada(`${portada}?t=${token({ sub: 'luis' })}`)
    expect(ana1).toBe(ana2)
    expect(ana1).not.toBe(luis)
    expect(ana1).not.toContain('t=')
  })

  it('solo la portada cuenta como portada; el audio y el EPUB no', () => {
    expect(L.esPortada(L.rutaApi(portada))).toBe(true)
    expect(L.esPortada(L.rutaApi(`${API}/archivos/a1/libro.epub`))).toBe(false)
    expect(L.esPortada(L.rutaApi(`${API}/archivos/a1/audio/v/cap-001.m4a`))).toBe(false)
    expect(L.esPortada(null)).toBe(false)
  })
})
