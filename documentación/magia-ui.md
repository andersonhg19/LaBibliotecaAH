# Magia de la UI: animaciones, detalle y funciones que dan chispa

> Fecha: 2026-12-11. Rama `magia-ui`. Petición del dueño: «la UI es bonita pero le faltan animaciones y cosas;
> profundiza en funcionalidades que le den magia, más chispa y detalle a la app de lectura».
> Alcance: solo la web (`frontend/`). **Sin cambios de servidor, sin migraciones y sin dependencias nuevas.**
> Fuera de alcance a propósito (lo lleva en paralelo la rama `leidos-por-leer-y-subida`): la barra de filtros de la
> biblioteca, la subida masiva y los estados de lectura (auto-marcado de leído, «Por leer»).

---

## 1. Qué se investigó (apps de referencia)

Lo marcado **[sin verificar]** no se pudo confirmar en una fuente durante la investigación.

| Tema | Quién y cómo | Fuente |
|---|---|---|
| Temporizador de sueño | **BookPlayer**: 5/10/15/30/45/60 min, personalizado y «fin de capítulo»; fundido de 1 a 0 en los últimos 5 s; tras parar escucha 1 min un «agitón» para reiniciar. **Audible**: predefinidos + personalizado + fin de capítulo; «agitar para extender» en los 30 s del fundido. **Libby**: 5–120 min con deslizador, recuerda el último | github.com/TortugaPower/BookPlayer (`SleepTimer.swift`, `PlayerManager.swift`) · help.audible.co.uk/s/article/use-timer · help.libbyapp.com/en-us/6049.htm |
| Retroceso al reanudar | **BookPlayer** «smart rewind»: `easeOutQuartic(min(pausa, 60 min)/60 min) × 30 s`, mínimo 2 s (5 min ≈ 9,5 s; 15 min ≈ 20 s; ≥ 60 min = 30 s). Audible: [sin verificar] | BookPlayer `Constants.swift` (enum `SmartRewind`) |
| Metas y rachas | **Apple Books**: meta diaria en minutos (5 por defecto) y anual de libros (3 por defecto), récord de racha y notificación al cumplir. **Kindle**: racha semanal y diaria, calendario de días leídos. **Literal**: meta anual con ritmo, siempre visible, sin culpa por perder la racha. **Bookmory**: estadísticas diarias y anuales | support.apple.com/guide/iphone/set-reading-goals-iph6013e96f4 · goodereader.com (Kindle Reading Insights) · literal.club/reading-goals-tracker |
| Resumen anual («Wrapped») | **StoryGraph Wrap-Up**: libros, páginas, ánimo y ritmo. **Audible «Story of Your Year»**: tiempo total, géneros, autores, día con más escucha. **Spotify Wrapped 2025**: audiolibros terminados, el principal (por horas) y el género | app.thestorygraph.com/wrap-up · androidauthority.com (Audible recap 2026) · newsroom.spotify.com/2025-12-03/wrapped-audiobook-trends |
| Celebraciones | Apple Books: notificación al cumplir la meta o batir la racha. Libby: «ramo» de flores al devolver antes de tiempo. Confeti al terminar en Apple Books: [sin verificar] | courageouschristianfather.com/libby-app-flower-explosion |
| Color de la portada | **Spotify** tiñe el reproductor con un color de la carátula (dominante o de acento); **BookPlayer** usa los colores de la portada (Sweetercolor) | github.com/TortugaPower/BookPlayer · dev.to/mike-at-redspace/dynamic-theming… |
| Transiciones | **View Transitions API**: Chrome 111+, Safari/iOS 18+, Firefox 144+; Chrome recomienda envolverlas en `prefers-reduced-motion` («reducido» no es «ninguno»). Portada que se expande en Apple Books: [sin verificar] | caniuse.com/view-transitions · developer.mozilla.org/docs/Web/API/View_Transition_API · developer.chrome.com/docs/web-platform/view-transitions/same-document |
| Hápticos | `navigator.vibrate`: **Safari de iOS NO lo tiene** (ninguna versión); Chrome Android sí; exige un toque previo | caniuse.com/vibration · developer.mozilla.org/docs/Web/API/Navigator/vibrate |
| Volumen en iOS | Apple: «the `volume` property is not settable in JavaScript. Reading the `volume` property always returns 1». Un fundido con `audio.volume` no hace nada en el iPhone | developer.apple.com (Safari HTML5 Audio and Video Guide, Device-Specific Considerations) · bugs.webkit.org/show_bug.cgi?id=241657 |
| «Continuar» y saludo | Apple Books pone primero el libro actual («Continue»/«Reading Now»). Saludo por la hora en Libby/Audible: [sin verificar] | support.apple.com/guide/books/explore-the-home-tab-in-books-ibks25f64b14 |

