-- ============================================================================
-- V7 — Sesiones cerradas por dispositivo (0.7.2, revision)
-- ============================================================================
--
-- SOLO ADITIVA: una tabla nueva; nada existente cambia.
--
-- Desde la 0.7.2 un token caducado aun sirve 30 dias para pedir otro en
-- /v1/auth/renovar (RENOVAR_GRACIA_DIAS). Sin esto, "Cerrar sesion" solo
-- borraba el token del dispositivo: una copia de ese token seguia valiendo y,
-- con la gracia, se podia renovar. Ahora cada token lleva un "sid" (uno por
-- inicio de sesion, se conserva al renovar) y cerrar sesion lo apunta aqui:
-- el filtro rechaza cualquier token con ese sid. Solo se cierra ESE
-- dispositivo; los demas de la misma cuenta siguen dentro.
--
-- hasta: cuando ya no hace falta recordarlo (el ultimo momento en que un token
-- de esa sesion podria renovarse: caducidad + gracia). Cada cierre de sesion
-- borra de paso las filas vencidas: la tabla no crece.
--
-- Sintaxis valida en PostgreSQL y en H2 (las pruebas corren sobre los dos).
-- ============================================================================

CREATE TABLE bah_auth_sesion_cerrada (
    sid        VARCHAR(36)               NOT NULL PRIMARY KEY,
    usuario_id BIGINT                    NOT NULL,
    hasta      TIMESTAMP WITH TIME ZONE  NOT NULL
);

CREATE INDEX ix_bah_auth_sesion_cerrada_hasta ON bah_auth_sesion_cerrada (hasta);
