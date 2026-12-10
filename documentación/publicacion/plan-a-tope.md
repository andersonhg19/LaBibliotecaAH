# La Biblioteca AH: plan para llevarla al máximo y evaluar App Store / Google Play

> Fecha: 2026-12-10. Estado del repo leído: `main` en `9311351` (web y producción en 0.5.2).
> Alcance: solo lectura del repo (el repositorio) y búsqueda en internet. No se llamó a producción.
> Lo marcado **[sin verificar]** no se pudo confirmar en una fuente oficial durante esta investigación.

> Cómo generar las apps en el Mac (gratis y de pago) y cómo operar el servidor: [iphone-android-y-operacion.md](iphone-android-y-operacion.md).

---

## 0. Resumen ejecutivo

1. **Para la familia (2 usuarios), la PWA basta**, salvo por un fallo: la pausa con pantalla bloqueada en iPhone. Es un
   fallo de WebKit abierto desde 2022 (bug 243258) que tiene parientes en 2025 (295518, 291892). La guardia de silencio
   (`frontend/src/utils/guardiaPausa.ts`) es la mitigación correcta dentro de la web, pero falta probarla en un iPhone
   real. La solución definitiva solo existe en nativo (`AVAudioSession .playback` + `MPRemoteCommandCenter`).
2. **Para publicar en tiendas, se recomienda Capacitor sobre la web actual** (export de Expo), con un **reproductor
   nativo** detrás de la interfaz del motor de audio y las descargas en el sistema de archivos nativo. Se descarta una
   TWA sola, porque no resuelve iOS ni Android Auto, y también reescribir en Expo nativo (lector foliate, motor de audio
   de 2.678 líneas y service worker son DOM puro).
3. **Modelo de producto recomendado: "cliente de tu propio servidor"**, como Audiobookshelf, Jellyfin o Plex. La app de
   la tienda se conecta al servidor que cada usuario autoaloja, así que nadie aloja libros ajenos ni paga TTS por
   terceros. El SaaS, con alojamiento y TTS pagado, queda como fase opcional, porque cambia costos y riesgos legales
   por completo.
4. **edge-tts no sirve para un producto comercial**: es un endpoint no oficial, no hay permiso verificable y ya se rompió
   una vez con `Sec-MS-Token`. En la instancia del dueño se puede conservar Álvaro, que es uso personal y asume ese
   riesgo. Para un producto, las opciones son Azure Speech oficial (tiene la misma voz `es-ES-AlvaroNeural`), Piper con
   voces CC0 (`davefx`) y el TTS nativo del sistema. Hoy el taller **solo tiene edge-tts**: Piper es un stub
   (`taller/app/voz/motor.py:174`, `TODO`).
5. Publicar en tiendas **revierte la decisión de producto D2** ("nada instalado", `documentación/plan-maestro.md` §12 y
   §17). Necesita aprobación explícita del dueño antes de empezar.

---

## 1. Opciones de publicación comparadas

| Criterio | PWA pura (hoy) | TWA (Bubblewrap / PWABuilder) | Capacitor (web actual + plugins nativos) | Nativo (Expo RN + track-player, o Swift/Kotlin) |
|---|---|---|---|---|
| iOS: audio con pantalla bloqueada y pausa larga | Frágil (WebKit 243258/295518; mitigado con la guardia de silencio) | No aplica (TWA es solo Android) | **Resuelto** si el audio sale de un reproductor nativo (AVPlayer) y no del `<audio>` del WKWebView | Resuelto |
| Android: segundo plano / notificación | Bien en Chrome (Media Session) | Bien (es Chrome) | Bien con plugin nativo (Media3); el WebView de Android **no** soporta Media Session | Bien |
| CarPlay / Android Auto | No | No | Sí, con plugin nativo propio (entitlement `carplay-audio`, Media3 `MediaLibraryService`) | Sí |
| Descargas offline grandes | Cache Storage; cuota ~60 % del disco en iOS 17+, `persist()` poco fiable en WebKit | Igual que Chrome | Sistema de archivos nativo (sin desalojo) | Nativo |
| Push | iOS 16.4+ solo instalada en pantalla de inicio | Sí | Sí (APNs/FCM) | Sí |
| Esfuerzo sobre el código actual | 0 | Bajo (1 semana) | **Medio (4-6 semanas)**: adaptador de audio nativo, descargas nativas y ajustes de almacenamiento | Muy alto (3-6 meses): reescribir lector, motor y offline |
| Riesgo de rechazo App Store 4.2 | No aplica | No aplica | Bajo si aporta audio nativo, descargas y CarPlay; alto si es "solo la web en una caja" | Bajo |
| Coste fijo | 0 | 25 USD único (Play) | 25 USD + 99 USD/año **[99 USD sin verificar]** | Igual |