---

## 2. Qué ya existía (se buscó en el código antes de tocar nada)

Búsquedas hechas en `frontend/src` (español e inglés): `temporizador|sleep`, `retroce|reanud|rewind`, `confeti|celebr`,
`vibrate|haptic`, `esqueleto|skeleton|Spinner`, `saludo|greeting`, `startViewTransition|view-transition`,
`dominante|paleta|getImageData`, `racha|streak|meta|goal`, `reducirMovimiento|prefers-reduced-motion`.

| Detalle | Estado antes de esta rama | Dónde |
|---|---|---|
| Reducir movimiento | **Ya existía**, global: el CSS apaga animaciones y transiciones; las WAAPI preguntan `reducirMovimiento()` | `theme/estilosGlobales.ts`, `theme/web.ts` |
| Portada que vuela a la ficha (FLIP) | **Ya existía** (≤ 400 ms, fundido con reducir movimiento) | `utils/vuelo.ts` |
| Confeti al terminar un libro | **Ya existía** al leer y con «Ya lo terminé», una vez por libro y dispositivo; **faltaba al terminar escuchando** | `utils/confeti.ts`, `LectorScreen`, `FichaLibro`, `QuitarDeLeyendo` |
| Esqueletos | **Ya existían** para ficha, portadas y baldas; el reproductor, el lector y las notas seguían con una rueda | `components/atoms/Esqueleto.tsx` |
| Saludo según la hora | **Ya existía** («Buenos días / tardes / noches») | `screens/biblioteca/BibliotecaScreen.tsx` |
| «Continuar donde ibas» | **Ya existía**: «Leyendo» manda en la entrada (atril) y el mini reproductor | `components/estanteria/Atril.tsx`, `MiniReproductor.tsx` |
| Temporizador de sueño | **Ya existía**: 5–60 min, «al final del capítulo», no cuenta en pausa, fundido de 10 s. **Faltaba**: la pantalla prometía el fundido también en el iPhone, donde no ocurre | `utils/motorAudio.ts`, `ReproductorScreen.tsx` |
| Retroceso al reanudar | **Ya existía** solo tras más de 5 min (una frase atrás); una pausa de 2 min retomaba a mitad de palabra | `utils/motorAudio.ts` |
| Onda y halo de la voz | **Ya existían** (de la envolvente precalculada, sin Web Audio por iOS) | `components/reproductor/ControlesVoz.tsx` |
| Rachas y minutos por día | **Ya existían** (30 días, racha actual y mejor) | `screens/estadisticas/EstadisticasScreen.tsx`, contrato C4 |
| Meta anual, libros del año, resumen del año | **No existían** | — |
| Color de la portada | **No existía** (la sala tiene la luz de lámpara fija) | — |
| Hápticos | Dos `navigator.vibrate` sueltos (botón y libro del estante) | `Button.tsx`, `LibroEnEstante.web.tsx` |
| Modo oscuro / sepia | **Ya existían**: noche/día/sistema y papeles marfil, pergamino y noche | `ThemeContext.tsx`, `PreferenciasContext.tsx` |
| Estados vacíos | **Ya existían** con icono y texto propio | `components/molecules/EmptyState.tsx` |
| Sonidos de papel y madera | **Ya existían** (WebAudio sintetizado, nunca por el `<audio>` de la voz) | `utils/sonidos.ts` |

