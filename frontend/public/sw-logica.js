/*
 * LA LÓGICA PURA DEL SERVICE WORKER (0.5.0, contrato C12). Sin red ni cachés: solo
 * decide. La usan `sw.js` (importScripts) y las pruebas de jest (require), por eso es
 * JavaScript plano con envoltorio UMD y sin dependencias.
 *
 *   · clave de caché SIN el token (`?t=`): el token caduca y cambia; la copia no;
 *   · qué estrategia toca a cada petición (app, API de lectura, estado del audio,
 *     archivos del libro, portada para la pantalla de bloqueo, o nada);
 *   · rangos (`Range: bytes=…`) para responder 206 al <audio> desde la caché;
 *   · nombres de las cachés y cuáles sobran al cambiar de versión.
 */
;(function (raiz, fabrica) {
  var m = fabrica()
  if (typeof module === 'object' && module.exports) module.exports = m
  else raiz.BahSW = m
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict'

  var PREFIJO_APP = 'bah-app-'
  var CACHE_API = 'bah-api'
  var PREFIJO_LIBRO = 'bah-libro-'
  /** Rutas internas del propio origen que atiende el service worker. */
  var INTERNO = '/__bah/'
  /** Portadas del catálogo (las que no son de un libro guardado): se guardan sin el token y se revalidan. */
  var CACHE_PORTADAS = 'bah-portadas'
  /** Cabecera (y marca en el cuerpo) de una lectura de la API que NO vino de la red sino de la copia. */
  var CABECERA_COPIA = 'X-BAH-Copia'

  /**
   * Lo que el LECTOR necesita y el index.html no referencia: foliate-js (se importa al abrir un libro) y las
   * fuentes. Se guardan al instalar: sin esto, leer sin conexión solo funcionaba si el lector se había abierto con
   * red en ESTA versión de la web (cada despliegue estrena caché de app).
   * 0.7.2 (QA web): fuentes en WOFF2 y solo las de siempre: las de la interfaz y Literata (la del lector por
   * defecto, que es la misma de la interfaz). Las otras del lector (FUENTES_A_DEMANDA) se guardan la primera vez
   * que se eligen (estrategia «app»): antes se bajaban ~2 MB de fuentes que casi nadie usa en cada despliegue.
   * Una prueba de jest comprueba que entre las dos listas está exactamente lo que hay en public/foliate y
   * public/fuentes.
   */
  var PRECARGA_LECTOR = [
    '/foliate/view.js',
    '/foliate/comic-book.js',
    '/foliate/epub.js',
    '/foliate/epubcfi.js',
    '/foliate/fb2.js',
    '/foliate/fixed-layout.js',
    '/foliate/footnotes.js',
    '/foliate/mobi.js',
    '/foliate/overlayer.js',
    '/foliate/paginator.js',
    '/foliate/progress.js',
    '/foliate/search.js',
    '/foliate/text-walker.js',
    '/foliate/tts.js',
    '/foliate/uri-template.js',
    '/foliate/vendor/fflate.js',
    '/foliate/vendor/zip.js',
    '/fuentes/Literata-Regular.woff2',
    '/fuentes/Literata-Italic.woff2',
    '/fuentes/ui/Inter-400.woff2',
    '/fuentes/ui/Inter-500.woff2',
    '/fuentes/ui/Inter-600.woff2',
    '/fuentes/ui/Inter-700.woff2',
    '/fuentes/ui/CormorantGaramond-500-cursiva.woff2',
    '/fuentes/ui/CormorantGaramond-600.woff2',
    '/fuentes/ui/CormorantGaramond-700.woff2',
  ]

  /** Las otras fuentes del lector: se guardan al usarlas por primera vez (no al instalar). */
  var FUENTES_A_DEMANDA = [
    '/fuentes/EBGaramond-Regular.woff2',
    '/fuentes/EBGaramond-Italic.woff2',
    '/fuentes/Lora-Regular.woff2',
    '/fuentes/Lora-Italic.woff2',
    '/fuentes/AtkinsonHyperlegible-Regular.woff2',
    '/fuentes/AtkinsonHyperlegible-Italic.woff2',
    '/fuentes/OpenDyslexic-Regular.woff2',
    '/fuentes/OpenDyslexic-Italic.woff2',
  ]

  /** La URL sin el parámetro `t` (el token), absoluta. */
  function sinToken(url) {
    try {
      var u = new URL(url)
      u.searchParams.delete('t')
      u.hash = ''
      return u.href
    } catch (e) {
      return String(url).replace(/([?&])t=[^&#]*(&?)/, function (_, a, b) {
        return b ? a : ''
      })
    }
  }

  var RE_API = /\/(?:BIBLIOTECA|AUTH)-SERVICE\/biblioteca\/v1(\/[^?#]*)/

  /** La ruta de la API tras `/v1` («/libros/get/x»), o null si no es de la API. */
  function rutaApi(url) {
    var m = RE_API.exec(String(url))
    return m ? m[1] : null
  }

  /** Archivos de un libro que se guardan sin conexión (audio, tiempos, frases, portada, EPUB). */
  function esArchivoLibro(ruta) {
    return /^\/archivos\/[^/]+\/(?:audio\/[^/]+\/[^/]+|frases\/[^/]+|portada\.jpg|libro\.epub)$/.test(ruta || '')
  }

  /** La portada de un libro (`/archivos/<id>/portada.jpg`). */
  function esPortada(ruta) {
    return /^\/archivos\/[^/]+\/portada\.jpg$/.test(ruta || '')
  }

  /** POST que solo leen (lo que el reproductor y la biblioteca necesitan para abrir un libro sin red). */
  var POST_LECTURA = [
    /^\/libros\/all$/,
    /^\/libros\/entrada$/,
    /^\/libros\/get\/[^/]+$/,
    /^\/libros\/facetas$/,
    /^\/progreso\/get\/[^/]+$/,
    /^\/voces\/all$/,
    /^\/estantes\/all$/,
    /^\/estantes\/[^/]+\/libros$/,
    /^\/anotaciones\/all\/[^/]+$/,
    /^\/comentarios\/all\/[^/]+$/,
    /^\/carpetas\/all$/,
    /^\/carpetas\/contenido$/,
    /^\/users\/get\/[^/]+$/,
  ]
  /** GET de la API que son lecturas JSON (los binarios van aparte). */
  var GET_LECTURA = [/^\/voz\/preparar-libro$/, /^\/ejemplares\/[^/]+\/pronunciacion$/, /^\/sesiones\/resumen$/]

  function encaja(lista, ruta) {
    for (var i = 0; i < lista.length; i++) if (lista[i].test(ruta)) return true
    return false
  }

  /**
   * Qué hacer con una petición:
   *   'navegacion'  index.html: red primero, copia si no hay red;
   *   'app'         js/css/fuentes/iconos del propio origen: caché primero;
   *   'portada'     /__bah/portada?u=…: la portada del libro desde el propio origen (pantalla de bloqueo);
   *   'estado'      POST /audio/estado: red primero; sin red, el LISTO guardado;
   *   'api'         lecturas de la API: red primero con respaldo;
   *   'libro'       archivos de un libro: la copia si la hay; si no, la red tal cual (sin guardar);
   *   null          no se toca (el navegador hace lo de siempre).
   */
  function estrategia(p) {
    var metodo = String(p.metodo || 'GET').toUpperCase()
    var url
    try {
      url = new URL(p.url)
    } catch (e) {
      return null
    }
    var mismoOrigen = url.origin === p.origen
    if (mismoOrigen && url.pathname === INTERNO + 'portada') return metodo === 'GET' ? 'portada' : null
    var ruta = rutaApi(url.href)
    if (ruta) {
      if (metodo === 'POST') {
        if (ruta === '/audio/estado') return 'estado'
        return encaja(POST_LECTURA, ruta) ? 'api' : null
      }
      if (metodo !== 'GET') return null
      if (esArchivoLibro(ruta)) return 'libro'
      return encaja(GET_LECTURA, ruta) ? 'api' : null
    }
    if (!mismoOrigen || metodo !== 'GET') return null
    if (p.modo === 'navigate') return 'navegacion'
    if (/^\/(?:_expo|assets|fuentes|iconos|foliate)\//.test(url.pathname)) return 'app'
    if (/^\/(?:favicon\.ico|manifest\.webmanifest|registro-sw\.js)$/.test(url.pathname)) return 'app'
    return null
  }

  /** FNV-1a de 32 bits en hexadecimal (para claves cortas de cuerpos JSON). */
  function huella(texto) {
    var h = 0x811c9dc5
    var s = String(texto || '')
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i)
      h = Math.imul(h, 0x01000193) >>> 0
    }
    return ('0000000' + h.toString(16)).slice(-8)
  }

  /**
   * La clave de una portada del catálogo en `bah-portadas`: la URL sin el token (el token se renueva cada pocas
   * horas y con él cambiaba la URL: la caché del navegador no servía de nada) y de quién es (el `t` de la URL),
   * para que una cuenta no vea las portadas de otra en el mismo dispositivo.
   */
  function clavePortada(url) {
    var token = ''
    try {
      token = new URL(url).searchParams.get('t') || ''
    } catch (e) {
      /* sin token */
    }
    var base = sinToken(url)
    var sep = base.indexOf('?') >= 0 ? '&' : '?'
    return base + sep + '__u=' + encodeURIComponent(usuarioDeAutorizacion(token ? 'Bearer ' + token : ''))
  }

  /**
   * El cuerpo JSON de una lectura servida DESDE LA COPIA, con la marca `deCopia: true`. La web la usa para no
   * tomar por verdad una lista vieja (p. ej. no borra copias de libros porque no salgan en un «Leyendo» de copia).
   * Si no es un objeto JSON, se devuelve null (se sirve tal cual).
   */
  function marcarComoCopia(texto) {
    try {
      var o = JSON.parse(texto)
      if (!o || typeof o !== 'object' || Array.isArray(o)) return null
      o.deCopia = true
      return JSON.stringify(o)
    } catch (e) {
      return null
    }
  }

  /** El usuario del token (`sub` o `userId` del JWT), o 'anonimo'. Solo para separar copias: no valida nada. */
  function usuarioDeAutorizacion(cabecera) {
    try {
      var m = /^Bearer\s+([^.]+)\.([^.]+)\./i.exec(String(cabecera || ''))
      if (!m) return 'anonimo'
      var b64 = m[2].replace(/-/g, '+').replace(/_/g, '/')
      while (b64.length % 4) b64 += '='
      var d = JSON.parse(atob(b64))
      var u = d.sub != null ? d.sub : d.userId != null ? d.userId : d.id
      return u != null ? String(u).replace(/[^A-Za-z0-9@._-]/g, '').slice(0, 80) || 'anonimo' : 'anonimo'
    } catch (e) {
      return 'anonimo'
    }
  }

  /** El cuerpo JSON en forma canónica (claves ordenadas), sin `reintentar`. */
  function cuerpoCanonico(cuerpo) {
    if (cuerpo == null || cuerpo === '') return ''
    try {
      var o = JSON.parse(cuerpo)
      return JSON.stringify(ordenar(o))
    } catch (e) {
      return String(cuerpo)
    }
  }
  function ordenar(o) {
    if (Array.isArray(o)) return o.map(ordenar)
    if (o && typeof o === 'object') {
      var r = {}
      Object.keys(o)
        .sort()
        .forEach(function (k) {
          if (k !== 'reintentar') r[k] = ordenar(o[k])
        })
      return r
    }
    return o
  }

  /**
   * La clave de una lectura de la API en `bah-api`: la URL sin token, de quién es (cada cuenta ve solo lo suyo) y
   * la huella del cuerpo (los POST no se pueden guardar tal cual en Cache Storage).
   */
  function claveApi(url, cuerpo, usuario) {
    var base = sinToken(url)
    var sep = base.indexOf('?') >= 0 ? '&' : '?'
    return base + sep + '__u=' + encodeURIComponent(usuario || 'anonimo') + '&__c=' + huella(cuerpoCanonico(cuerpo))
  }

  /** La clave del estado LISTO de un capítulo en una voz (la misma la escribe la web al guardar el libro). */
  function claveEstado(origen, cuerpo) {
    try {
      var o = typeof cuerpo === 'string' ? JSON.parse(cuerpo) : cuerpo
      if (!o || typeof o.ejemplarId !== 'string' || typeof o.vozId !== 'string') return null
      var cap = Number(o.capitulo)
      if (!isFinite(cap) || cap < 0 || Math.floor(cap) !== cap) return null
      return (
        origen + INTERNO + 'estado/' + encodeURIComponent(o.ejemplarId) + '/' + encodeURIComponent(o.vozId) + '/' + cap
      )
    } catch (e) {
      return null
    }
  }

  function nombreCacheApp(version) {
    return PREFIJO_APP + String(version || 'x')
  }
  function nombreCacheLibro(ejemplarId) {
    return PREFIJO_LIBRO + String(ejemplarId)
  }

  /** Las cachés de la app de otras versiones (las de libros y la de la API nunca se tocan). */
  function cachesSobrantes(nombres, version) {
    var actual = nombreCacheApp(version)
    return (nombres || []).filter(function (n) {
      return n.indexOf(PREFIJO_APP) === 0 && n !== actual
    })
  }

  /**
   * `Range: bytes=…` sobre un archivo de `total` bytes → {inicio, fin} (fin incluido), null si no hay rango o no se
   * entiende (se responde entero), o 'fuera' si no se puede satisfacer (416). Solo un rango (el <audio> pide uno).
   */
  function rango(cabecera, total) {
    if (!cabecera) return null
    var m = /^\s*bytes\s*=\s*(\d*)\s*-\s*(\d*)\s*$/i.exec(String(cabecera))
    if (!m || (m[1] === '' && m[2] === '')) return null
    var inicio, fin
    if (m[1] === '') {
      var sufijo = parseInt(m[2], 10)
      if (!(sufijo > 0)) return 'fuera'
      inicio = Math.max(0, total - sufijo)
      fin = total - 1
    } else {
      inicio = parseInt(m[1], 10)
      fin = m[2] === '' ? total - 1 : Math.min(parseInt(m[2], 10), total - 1)
    }
    if (!(total > 0) || inicio >= total || fin < inicio) return 'fuera'
    return { inicio: inicio, fin: fin }
  }

  /** Cabeceras de una respuesta 206. */
  function cabecerasParcial(r, total, tipo) {
    return {
      'Content-Type': tipo || 'application/octet-stream',
      'Content-Length': String(r.fin - r.inicio + 1),
      'Content-Range': 'bytes ' + r.inicio + '-' + r.fin + '/' + total,
      'Accept-Ranges': 'bytes',
    }
  }

  /** Se puede guardar: 200 legible (no opaca: CORS bien puesto) y no parcial. */
  function guardable(respuesta) {
    return !!respuesta && respuesta.status === 200 && respuesta.type !== 'opaque' && respuesta.type !== 'error'
  }

  /**
   * ¿Se puede guardar como archivo de la app (js, css, fuentes, iconos)? Además de `guardable`, NO si llega HTML
   * bajo una URL que no es de HTML: `serve -s` responde 200 con el index.html a un archivo que ya no existe (un
   * paquete de la versión anterior) y, guardado, dejaba esa URL rota para toda la versión.
   */
  function guardableComoApp(respuesta, url) {
    if (!guardable(respuesta)) return false
    var tipo = ''
    try {
      tipo = String((respuesta.headers && respuesta.headers.get && respuesta.headers.get('content-type')) || '')
    } catch (e) {
      tipo = ''
    }
    if (tipo.toLowerCase().indexOf('text/html') < 0) return true
    var ruta = ''
    try {
      ruta = new URL(url).pathname
    } catch (e) {
      ruta = String(url || '')
    }
    return /\.html?$/i.test(ruta) || ruta === '/' || ruta === ''
  }

  return {
    PREFIJO_APP: PREFIJO_APP,
    CACHE_PORTADAS: CACHE_PORTADAS,
    CABECERA_COPIA: CABECERA_COPIA,
    PRECARGA_LECTOR: PRECARGA_LECTOR,
    FUENTES_A_DEMANDA: FUENTES_A_DEMANDA,
    esPortada: esPortada,
    clavePortada: clavePortada,
    marcarComoCopia: marcarComoCopia,
    guardableComoApp: guardableComoApp,
    CACHE_API: CACHE_API,
    PREFIJO_LIBRO: PREFIJO_LIBRO,
    INTERNO: INTERNO,
    sinToken: sinToken,
    rutaApi: rutaApi,
    esArchivoLibro: esArchivoLibro,
    estrategia: estrategia,
    huella: huella,
    usuarioDeAutorizacion: usuarioDeAutorizacion,
    cuerpoCanonico: cuerpoCanonico,
    claveApi: claveApi,
    claveEstado: claveEstado,
    nombreCacheApp: nombreCacheApp,
    nombreCacheLibro: nombreCacheLibro,
    cachesSobrantes: cachesSobrantes,
    rango: rango,
    cabecerasParcial: cabecerasParcial,
    guardable: guardable,
  }
})