**Recomendación**
- **Ahora (familia):** seguir con la PWA, validar la guardia en un iPhone real y añadir `navigator.storage.persist()`.
- **Tiendas:** **Capacitor para iOS y Android con una sola base**. La TWA solo tiene sentido como "atajo" para tener
  Android en Play en una semana, si se quiere ganar tiempo con el requisito de 12 testers durante 14 días. No conviene
  mantener dos envoltorios a largo plazo.
- Nota técnica que hay que validar en una prueba de concepto: WKWebView **no** ejecuta service workers con el esquema
  `capacitor://`; solo lo hace con App-Bound Domains, una opción limitada. Por eso el contrato C12
  (`frontend/src/utils/sinConexion.ts`, "la firma ES el contrato") necesita una **segunda implementación nativa**
  (Filesystem) detrás de la misma firma. **[Comportamiento de SW en WKWebView: verificar en la prueba de concepto]**

### 1.1 Arquitectura propuesta para Capacitor
```
Web actual (Expo export)  ──►  interfaz MotorDeReproduccion (nueva, extraída de utils/motorAudio.ts)
                                 ├─ ImplWeb: <audio> + Media Session + guardiaPausa (PWA, sin cambios)
                                 └─ ImplNativa: plugin Capacitor → iOS AVQueuePlayer + AVAudioSession(.playback)
                                                 + MPRemoteCommandCenter/NowPlaying; Android Media3 ExoPlayer +
                                                 MediaSessionService (+ MediaLibraryService para Auto)
sinConexion (contrato C12) ──►  ImplWeb: SW + Cache Storage   |   ImplNativa: @capacitor/filesystem + descargas nativas
Servidor                   ──►  URL configurable en el primer arranque (modelo "tu propio servidor")
```
El reproductor nativo resuelve de raíz el bug de la pausa: la sesión de audio pertenece a la app y no a una página que
iOS suspende. Hay que reactivarla en `AVAudioSession.interruptionNotification` cuando termina una interrupción.

---

## 2. Requisitos de tienda (con enlace oficial)

### Google Play
| Requisito | Detalle | Fuente |
|---|---|---|
| Cuenta | 25 USD únicos y verificación de identidad con documento oficial | https://support.google.com/googleplay/android-developer/answer/6112435 |
| Prueba cerrada (cuentas personales creadas después del 13-11-2023) | **12 testers inscritos durante 14 días seguidos** antes de pedir producción | https://support.google.com/googleplay/android-developer/answer/14151465 |
| Nivel de API objetivo | Desde el 31-08-2026, apps nuevas y actualizaciones deben apuntar a Android 16 (API 36); prórroga posible hasta el 01-11-2026 | https://support.google.com/googleplay/android-developer/answer/11926878 |
| TWA | `/.well-known/assetlinks.json` con la huella de la clave de firma de Play (si falla, la app abre como Custom Tab) | https://developer.chrome.com/docs/android/trusted-web-activity/quick-start · https://developers.google.com/codelabs/pwa-in-play |
| Datos | Formulario de Seguridad de datos, política de privacidad pública y borrado de cuenta (también desde la web) | Play Console, sección *Data safety* **[enlace exacto sin verificar]** |
| Android Auto | Media3 `MediaLibraryService` + `automotive_app_desc` | https://developer.android.com/media/implement/surfaces/cars |