---

## 3. Lo implementado (y por qué)

Cada punto tiene sus pruebas (en español, junto al código). Todo respeta «Reducir movimiento».

1. **La meta del año** (Tus lecturas). Anillo de latón que se llena con los libros terminados este año, el ritmo
   («Vas al día», «Vas 2 libros por delante», «Te falta 1 libro para ir al día», «¡Meta cumplida! Lo que venga es de
   regalo») y la meta con − / + (12 por defecto: uno al mes; 1..365). Al cumplirla, confeti y doble golpecito **una vez
   por año y dispositivo**. *Por qué:* es lo que más motiva en Apple Books, Literal y StoryGraph, y se calcula con lo
   que ya hay. `logica/metaAnual.ts`, `utils/metaGuardada.ts`, `screens/estadisticas/MetaDelAnio.tsx`.
2. **«Tu año hasta hoy»** (resumen anual tipo Wrapped, sin salir de casa): libros terminados, tiempo leyendo y
   escuchando, días con lectura, mejor racha del año, mes más lector y el libro que más te acompañó. Las tarjetas llegan
   una tras otra. `screens/estadisticas/TuAnio.tsx`.
   **Dónde se ve:** solo dentro de «Tus lecturas» (icono de barras o menú de la entrada). Decisión del dueño: le gusta,
   pero como sala a la que se entra queriendo; **nada de esto sale en la pantalla de entrada**.
   **Y lo que has leído, y cuándo** (al final de «Tus lecturas»): los libros de «Leídos» agrupados por mes
   («marzo de 2026 · 2») con su día de fin, del último al primero; se ven los meses de este año y los anteriores con
   «Ver los años anteriores». Cada libro abre su ficha. Reutiliza la consulta de la pestaña «Leídos» (`orden:
   TERMINADO`) y la misma lectura de la fecha de fin que la meta (`fechaDeFin`, `agruparPorMes`); la lista sirve a la
   vez para contar la meta. `screens/estadisticas/LoLeido.tsx`.
3. **Cifras que cuentan** hasta su valor (0,8 s, frenando al final) en las estadísticas; el lector de pantalla lee el
   valor final. `components/atoms/CifraViva.tsx`.
4. **Sello «¡Tu mejor racha!»** con un destello cuando la racha de hoy (≥ 3 días) iguala o bate la mejor.
5. **El color de la portada en el reproductor**: el color representativo de la tapa (píxeles con color pesan más; casi
   blancos y casi negros fuera; luminosidad acotada) se funde detrás de la portada con la luz de la lámpara. El texto
   nunca va sobre ese color: el contraste no cambia. `utils/colorPortada.ts`.
6. **Celebración al terminar el libro escuchándolo** (faltaba: solo se celebraba leyendo). Si el iPhone está bloqueado
   al acabar, el confeti espera a que se vuelva a ver la página (`cuandoSeVea`).
7. **El temporizador ya no promete el fundido en el iPhone**, donde el volumen es de solo lectura (se detecta una
   vez): allí dice «Se apaga en 4:00.» en vez de «(con un fundido de 10 s)». `estadoVoz.hayFundido/textoTemporizador`.
8. **Retroceso al reanudar por tramos** (idea de BookPlayer, por frases, que es la unidad de la voz): hasta 1 min, nada;
   hasta 5 min, al principio de la frase cortada; más, la frase anterior (lo de antes). `retrocesoAlReanudar`.
9. **Esqueletos en el reproductor, el lector y las notas** en vez de la rueda (variantes `reproductor`, `pagina`, `lista`).
10. **Transición suave de noche a día** con la View Transitions API (fundido de 450 ms; sin la API o con reducir
    movimiento, al instante). `utils/transicionVista.ts` + `ThemeContext.setModo`.
