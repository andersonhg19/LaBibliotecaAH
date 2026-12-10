# Plan: apps para iPhone/Android y operación del servidor casero

Fecha de la investigación: 10 de diciembre de 2026. Fuentes oficiales siempre que fue posible; donde solo había fuentes de terceros o foros, se marca **[sin confirmar]**. Los precios cambian seguido: revisa el enlace antes de pagar.

---

## Parte A: generar las apps para iPhone (y Android)

### A.0 Resumen

| Qué quieres | ¿Gratis? | Cómo |
|---|---|---|
| Instalar Oh Churus / Biblioteca AH en **tu propio** iPhone | Sí | Mac + Xcode + Apple ID gratis ("Personal Team"). La firma caduca a los **7 días** y hay que reinstalar |
| Instalarla en el iPhone de otra persona de la familia | Más o menos | Solo si su iPhone está conectado a **tu** Mac y cabe en tu límite de 3 dispositivos, y también caduca a los 7 días |
| TestFlight, App Store, push remotas, ad hoc, firma de 1 año | No | Apple Developer Program, US$99/año |
| Android en tu teléfono o en el de la familia (APK) | Sí | `eas build --local -p android` o Gradle, y se instala el APK directo |
| Android en Google Play | US$25 una sola vez | Cuenta personal nueva: prueba cerrada con 12 testers durante 14 días |

Antes de compilar nada, ten en cuenta que Oh Churus se usa sobre todo como web en el celular. Si lo que buscas es "tener el ícono en el iPhone", la PWA ("Añadir a pantalla de inicio") sigue siendo gratis y no caduca. La app nativa tiene sentido cuando necesitas algo que la web no da.

### A.1 Qué se puede hacer GRATIS con un Apple ID (sin pagar el programa)

