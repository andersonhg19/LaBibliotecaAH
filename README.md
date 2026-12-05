# La Biblioteca AH

Biblioteca personal de libros y audiolibros (Anderson y Samy). Servicio web en Docker en el servidor de casa,
usado desde Safari (iPhone), Chrome (Android) y el PC por Tailscale.

Versión en producción: **0.5.1** (Leyendo manda, libros sin conexión, diario y reproductor blindado).

- Plan: `documentación/plan-maestro.md`
- Contratos entre componentes: `documentación/contratos.md` (y `contratos-0.5.0.md`)
- Despliegue, respaldo y vigía: `documentación/despliegue.md`
- Bitácora: `seguimiento/bitacora.md`

| Carpeta | Qué es |
|---|---|
| `backend/` | Spring Boot 3.5 (discovery, gateway, auth, biblioteca-service), PostgreSQL 14 con Flyway |
| `taller/` | Python + FastAPI: conversión de documentos y generación de voz (cola en PostgreSQL) |
| `traductor/` | Traductor autoalojado (Opus-MT en CTranslate2) con la API de LibreTranslate |
| `frontend/` | Expo (web, PWA con service worker y libros sin conexión) |
| `ops/` | Respaldo nocturno de las bases, vigía, construcción por SSH y nombre propio en la tailnet |
| `collection/` | Colección Postman de la API |

Pruebas: `mvn -B clean verify` en `backend/` (JaCoCo bloqueante), la etapa `pruebas` de la imagen del taller y del
traductor (ruff, mypy, pytest), `npm run lint`, `tsc` y `jest` en `frontend/`, y Pester para `ops/`
(`Invoke-Pester ops\pruebas`).