11. **Hápticos en un solo sitio** (`utils/haptico.ts`): ▶/⏸, el temporizador, terminar un libro y la meta; los dos
    `vibrate` sueltos que había pasan por aquí. Nunca vibra con la página oculta. En el iPhone no hay vibración web.

### Datos y contratos
- **Ninguna ruta nueva ni migración.** Se usan:
  - `GET /v1/sesiones/resumen?desde=AAAA-01-01&hasta=hoy` (C4) para el año: depende del tope de **366 días** de
    `SesionServiceImpl.DIAS_MAXIMOS`. Si el servidor bajara ese tope, «Tu año» dejaría de verse (la pantalla sigue).
  - `POST /v1/libros/all` con `pestana: LEIDOS`, `orden: TERMINADO` (0.5.2), `size: 200`, todas las páginas (como
    mucho 10), con `titulo`, `autores` y `fechaFin`: cuenta la meta y pinta «Lo que has leído».
    Un «Ya lo leí» con fecha a mano llega como las 00:00 UTC del día elegido (C11) y cuenta en ese día; un fin real se
    mira en la hora de la casa (America/Bogota).
- **En el dispositivo** (AsyncStorage, como las preferencias): `@biblioteca_ah_meta_anual` (la meta, 1..365) y
  `@biblioteca_ah_meta_celebrada_<año>` (`'1'` si ya se celebró).

---

## 4. Lo descartado (y por qué)

| Idea | Por qué no (ahora) |
|---|---|
| Fundido real del temporizador en el iPhone con Web Audio (`GainNode`) | Pasar la voz por Web Audio calla el audio en segundo plano en iOS (decisión del contrato C7 y de `ControlesVoz`). Se prefirió decir la verdad en pantalla |
| «Agitar para alargar» el temporizador (Audible, BookPlayer) | `DeviceMotionEvent` en iOS pide permiso con un toque y no llega con la pantalla bloqueada, justo cuando importa |
| View Transitions entre pantallas (portada que se expande al abrir) | El vuelo FLIP de `utils/vuelo.ts` ya lo hace con más soporte; mezclar ambas con react-navigation daría dobles animaciones |
| Botón «+5 min» en el temporizador (alargar sin empezar de nuevo) | El dueño no lo quiere (se hizo y se quitó en la misma rama) |
| Pull-to-refresh en la biblioteca | La pantalla es de la rama paralela (filtros y subida), y el CSS global fija `overscroll-behavior-y: none`: el gesto chocaría con esa decisión |
| Deslizar en la biblioteca y en los filtros | Misma razón: zona de la rama paralela |
| Meta diaria de minutos (Apple Books) | La racha ya cubre el hábito diario; una segunda meta satura la pantalla (preferencia del dueño: vivo pero práctico) |
| Guardar la meta en el servidor | Necesitaría tabla, migración y contrato para un número; con dos usuarios basta el dispositivo. Si se quiere entre dispositivos, es una columna aditiva en preferencias del usuario |
| Compartir el resumen del año como imagen | Sería contenido social (directriz 1.2 de Apple si un día se publica) y no lo pidió nadie |
| Librerías de animación (Lottie, Framer Motion, canvas-confetti) | CSS y Web Animations API bastan; cero bytes de más |

---

## 5. Cómo se validó
- `npx tsc --noEmit`, `npm run lint`, `npm run formato:revisar` y `npx jest` en verde.
- Pruebas nuevas: `logica/__tests__/metaAnual.test.ts`, `utils/__tests__/magiaUi.test.ts`,
  `screens/__tests__/MagiaReproductor.test.tsx`, y casos nuevos en `screens/__tests__/Estadisticas.test.tsx` y
  `utils/__tests__/motorAudio040.test.ts`.
- Las pruebas transversales de accesibilidad (objetivos de 44 px, nombres accesibles, contraste, tamaño mínimo de
  letra) siguen en verde con los componentes nuevos.
- Pendiente del dueño: mirarlo en el iPhone y en Android (la vibración solo existe en Android).
