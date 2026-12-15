-- ============================================================================
-- V12 — Datos automaticos (0.7.2)
-- ============================================================================
--
-- SOLO ADITIVA: una columna nueva (con valor por defecto, sin tocar filas) y
-- cuatro tablas nuevas. Ningun libro cambia al desplegar.
--
-- bah_lib_obra.datos_pendientes: TRUE cuando un libro RECIEN SUBIDO espera a
--   que TareaCompletarDatos le busque datos en Open Library (solo rellena
--   huecos). Las obras que ya existen quedan en FALSE: lo de antes solo se
--   completa con el lote de admin (ensayo primero, aplicar despues).
-- bah_lib_ajuste: ajustes del usuario que necesita el servidor. Sin fila =
--   valores por defecto (completar_datos = TRUE).
-- bah_lib_sugerencia_datos: lo que se encontro con confianza media (o una
--   saga deducida que no es segura). La ficha lo ofrece («Revisar»); nunca se
--   aplica solo. Una por ejemplar; se va al aplicar, descartar o borrar.
-- bah_lib_lote_datos: un «completar biblioteca» del admin: ensayo (informe,
--   nada cambia), aplicado o deshecho. usuarios = los que se pidieron, siempre
--   explicitos.
-- bah_lib_cambio_datos: cada cambio aplicado (por un lote o al subir), con el
--   ANTES y el DESPUES de cada campo, para deshacer: deshacer solo devuelve un
--   campo si sigue con el valor que puso el lote (lo que el usuario cambio
--   despues no se toca).
--
-- Sin RLS nueva: como el resto de tablas del usuario, el aislamiento es la
-- columna usuario_id que pone el servicio desde el token.
-- ============================================================================

ALTER TABLE bah_lib_obra ADD COLUMN datos_pendientes BOOLEAN NOT NULL DEFAULT FALSE;
CREATE INDEX ix_bah_lib_obra_datos_pendientes ON bah_lib_obra (id) WHERE datos_pendientes;

CREATE TABLE bah_lib_ajuste (
    usuario_id      BIGINT PRIMARY KEY,
    completar_datos BOOLEAN     NOT NULL DEFAULT TRUE,
    actualizado     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE bah_lib_sugerencia_datos (
    id          UUID PRIMARY KEY,
    ejemplar_id UUID         NOT NULL REFERENCES bah_lib_ejemplar (id) ON DELETE CASCADE,
    usuario_id  BIGINT       NOT NULL,
    confianza   VARCHAR(10)  NOT NULL,
    motivo      VARCHAR(300) NOT NULL,
    candidato   JSONB        NOT NULL,
    lote_id     UUID,
    creado      TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ux_bah_lib_sugerencia_datos_ejemplar ON bah_lib_sugerencia_datos (ejemplar_id);

CREATE TABLE bah_lib_lote_datos (
    id          UUID PRIMARY KEY,
    pedido_por  BIGINT       NOT NULL,
    usuarios    BIGINT[]     NOT NULL,
    estado      VARCHAR(20)  NOT NULL,
    total       INT          NOT NULL DEFAULT 0,
    hechos      INT          NOT NULL DEFAULT 0,
    informe     JSONB,
    error       TEXT,
    creado      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    actualizado TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE bah_lib_cambio_datos (
    id            UUID PRIMARY KEY,
    lote_id       UUID REFERENCES bah_lib_lote_datos (id) ON DELETE CASCADE,
    origen        VARCHAR(10)  NOT NULL,
    usuario_id    BIGINT       NOT NULL,
    ejemplar_id   UUID         NOT NULL,
    obra_id       UUID         NOT NULL,
    antes         JSONB        NOT NULL,
    despues       JSONB        NOT NULL,
    portada       BOOLEAN      NOT NULL DEFAULT FALSE,
    portada_marca BIGINT,
    deshecho      BOOLEAN      NOT NULL DEFAULT FALSE,
    creado        TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX ix_bah_lib_cambio_datos_lote ON bah_lib_cambio_datos (lote_id);