### App Store
| Requisito | Detalle | Fuente |
|---|---|---|
| Funcionalidad mínima | **4.2**: debe ir "más allá de un sitio web reempaquetado" | https://developer.apple.com/app-store/review/guidelines/#minimum-functionality |
| Audio en segundo plano | **2.5.4**: `UIBackgroundModes audio`, solo para reproducción real | https://developer.apple.com/app-store/review/guidelines/#software-requirements |
| Borrar la cuenta en la app | **5.1.1(v)**, si hay creación de cuenta | https://developer.apple.com/app-store/review/guidelines/#data-collection-and-storage |
| Sign in with Apple | **4.8**, solo si hay login de terceros; con login propio está exento | https://developer.apple.com/app-store/review/guidelines/#login-services |
| Propiedad intelectual | **5.2 / 5.2.1** | https://developer.apple.com/app-store/review/guidelines/#intellectual-property |
| Contenido de usuarios | **1.2**, solo si hay contenido compartido entre usuarios (moderación, reportes, bloqueo) | https://developer.apple.com/app-store/review/guidelines/#user-generated-content |
| Cuenta demo para revisión | **2.1**: con el modelo "tu propio servidor", hace falta un servidor demo con libros de dominio público | https://developer.apple.com/app-store/review/guidelines/#app-completeness |
| Privacy manifest | `PrivacyInfo.xcprivacy` (también lo exigen plugins de Capacitor) | https://capacitorjs.com/docs/ios/privacy-manifest · https://developer.apple.com/documentation/bundleresources/privacy-manifest-files |
| CarPlay | Entitlement `com.apple.developer.carplay-audio` (se pide a Apple; tarda) | https://developer.apple.com/documentation/carplay/requesting-carplay-entitlements |
| Programa | 99 USD/año **[sin verificar en esta sesión]** | https://developer.apple.com/programs/ |

---

## 3. Riesgos legales y de políticas, y cómo mitigarlos

| Riesgo | Gravedad | Mitigación |
|---|---|---|
| **edge-tts en producto comercial**. Usa el servicio de "Leer en voz alta" de Edge sin contrato, Microsoft bloquea SSML no estándar y ya cambió el protocolo (`Sec-MS-Token`). En Microsoft Q&A se dice que el uso comercial sin suscripción "podría violar los términos" (respuesta no oficial). La librería es GPL-3.0. Fuentes: https://github.com/rany2/edge-tts · https://learn.microsoft.com/en-us/answers/questions/2088770/are-opensource-edge-tts-free-for-commercial-use | **Alta** para producto; aceptable en uso personal | (1) Implementar varios motores detrás de `MotorDeVoz` (`taller/app/voz/motor.py:58`). (2) En producto: **Azure AI Speech** oficial (F0: 0,5 M caracteres neuronales/mes; https://azure.microsoft.com/en-us/pricing/details/speech/; precio de pago **[sin verificar; históricamente ~16 USD/M]**), con la misma voz Álvaro. (3) Opción gratuita y local: **Piper** (`OHF-Voice/piper1-gpl`, GPL-3.0 si se usa como proceso aparte) con voz **es_ES davefx (CC0)**; `sharvard` es CC BY 3.0 y exige atribución (https://huggingface.co/rhasspy/piper-voices). (4) **Kokoro-82M** (Apache 2.0) tiene solo 3 voces en español y su autor advierte calidad irregular. (5) **TTS nativo**: `AVSpeechSynthesizer` / Android `TextToSpeech`, gratis y offline, pero no da el mismo audio pregenerado ni la variante 2x. (6) La instancia del dueño puede conservar edge-tts con Álvaro por configuración, sin que lo use el producto. |
| **Obras con copyright subidas por usuarios** (el servidor aloja EPUB/PDF y genera audio derivado) | Media (SaaS) / Baja (autoalojado) | Modelo "tu propio servidor": el editor de la app no aloja nada. En un SaaS: términos de uso (el usuario declara tener derecho; uso personal), **sin compartir entre cuentas** ni enlaces públicos (hoy el "Hogar" comparte dentro de la familia: limitarlo a un hogar verificado), **no romper DRM** (aceptar solo EPUB/PDF sin DRM, como Voice Dream), un canal de retirada (DMCA en EE. UU. y "notificación y acción" de la DSA en la UE) y retención mínima. La conversión a audio para uso privado depende de cada país (copia privada) **[sin fuente oficial]**: no prometerla en el marketing. |
| **Contenido compartido** dispararía la directriz 1.2 de Apple | Media | No ofrecer funciones sociales en la versión de tienda. |
| **Datos personales** (progreso, notas, "diario del reproductor" C9, auditoría de login con IP) | Media | Política de privacidad, inventario para el privacy manifest y Data safety, borrado de cuenta (5.1.1(v)), exportación de datos, retención (ya existe `RetencionDeAuditoria.java`). |
| **Licencias de terceros**: foliate-js (MIT), modelos Opus-MT del traductor (CC-BY 4.0, exige atribución) **[verificar la licencia del modelo concreto]**, voces Piper, API de Google Books / Open Library / Claude para metadatos | Baja | Pantalla "Licencias y atribuciones" y revisión de los términos de Google Books para uso comercial. |
| **Revisión de Apple**: app "envoltorio" (4.2) o servidor inaccesible para el revisor (2.1) | Media | Funciones nativas reales (audio, descargas, CarPlay) y servidor demo público con libros de dominio público (Proyecto Gutenberg). |