Según Apple ([Choosing a Membership](https://developer.apple.com/support/compare-memberships)):

- Con un Apple ID normal, Xcode crea un **Personal Team** que sirve para instalar y probar apps en **tus propios dispositivos** ([Apple](https://developer.apple.com/support/compare-memberships)).
- Límites: **hasta 10 App IDs y 3 dispositivos**, y **hasta 3 apps instaladas por dispositivo**. Los perfiles de aprovisionamiento **caducan 7 días** después de emitidos. Cuando caducan, la app deja de abrir y hay que recompilar y reinstalar ([Apple](https://developer.apple.com/support/compare-memberships), [versión TW](https://developer.apple.com/tw/support/compare-memberships/)).
- **No hay distribución**: con la cuenta gratis no se puede usar TestFlight, App Store ni ad hoc ([Apple, Supported capabilities: "can't distribute apps"](https://developer.apple.com/help/account/reference/supported-capabilities-ios); [Expo, nov-2026](https://expo.dev/blog/apple-developer-program-explained-free-vs-paid)).
- **Capabilities** (según el blog de Expo de noviembre de 2026, [fuente](https://expo.dev/blog/apple-developer-program-explained-free-vs-paid)):
  - **Funcionan gratis**: App Groups, **Background Modes**, HealthKit, HomeKit, Keychain Sharing, Maps y **notificaciones locales**.
  - **No funcionan gratis**: **push remotas (APNs)**, compras dentro de la app, Sign in with Apple, NFC, iCloud, Apple Pay y **Associated Domains** (universal links). Xcode no logra firmar un build que las pida.
- **Audio en segundo plano (Biblioteca AH)**: Background Modes aparece en la lista de lo que funciona gratis ([Expo](https://expo.dev/blog/apple-developer-program-explained-free-vs-paid)), y un desarrollador en el foro de Apple dice que tiene *background audio* funcionando con Personal Team y firma automática ([foro Apple 791606](https://developer.apple.com/forums/thread/791606)). Ninguna página oficial de Apple lo confirma para la cuenta gratis. **[sin confirmar oficialmente]**: pruébalo en tu iPhone en el primer build. Cómo se activa: Signing & Capabilities → + Capability → Background Modes → *Audio, AirPlay, and Picture in Picture* ([Apple docs](https://developer.apple.com/documentation/xcode/configuring-background-execution-modes)).

### A.2 ¿Mi Mac sirve? Versiones de Xcode y macOS

- **Requisito vigente de Apple**: desde el **28 de abril de 2026**, todo lo que se sube a App Store Connect tiene que compilarse con **Xcode 26 o posterior y el SDK de iOS 26** ([Apple, SDK minimum requirements](https://developer.apple.com/news/upcoming-requirements/)). Además, desde el 9 de septiembre de 2026 las apps tienen que apuntar a **iOS 13 o superior** ([misma fuente](https://developer.apple.com/news/upcoming-requirements/)). Esto solo aplica para subir a la tienda. Para instalar en tu propio iPhone basta con un Xcode que soporte la versión de iOS del teléfono.
- **macOS que pide cada Xcode** ([Apple, Xcode support](https://developer.apple.com/support/xcode/)):

| Xcode | macOS mínimo | SDK iOS |
|---|---|---|
| 26.0 a 26.3 | macOS Sequoia 15.6 | 26.0 a 26.2 |
| 26.4.1 a 26.6 | macOS Tahoe 26.2 | 26.4 a 26.5 |
| 27.0 a 27.2 (actual estable) | macOS **Tahoe 26.6** | 27.x |

- **Qué piden las herramientas de tus apps**:
  - **Capacitor 9** (la versión actual de la documentación) exige **Xcode 27** e **iOS 16+**. Capacitor 8 funcionaba con Xcode 26 e iOS 15+ ([Capacitor iOS](https://capacitorjs.com/docs/ios), [guía de actualización a 9](https://capacitorjs.com/docs/next/updating/9-0)).
  - **Expo SDK 58** (15-oct-2026, React Native 0.88) está hecho para iOS 27 y su flujo de simulador depende del Device Hub de Xcode 27 ([changelog SDK 58](https://expo.dev/changelog/sdk-58)). Pide Node 22.13+, 24.3+ o 26+.
  - En la práctica: si tu Mac corre **macOS Tahoe 26.6+** puedes usar todo lo actual. Con Sequoia 15.6 te quedas en Xcode 26.3, que sirve para Expo SDK 54 a 57 y Capacitor 8 y todavía cumple el requisito de subida de Apple. **[sin confirmar]**: Apple suele subir el requisito a Xcode 27 alrededor de abril de 2027, pero a hoy no hay anuncio en la [página de requisitos](https://developer.apple.com/news/upcoming-requirements/).
- **Macs compatibles con Tahoe**: todos los Apple silicon (M1 en adelante), más unos pocos Intel: MacBook Pro 16" 2019, MacBook Pro 13" 2020 con 4 puertos Thunderbolt, iMac 2020, Mac Pro 2019 ([Apple 122867](https://support.apple.com/es-lamr/122867), [MacRumors](https://www.macrumors.com/2025/06/09/macos-tahoe-compatible-macs/)).

**Comandos para verificar tu Mac** (pégalos en Terminal):

```bash
sw_vers                      # versión de macOS (necesitas >= 26.6 para Xcode 27)
uname -m                     # arm64 = Apple silicon; x86_64 = Intel
system_profiler SPHardwareDataType | grep -E "Model Name|Model Identifier|Chip|Processor|Memory"
df -h /                      # espacio libre (Xcode + simuladores ocupan ~40-60 GB)
xcodebuild -version 2>/dev/null || echo "Xcode no instalado"
```

### A.3 Preparar el Mac una sola vez

```bash
# 1) Xcode: instálalo desde la App Store (o developer.apple.com/download). Luego:
sudo xcode-select -s /Applications/Xcode.app/Contents/Developer
sudo xcodebuild -license accept
xcodebuild -runFirstLaunch
xcodebuild -downloadPlatform iOS        # baja el runtime/SDK de iOS

# 2) Homebrew + herramientas
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
brew install node@24 watchman cocoapods fastlane git
echo 'export PATH="/opt/homebrew/opt/node@24/bin:$PATH"' >> ~/.zshrc && source ~/.zshrc
node -v && pod --version

# 3) (Para Android en el Mac) JDK 17 y Android Studio
brew install --cask zulu@17 android-studio
```

Después, en Xcode → Settings → Accounts → "+" → agrega tu Apple ID. Eso crea el *Personal Team*.

En el iPhone: Ajustes → Privacidad y seguridad → **Modo de desarrollador** → activar y reiniciar (aparece después de conectarlo al Mac la primera vez). La primera vez que abras la app: Ajustes → General → VPN y gestión de dispositivos → confiar en tu Apple ID.

### A.4 Oh Churus (Expo) en tu iPhone: las rutas

> No tocar el repo de producción desde aquí. Haz esto en una rama o un clon de trabajo; `prebuild` genera las carpetas `ios/` y `android/`. Si el proyecto usa *Continuous Native Generation*, esas carpetas van en `.gitignore`.

**Ruta 1: compilar en local con Xcode (gratis, la recomendada para empezar)** ([Expo, local app development](https://docs.expo.dev/guides/local-app-development/))

```bash
cd ~/code/oh-churus/frontend
npm ci
npx expo prebuild -p ios --clean          # genera ios/ a partir de app.config.js
open ios/*.xcworkspace                     # en Xcode: target > Signing & Capabilities >
                                           # Team = "Tu Nombre (Personal Team)", bundle id único
# conecta el iPhone por cable (luego puedes habilitar Wi-Fi en Xcode > Devices)
npx expo run:ios --device                  # debug con Metro
npx expo run:ios --device --configuration Release   # versión "standalone", sin Metro
```

- El build de *Release* trae el JavaScript empaquetado y funciona sin el Mac encendido, pero **caduca a los 7 días**. Para renovarlo, conecta el iPhone y repite el último comando.
- Expo advierte que esos builds "no se pueden enviar a las tiendas" ([Expo](https://docs.expo.dev/guides/local-app-development/)).
- Si `app.config.js` pide capabilities de pago (push, Associated Domains, Sign in with Apple), la firma con Personal Team falla. Quítalas para el build personal, por ejemplo con una variable `APP_VARIANT=personal` en `app.config.js`.

**Ruta 2: `eas build --local` en el Mac (sin cola y sin gastar créditos de la nube)** ([Expo, local builds](https://docs.expo.dev/build-reference/local-builds/))

```bash
npm i -g eas-cli
eas login                                  # sí requiere cuenta Expo (gratis)
eas build --local -p ios --profile development   # o un perfil "preview"
# el .ipa queda en el directorio actual (o en $EAS_LOCAL_BUILD_ARTIFACTS_DIR)
```

- Corre los mismos pasos que los servidores de Expo, pero en tu máquina. Solo contacta a Expo para validar el proyecto y, si usas credenciales administradas, para descargarlas ([Expo](https://docs.expo.dev/build-reference/local-builds/)).
- Limitaciones: una sola plataforma por build, sin caché, ignora las versiones fijadas en `eas.json` (node, cocoapods, etc.) ([Expo](https://docs.expo.dev/build-reference/local-builds/)).
- Ojo con iOS: para firmar un `.ipa` instalable, EAS normalmente pide credenciales del programa de pago. Con cuenta gratis, la Ruta 1 (Xcode) es la que funciona de verdad. **[sin confirmar]**: no encontré documentación oficial sobre `eas build --local` con Personal Team.

**Ruta 3: EAS Build en la nube**

- Plan Free: **15 builds Android y 15 iOS**, con prioridad baja (cola) ([expo.dev/pricing](https://expo.dev/pricing)). El cupo se reinicia el día 1 de cada mes y no se cobran excedentes ([Expo billing FAQ](https://docs.expo.dev/billing/faq/)). Starter cuesta US$19/mes ([pricing](https://expo.dev/pricing)).
- Para iOS en dispositivo **sí exige el programa de pago**, porque la firma en la nube necesita certificados de distribución ([Expo, nov-2026](https://expo.dev/blog/apple-developer-program-explained-free-vs-paid)).

**Ruta 4: Expo Go y development builds**

- **Expo Go** (App Store) solo corre proyectos con su mismo SDK y únicamente módulos incluidos en Expo Go. Es útil para desarrollo rápido y no sirve como "la app instalada".
- **Development build** = tu propio "Expo Go" con tus módulos nativos (`npx expo run:ios --device` o `eas build --profile development`). Con cuenta gratis también caduca a los 7 días ([Expo](https://expo.dev/blog/apple-developer-program-explained-free-vs-paid)).

### A.5 La Biblioteca AH (PWA React/TS) con Capacitor

([Capacitor iOS](https://capacitorjs.com/docs/ios), [environment setup](https://capacitorjs.com/docs/getting-started/environment-setup))

```bash
cd ~/code/LaBibliotecaAH/frontend         # donde está package.json de la PWA
npm i @capacitor/core @capacitor/ios @capacitor/android
npm i -D @capacitor/cli
npx cap init "La Biblioteca AH" com.tudominio.bibliotecaah --web-dir dist   # dist o build según Vite/CRA
npm run build
npx cap add ios
npx cap sync ios                          # copia el build web + plugins nativos
npx cap open ios                          # abre Xcode
# Xcode: target App > Signing & Capabilities > Team = Personal Team; bundle id único
#        + Capability > Background Modes > "Audio, AirPlay, and Picture in Picture"
# Selecciona tu iPhone y Run (Cmd+R)
```

- Capacitor 9 exige Xcode 27 (macOS Tahoe 26.6+) e iOS 16+. Si tu Mac no llega, fija Capacitor 8: `npm i @capacitor/core@8 @capacitor/ios@8 @capacitor/cli@8` ([guía 9.0](https://capacitorjs.com/docs/next/updating/9-0)).
- Audio en segundo plano dentro de WKWebView: con el Background Mode de audio el `<audio>` HTML5 suele seguir sonando con la pantalla bloqueada. Para controles en la pantalla de bloqueo hace falta un plugin de Now Playing/Media Session. **[sin confirmar]**: pruébalo en el dispositivo.
- La URL del backend tiene que ser HTTPS alcanzable desde el iPhone (por ejemplo `https://algo.ts.net` por Tailscale o el dominio público). Revisa CORS para el origen `capacitor://localhost`.

### A.6 Lo que exige pagar los US$99/año

Apple Developer Program, US$99 al año ([Apple programs](https://developer.apple.com/programs/)). Te da:

- **App Store** y **TestFlight** (hasta 10.000 testers externos).
- **Ad hoc / distribución interna** (hasta 100 iPhones por año por tipo de dispositivo).
- **Push remotas (APNs)**, Sign in with Apple, IAP, iCloud y Associated Domains.
- Perfiles de desarrollo que duran **hasta 1 año** en vez de 7 días.
- Firma en la nube con EAS.

Fuentes: [Expo](https://expo.dev/blog/apple-developer-program-explained-free-vs-paid), [Apple](https://developer.apple.com/support/compare-memberships).

**Exención de tarifa** ([Apple fee waiver](https://developer.apple.com/support/fee-waiver)):

- Aplica solo a **personas jurídicas**: ONG reconocidas, **instituciones educativas acreditadas** u **organismos de gobierno**.
- **Excluye a personas naturales, independientes y empresas de una sola persona.**
- Las apps no pueden venderse (no puedes firmar el Paid Applications Agreement) y hay que reconfirmar la elegibilidad en cada renovación.
- Apple no publica la lista de países. Para saber si aplica en Colombia hay que solicitarlo ([misma página](https://developer.apple.com/support/fee-waiver)).
- En la práctica, el dueño como persona no califica. La única vía sería que la **universidad** inscriba la app bajo su propia cuenta de organización, y entonces la app sería de la universidad.

**Programas para estudiantes**: no hay membresía gratis individual para estudiantes. Lo que existe es la cuenta gratis, el Swift Student Challenge y el programa de la institución. **[sin confirmar]**: no encontré un programa vigente de membresía estudiantil gratuita en las páginas oficiales.

**AltStore / SideStore (renovar los 7 días sin cable)**:

- Re-firman la app con tu Apple ID gratis y la renuevan desde el teléfono. SideStore necesita la VPN local **LocalDevVPN** activa al instalar o renovar ([SideStore GitHub](https://github.com/SideStore/SideStore)).
- Mantienen el límite de **3 apps activas**, y la propia herramienta ocupa uno de esos lugares ([guías comunitarias](https://kitsah.bearblog.dev/how-to-setup-livecontainer-sidestore-with-automatic-refreshing/)).
- Riesgos:
  - Le das tu Apple ID (o un token) a software de terceros. Usa un **Apple ID secundario**.
  - Se rompen con actualizaciones de iOS.
  - Si la renovación falla, la app no abre.
  - Va en contra del espíritu de la cuenta gratis. Apple puede cambiar las reglas.
- Recomendación: no lo uses para la app de finanzas de la familia. Si los 7 días molestan, paga los US$99 o quédate con la PWA.

### A.7 Android (gratis hasta publicar)

```bash
# Expo (Oh Churus): APK local, sin cola ni créditos
eas build --local -p android --profile preview     # perfil con "android": {"buildType": "apk"}
# o sin EAS:
npx expo prebuild -p android --clean
cd android && ./gradlew assembleRelease            # APK en app/build/outputs/apk/release/
# Capacitor (Biblioteca AH):
npx cap add android && npx cap sync android && npx cap open android   # Build > Generate Signed APK
```

- `eas build --local` funciona en macOS/Linux y requiere el Android SDK, el NDK y JDK ([Expo](https://docs.expo.dev/build-reference/local-builds/)).
- **Google Play**: registro de **US$25, pago único** ([Google](https://support.google.com/googleplay/android-developer/answer/6112435?hl=en)). Las cuentas **personales creadas después del 13-nov-2023** tienen que pasar una **prueba cerrada con al menos 12 testers inscritos durante 14 días seguidos** antes de pedir acceso a producción ([Google](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en)).
- **Verificación de desarrolladores Android**: desde el **30-sep-2026**, en Brasil, Indonesia, Singapur y Tailandia los dispositivos certificados solo instalan apps de desarrolladores verificados. **En 2027 se extiende a todo el mundo**, Colombia incluida. Las apps sin registrar se pueden seguir instalando por ADB o con un "flujo avanzado". Google anunció cuentas de **distribución limitada para estudiantes y aficionados** ([Android Developers Blog, mar-2026](https://android-developers.googleblog.com/2026/03/android-developer-verification-rolling-out-to-all-developers.html), [Google](https://support.google.com/android-developer-console/answer/16561738)). Conviene verificar la identidad del dueño durante 2027 aunque no publique en Play.

---

## Parte B: operación del PC casero (Docker Compose + Postgres + Tailscale)

> Recordatorio del dueño: en La Biblioteca AH **nunca se respaldan ni copian los libros ni audiolibros, solo las bases de datos**. Oh Churus tiene datos financieros reales, así que el cifrado no es opcional.

### B.1 Respaldos 3-2-1, cifrados y fuera de casa

3 copias, en 2 medios distintos, 1 fuera de casa. Propuesta concreta:

1. **Copia 1 (producción)**: el volumen de Postgres.
2. **Copia 2 (local)**: `pg_dump -Fc` diario de cada base a un disco distinto del sistema (USB/HDD).
3. **Copia 3 (fuera de casa, cifrada)**: **restic** (cifra del lado del cliente, deduplica, guarda instantáneas) hacia **Backblaze B2**.

- B2 cuesta **US$6,95 por TB al mes**, con los **primeros 10 GB gratis** y egreso gratis hasta 3 veces lo almacenado ([Backblaze pricing](https://www.backblaze.com/cloud-storage/pricing)). Unos dumps de pocos cientos de MB salen **gratis o en centavos**.
- Alternativa: **rclone** hacia Google Drive (15 GB gratis de la cuenta Google). Restic puede usar rclone como backend ([restic docs](https://restic.readthedocs.io/en/stable/030_preparing_a_new_repo.html)). Borg también sirve, pero necesita un servidor con borg (BorgBase, Hetzner Storage Box).

```bash
# /opt/backup/backup.sh (ejecutar con cron/systemd timer, p. ej. 03:00)
set -euo pipefail
export RESTIC_REPOSITORY="s3:s3.us-west-004.backblazeb2.com/NOMBRE-BUCKET"   # endpoint de tu bucket
export AWS_ACCESS_KEY_ID="keyID-de-B2-solo-ese-bucket"
export AWS_SECRET_ACCESS_KEY="applicationKey"
export RESTIC_PASSWORD_FILE=/root/.restic-pass        # guárdala TAMBIÉN fuera del servidor (gestor de claves)
D=/srv/backups/$(date +%F); mkdir -p "$D"
docker compose -f /srv/ohchurus/docker-compose.yml exec -T postgres pg_dumpall -U postgres | gzip > "$D/ohchurus.sql.gz"
docker compose -f /srv/biblioteca/docker-compose.yml exec -T db pg_dump -U app -Fc biblioteca > "$D/biblioteca.dump"
restic backup /srv/backups --tag nightly
restic forget --keep-daily 7 --keep-weekly 4 --keep-monthly 12 --prune
find /srv/backups -maxdepth 1 -mtime +14 -exec rm -rf {} +
curl -fsS -m 10 --retry 3 https://hc-ping.com/TU-UUID > /dev/null   # avisa a healthchecks.io que corrió
```

- Usa una *application key* de B2 restringida a ese bucket. Si quieres protección contra ransomware, activa *Object Lock* o define una política de retención en el bucket.
- **Prueba de restauración (mensual, en el calendario)**:

```bash
restic snapshots && restic check --read-data-subset=5%
restic restore latest --target /tmp/restore-test
docker run --rm -d --name pgtest -e POSTGRES_PASSWORD=x postgres:16
gunzip -c /tmp/restore-test/srv/backups/*/ohchurus.sql.gz | docker exec -i pgtest psql -U postgres
docker exec pgtest psql -U postgres -c "select count(*) from <tabla_clave>;"   # compara con producción
docker rm -f pgtest && rm -rf /tmp/restore-test
```

  Un respaldo que nunca se ha restaurado no cuenta como respaldo. Anota la fecha y el resultado de cada prueba.

### B.2 Monitoreo de disponibilidad

- **healthchecks.io** (modelo *dead man's switch* para cron y respaldos). El plan Hobbyist es **gratis con 20 checks** ([healthchecks.io/pricing](https://healthchecks.io/pricing)). Es open source y autoalojable.
- **Uptime Kuma** (autoalojado, revisa HTTP/TCP/keyword y manda notificaciones a ntfy o Telegram) ([GitHub](https://github.com/louislam/uptime-kuma)). Clave: **no lo pongas solo en el mismo PC**, porque si se cae la casa se cae también el monitor. Opciones: un VPS de 1 GB, Oracle Always Free AMD Micro (gratis) o un monitor externo gratis.
- Revisa `/actuator/health` de los servicios Spring a través del gateway público y la página web del frontend.

### B.3 Errores y crash reporting

- **Sentry Developer**: **gratis, 1 usuario, 5.000 errores al mes** ([sentry.io/pricing](https://sentry.io/pricing/); cifra confirmada en [Last9](https://last9.io/blog/sentry-pricing/)). Tiene SDK para Spring Boot, React Native/Expo y React. Es lo más fácil.
- **GlitchTip**: compatible con los SDK de Sentry, open source y autoalojable con Docker (Postgres + Redis) ([glitchtip.com](https://glitchtip.com/)). Úsalo si no quieres que los datos salgan de casa.
- En los dos casos: **filtra PII y montos** (`beforeSend` / `send_default_pii=false`). Son datos financieros de la familia.

### B.4 Logs

- Mínimo viable: driver `json-file` de Docker con rotación (`max-size: "10m"`, `max-file: "5"`) en cada servicio del compose, para que no se llene el disco.
- Si quieres buscar en los logs: **Dozzle** (visor web liviano) o Loki + Grafana (más pesado). Para dos apps familiares basta con Dozzle detrás de Tailscale.

### B.5 Alertas al celular

- **ntfy**: push por HTTP (`curl -d "Backup falló" ntfy.sh/tu-topic-largo-y-secreto`). El servidor público ntfy.sh es gratis, y también se puede autoalojar ([docs](https://docs.ntfy.sh/)). Usa un topic difícil de adivinar o tu propia instancia con autenticación.
- **Telegram bot**: gratis y viene integrado en Uptime Kuma, healthchecks.io y GlitchTip.

### B.6 Actualizar imágenes

- Fija versiones (`postgres:16.6`, no `latest`).
- **Renovate** o **Dependabot** en GitHub para que propongan PRs de actualización.
- **Diun** o el modo *monitor-only* de Watchtower para que te avisen de imágenes nuevas sin actualizar solas.
- Nunca actualices Postgres de versión mayor automáticamente, porque requiere `pg_upgrade` o dump/restore.
- Rutina mensual: `docker compose pull && docker compose up -d`, justo **después** de un respaldo verificado.

### B.7 Staging / entorno de pruebas

- Un segundo proyecto de compose en el mismo PC (`docker compose -p ohchurus-staging --env-file .env.staging up -d`) con su propia base y puertos, accesible solo por Tailscale.
- Llénalo con **datos sintéticos**, o con una restauración anonimizada si la necesitas. Esto también sirve como prueba mensual de restauración.
- Flujo: PR → CI verde → desplegar en staging → probar en el celular → producción.

### B.8 Exponer al público con seguridad

| Opción | Costo | Pros | Contras |
|---|---|---|---|
| **Seguir solo con Tailscale** (actual) | US$0 | Nada expuesto a Internet | Cada persona necesita la app de Tailscale |
| **Tailscale Funnel** | US$0 | Pocos pasos, HTTPS en `*.ts.net` | Sin dominio propio y con límites de ancho de banda |
| **Cloudflare Tunnel** | US$0 (más el dominio) | No abre puertos del router, oculta la IP de la casa, HTTPS y WAF incluidos | Cloudflare descifra el tráfico. **Prohíbe servir video o una proporción grande de archivos pesados en planes gratis** ([Cloudflare](https://developers.cloudflare.com/fundamentals/reference/policies-compliances/delivering-videos-with-cloudflare/)), lo que es delicado para los audiolibros. Se cita un tope de 100 MB por request **[sin confirmar]** |
| **VPS barato** (proxy inverso o mover todo) | €5-6/mes | No depende de la luz ni del internet de la casa, IP pública fija | Hay que administrarlo y endurecerlo |

- **Dominio**: unos US$10-15 al año (.com). Cloudflare Registrar lo vende a precio de costo.
- **HTTPS**: Caddy (certificados automáticos) o Traefik. Si usas Cloudflare Tunnel, el TLS lo pone Cloudflare.
- **Endurecimiento**: solo el gateway queda expuesto. Postgres, Eureka y los paneles van solo por Tailscale. Limita las peticiones de login (rate-limit) y activa *fail2ban*/CrowdSec si hay un VPS.

**VPS y precios**:

- **Hetzner**: subió precios dos veces en 2026. Desde el 15-jun-2026, **CX23 (2 vCPU x86, 4 GB) cuesta €5,49** y **CAX11 (2 vCPU ARM, 4 GB) €5,99** al mes, más unos €0,50 por la IPv4, sin IVA ([Hetzner price adjustment](https://docs.hetzner.com/general/infrastructure-and-availability/price-adjustment/); tabla en [Northflank](https://northflank.com/blog/hetzner-cloud-server-price-increases)). Ha habido avisos de **disponibilidad limitada** de instancias desde junio de 2026 **[verificar]**.
- **Oracle Always Free**: hoy da **2 OCPU Ampere A1 y 12 GB** (antes eran 4 y 24) más 2 AMD Micro de 1 GB ([Oracle docs](https://docs.oracle.com/en-us/iaas/Content/FreeTier/resourceref.htm)). Si la instancia queda ociosa 7 días (CPU p95, red y RAM por debajo del 20%), **Oracle puede recuperarla** ([Oracle](https://docs.oracle.com/en-us/iaas/Content/FreeTier/resourceref.htm)). En 2026 recortó límites sin anunciarlo y deshabilitó instancias ([InfoQ, jul-2026](https://infoq.com/news/2026/07/oracle-cloud-free-tier-limits/)). Sirve como monitor externo o laboratorio. **No lo uses como producción** de una app financiera.

### B.9 SMTP transaccional (recuperar clave, verificar correo)

| Servicio | Gratis | Nota |
|---|---|---|
| **Brevo** | **300 correos/día**, transaccional incluido ([Brevo help](https://help.brevo.com/hc/en-us/articles/208580669)) | Tiene SMTP relay. Agrega su marca en los correos de marketing |
| **Resend** | **100/día y 3.000/mes**, 3 dominios ([Resend limits](https://resend.com/docs/knowledge-base/resend-sending-limits), [pricing](https://resend.com/pricing)) | Buena API y también SMTP |
| **Amazon SES** | **US$0,10 por cada 1.000** ([AWS](https://aws.amazon.com/ses/pricing/)) | El free tier clásico de 3.000/mes por 12 meses **dejó de ofrecerse a cuentas nuevas en jul-2026** según terceros **[sin confirmar]**. En jul-2026 llegaron planes nuevos ([AWS](https://aws.amazon.com/about-aws/whats-new/2026/07/amazon-ses-pricing-plans/)). Sale de *sandbox* solo con aprobación |

Para cualquiera de los tres necesitas **dominio propio** con SPF, DKIM y DMARC configurados.

---

## Camino recomendado (concreto) y costo mensual

**Fase 1, ya (≈ US$1 al mes):**

1. iPhone: Xcode + Personal Team para **tu** iPhone, renovando cada 7 días. Para el resto de la familia, seguir con la **PWA**. Android: APK local gratis.
2. Respaldos: restic → B2 con dumps diarios solo de las bases (≈ US$0, dentro de los 10 GB gratis) y una prueba de restauración mensual.
3. Monitoreo: healthchecks.io para los respaldos y Uptime Kuma en una Oracle AMD Micro gratis, ambos con alertas por **ntfy** o Telegram.
4. Errores: Sentry Developer gratis, con PII filtrada.
5. Logs con rotación en Docker, Dozzle por Tailscale, Renovate y staging en el mismo PC.
6. Sigue con Tailscale, sin exponer nada.

**Fase 2, cuando haga falta acceso público (≈ US$1-2 al mes):**

- Compra un dominio (≈ US$12/año ≈ US$1/mes).
- **Cloudflare Tunnel** para Oh Churus, que es API y web liviana.
- Brevo gratis para los correos de recuperación de clave.
- La Biblioteca AH se queda por Tailscale, porque el audio en Cloudflare gratis es riesgoso.

**Fase 3, si se vuelve "producción pública seria" (≈ US$9-10 al mes):**

- **Hetzner CX23** (≈ €6 con IPv4 ≈ US$6,5) como servidor principal, o como proxy y respaldo de la casa.
- Más dominio, B2 y Brevo gratis.
- **Opcional**: Apple Developer US$99/año (≈ US$8,25/mes) cuando quieras TestFlight o la App Store para la familia sin renovar cada 7 días. Google Play US$25 una sola vez.

| Concepto | Fase 1 | Fase 2 | Fase 3 |
|---|---|---|---|
| Respaldos B2 | ~$0 | ~$0 | ~$0-1 |
| Monitoreo, errores, alertas | $0 | $0 | $0 |
| Dominio | – | ~$1 | ~$1 |
| VPS | – | – | ~$6,5 |
| SMTP | – | $0 | $0 |
| **Total/mes** | **~US$0-1** | **~US$1-2** | **~US$8-9** (+$8,25 si se paga Apple) |