---

## 4. Ideas de proyectos semejantes (priorizadas)

Ya existe en la app (no duplicar): velocidad de 0,5x a 5x con variante 2x, resaltado de frase y palabra
(`marcaPalabra.ts`, tiempos por frase), Media Session, offline de "Leyendo" (C12), estadísticas
(`screens/estadisticas`, `logica/estadisticas.ts`), colecciones (`screens/biblioteca/Colecciones.tsx`), notas y
anotaciones, diccionario de pronunciación, traductor y Leídos.

| Prio | Idea | Referente | Valor | Esfuerzo |
|---|---|---|---|---|
| **P0** | **Temporizador de sueño completo**: minutos, "fin de capítulo", fundido y agitar para extender (plan §6.4; verificar qué está hecho en `ControlesVoz.tsx`) | Libby (5-120 min / fin de capítulo), BookPlayer, ShelfPlayer | Alto: la petición más repetida en reseñas (plan §1.2) | Bajo |
| **P0** | **Reanudación inteligente**: tras más de 5 min en pausa, retroceder 1 frase (plan §6.4) | BookPlayer, Audible | Alto | Bajo |
| **P1** | **CarPlay / Android Auto** como reproductor (requiere Capacitor nativo) | BookPlayer, ShelfPlayer, Libby | Alto en coche | Alto |
| **P1** | **OPDS 1.2/2.0** como servidor (catálogo para KOReader, Thorium, Moon+) y como cliente (importar de Calibre-Web/Komga) | Komga, Kavita, Calibre-Web | Alto: abre el ecosistema | Medio |
| **P1** | **Importar desde Calibre** (leer `metadata.db` o carpeta de Calibre en el buzón) | Calibre-Web | Alto para la colección existente (D5 abierta) | Medio |
| **P1** | **Sincronía con KOReader** (protocolo kosync) | Komga, Readest | Medio | Medio |
| **P1** | **Rachas y metas** (minutos/día, libros/año) sobre `sesion_lectura` | Kindle, Libby, ElevenReader | Medio (motiva) | Bajo |
| **P2** | **EPUB3 Media Overlays**: exportar el libro con audio sincronizado (texto, audio y SMIL) | Thorium | Medio (portabilidad del audio generado) | Medio |
| **P2** | **Salto de silencios / normalización de volumen** (ya hay `voz/volumen.py`) | Smart Speed de Overcast, Voice Dream | Bajo-medio | Bajo |
| **P2** | **Marcadores de audio con nota de voz/texto** desde la pantalla de bloqueo | Speechify | Medio | Medio |
| **P2** | **Escanear papel (OCR) y leer páginas web** (plan Ola 7) | ElevenReader, Speechify | Medio | Medio |
| **P2** | **Live Activity / widget** de "sigue escuchando" (iOS nativo) | ShelfPlayer | Bajo-medio | Medio |
| **P2** | **Selector de voz por personaje/diálogo** | ElevenReader | Bajo | Alto |

Patrón común observado: **todas las apps de audio que funcionan bien en iPhone son nativas o usan Capacitor con motor
nativo** (Audiobookshelf móvil usa Nuxt + Capacitor: https://github.com/advplyr/audiobookshelf-app). Las PWA puras del
sector son lectores o servidores (Readest web, Kavita, Komga, Calibre-Web).

---

## 5. Vacíos técnicos reales (con evidencia)

### P0: antes de cualquier tienda o de más usuarios
| # | Vacío | Evidencia | Propuesta |
|---|---|---|---|
| P0-1 | **Bug de la pausa en iPhone sin verificar en dispositivo real** | `frontend/src/utils/guardiaPausa.ts` (0.5.2), cabecera: "sin verificar"; commit `cb08cf4` | Prueba manual guiada en el iPhone del dueño, leyendo el "diario" (`guardia`): pausa de 10 s, 1 min y 5 min con pantalla bloqueada. Si falla, adelantar Capacitor. |
| P0-2 | **JWT de 24 h en la URL** de todos los binarios (`?t=`): queda en logs, historial y Referer, y en la caché del SW la clave es la URL sin token | `frontend/src/services/archivos.ts:8-18`; `EXP_TIME` 86400000 en `docker-compose.yml`. El plan §4 prometía "URL firmada de corta duración", que no existe (no hay nada "firmad/signed" en `biblioteca-service`) | URL firmada HMAC por recurso (ruta, usuario y caducidad de 5-15 min) emitida por biblioteca-service; el token de sesión deja de viajar en la URL. |
| P0-3 | **Un solo motor de voz** (dependencia total de un endpoint no oficial) | `taller/requirements.txt:12` `edge-tts==7.3.1`; `taller/app/voz/motor.py:174-185` Piper es `TODO`/"pendiente" | Implementar Piper (davefx CC0) como respaldo automático y Azure como motor opcional con clave en `.env`. |
| P0-4 | **El audio no tiene política de retención** (el plan §11 decía "LRU 90 días") | `taller/app/cola/restos.py` solo barre temporales; no hay limpieza de audio en `taller/app` | Barrido LRU por último acceso con tope de GB configurable y métrica del espacio usado. |
| P0-5 | **Los libros originales no tienen respaldo** | `documentación/despliegue.md`: "Libros… `E:\LaBibliotecaAH\datos` (**sin respaldo**)"; regla del dueño "nunca respaldar libros" | Decisión consciente del dueño: dejarla documentada como riesgo aceptado. Si fuera un producto, sería inaceptable. |
| P0-6 | **Offline en iOS sin pedir persistencia** | No hay `navigator.storage.persist()` ni `estimate()` en `frontend/src` | Pedir `persist()` al activar offline y mostrar el espacio usado (`estimate()`); avisar si iOS lo niega. |

### P1: calidad para crecer
| # | Vacío | Evidencia | Propuesta |
|---|---|---|---|
| P1-1 | **Sin pruebas e2e** (ni Playwright, ni Cypress, ni Detox); lo más frágil, el audio, solo tiene Jest | `frontend/package.json` sin dependencias e2e; la QA es manual (`documentación/pruebas/qa-regresion-web.md`, `qa-lector-voz.md`) | Playwright con WebKit y Chromium contra el modo demo (`npm run demo`, `EXPO_PUBLIC_MOCK`): login, abrir libro, play/pausa/salto y offline. Matriz manual de dispositivos reales para la pantalla bloqueada. |
| P1-2 | **Observabilidad mínima**: solo `health`, logs con tope y el "diario" propio; sin métricas, alertas ni trazas | `management.endpoints.web.exposure.include=health` (auth y biblioteca); sin micrometer/prometheus/otel/sentry en los `pom.xml`, `requirements.txt` ni `package.json`; vigía cada 10 min (`ops/vigia.ps1`) | Micrometer + Prometheus (`/actuator/prometheus` solo en la red interna), métricas del taller (cola, segundos de síntesis, fallos de edge-tts, GB de audio), Grafana y alertas. Errores de front (Sentry autoalojado o GlitchTip). |
| P1-3 | **Motor de audio monolítico** (2.678 líneas), justo lo que hay que abstraer para el modo nativo | `frontend/src/utils/motorAudio.ts` | Extraer la interfaz `MotorDeReproduccion` antes de Capacitor, sin cambiar el comportamiento y cubierta por las pruebas actuales. |
| P1-4 | **Multiusuario a medida de dos personas**: semillas `anderson`/`samy`, buzón por usuario por variable, alta pública cerrada | `backend/auth-service/.../LoadData.java`, `V3__alias_de_usuario.sql`, `BUZON_USUARIOS` y `REGISTRO_PUBLICO=false` en `docker-compose.yml` | Para "tu propio servidor": asistente de primer arranque (crear admin) en lugar de semillas, invitaciones y borrado de cuenta con todos sus datos (5.1.1(v)). |
| P1-5 | **Token en `localStorage`** (AsyncStorage web): expuesto si hubiera XSS (la CSP mitiga) | `frontend/src/contexts/AuthContext.tsx:98,147`; CSP en `frontend/public/serve.json:120` y `scripts/csp.mjs` | En nativo: Keychain/Keystore. En web: refresh corto + cookie `HttpOnly` si se cambia el modelo. |
| P1-6 | **Escalado del almacenamiento**: disco USB único y sin abstracción de almacenamiento (volumen local `/datos`) | `docker-compose.yml` (`${DATOS_HOST}:/datos`); plan §11 | Interfaz de almacenamiento (local / S3-compatible tipo MinIO) si se pasa a SaaS. Para autoalojado basta documentar los requisitos. |
| P1-7 | **Costo de TTS sin medir** | No hay contador de caracteres sintetizados por usuario o motor | Contar caracteres por motor y usuario. Cálculo de referencia: un libro de 10 h son ~540.000 caracteres, ~8-9 USD por voz con Azure de pago **[precio sin verificar]**. En un SaaS obliga a suscripción o TTS en el dispositivo. |

### P2: pulido
| # | Vacío | Evidencia | Propuesta |
|---|---|---|---|
| P2-1 | Accesibilidad sin auditoría automática del DOM real (hay pruebas de contraste y nombres en Jest) | Sin `axe` en `frontend/package.json`; `theme/contraste.ts` | `@axe-core/playwright` en los e2e y una prueba con VoiceOver de los controles del reproductor. |
| P2-2 | `speechSynthesis` del navegador usado en el lector (no sirve en segundo plano) | `frontend/src/screens/lector/LectorScreen.tsx:602-609` | Dejarlo solo como función puntual ("leer selección"), nunca para escucha larga. |
| P2-3 | Documentación desfasada (el plan habla de app nativa, track-player y Olas, y la realidad es la PWA 0.5.x) | `documentación/plan-maestro.md` §4 diagrama ("app nativa") frente a §12 (D2) | Actualizar el plan cuando se decida el camino de las tiendas. |
| P2-4 | Las APIs de metadatos (Google Books, Claude) tienen términos y costos no revisados para uso comercial | plan §9 | Revisar términos y poner un tope de gasto. |

---

## 6. Fases con estimación

Estimación en **semanas-persona** de un desarrollador senior, con el estándar del repo (pruebas, CI y bitácora).

| Fase | Contenido | Estimación | Hecho cuando |
|---|---|---|---|
| **F0. Cerrar lo familiar** | P0-1 (validar guardia en iPhone), P0-6 (`persist`), P0-2 (URLs firmadas), P0-4 (LRU de audio), temporizador y reanudación inteligente | 2-3 sem | 1 h escuchada con pausas largas y pantalla bloqueada en el iPhone real; sin JWT en URLs |
| **F1. Voz sin dependencia única** | Piper davefx como respaldo automático, Azure opcional por clave, contador de caracteres (P0-3, P1-7) | 2-3 sem | Con edge-tts apagado, un capítulo se genera con Piper; Álvaro sigue igual en la instancia del dueño |
| **F2. Calidad para crecer** | Playwright con WebKit y Chromium + axe (P1-1, P2-1), métricas y alertas (P1-2), extraer `MotorDeReproduccion` (P1-3) | 3-4 sem | e2e en el CI; panel con cola, fallos de TTS y GB de audio |
| **F3. Decisión de producto** | el dueño decide: ¿tiendas sí/no? ¿"tu propio servidor" o SaaS? (revierte D2) | 1 sesión | Decisión registrada en la bitácora |
| **F4. Capacitor (prueba de concepto y luego MVP)** | Envolver el export web; plugin de audio nativo (AVQueuePlayer/AVAudioSession, Media3); offline nativo (Filesystem) detrás del contrato C12; URL del servidor configurable; Keychain/Keystore | 5-7 sem | Pausa de 30 min con pantalla bloqueada y reanudación en iPhone; offline en modo avión |
| **F5. Preparación para tiendas** | Asistente de primer arranque y borrado de cuenta (P1-4), privacidad, privacy manifest, Data safety, licencias, servidor demo con dominio público, prueba cerrada de Play (**12 testers × 14 días**: empezar en paralelo a F4), TestFlight | 3-4 sem (+2 de calendario por Play) | Aprobado en Play (producción) y App Store |
| **F6. Coche y ecosistema** | CarPlay (pedir el entitlement al inicio de F4), Android Auto, OPDS servidor y cliente, importar Calibre, sync KOReader, rachas | 6-8 sem | Libro reproducible desde CarPlay y Android Auto; catálogo OPDS legible en KOReader |
| **F7 (opcional). SaaS** | Almacenamiento S3, multi-tenant real, facturación, TTS de pago con cuotas, DMCA/DSA, soporte | 10-16 sem | Solo si el modelo autoalojado demuestra demanda |

**Ruta crítica:** F0, F1 y F2 pueden ir en paralelo parcial, y luego vienen F3, F4 y F5. Hay que pedir el entitlement de
CarPlay y abrir la prueba cerrada de Play lo antes posible, porque dependen del calendario y no del código.
**Total hasta estar en las dos tiendas (F0-F5): unas 16-22 semanas-persona.**

---

## 7. Fuentes principales (investigación web, 2025-2026)
- WebKit bugs: https://bugs.webkit.org/show_bug.cgi?id=243258 · https://bugs.webkit.org/show_bug.cgi?id=295518 · https://bugs.webkit.org/show_bug.cgi?id=291892 · Foro Apple: https://developer.apple.com/forums/thread/762582
- Audio Session API: https://developer.mozilla.org/docs/Web/API/Audio_Session_API · Cuotas: https://developer.mozilla.org/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria · `persist()` en WebKit: https://bugs.webkit.org/show_bug.cgi?id=271401
- Web Push iOS 16.4: https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/ · Background Sync: https://caniuse.com/background-sync
- Marcha atrás de Apple con las PWA en la UE (2024): https://www.macrumors.com/2024/03/01/apple-walks-back-decision-to-disable-eu-web-apps/
- Plugins de media session para Capacitor: https://capawesome.io/docs/plugins/media-session/ · https://capgo.app/plugins/capacitor-media-session/ (el de `@jofr` usa la Media Session web en iOS: no resuelve la sesión de audio)
- Android Media3: https://developer.android.com/media/media3/session/serve-content
- Kokoro: https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md · Piper: https://github.com/OHF-Voice/piper1-gpl
- Referentes: Libby https://help.libbyapp.com/6049.htm · Thorium TTS https://thorium.edrlab.org/en/docs/210_reading/230_tts/ · BookPlayer https://apps.apple.com/gb/app/bookplayer/id1138219998 · Readest https://apps.apple.com/us/app/id6738622779 · ElevenReader https://apps.apple.com/us/app/id6479373050 · Speechify https://apps.apple.com/us/app/speechify-text-to-speech/id1209815023 · Voice Dream https://apps.apple.com/us/app/voice-dream-natural-reader/id496177674

**Sin verificar en esta sesión:** precio de pago de Azure neural, cuota de 99 USD de Apple, PWABuilder, política de
propiedad intelectual de Play, Android `TextToSpeech`, `@capacitor-community/media`, comportamiento de service workers
en WKWebView con Capacitor y agitar para extender en BookPlayer o Audiobookshelf.
