-- ============================================================================
-- V11 — Sagas y portada propia de la obra (0.7.0)
-- ============================================================================
--
-- SOLO ADITIVA: tres columnas nuevas en bah_lib_obra, nulas o con valor por
-- defecto, sin tocar filas (no hay relleno: los libros que ya existen se
-- completan a mano o con «Buscar datos» desde la ficha).
--
-- saga         : nombre de la saga o serie ("Saga del faro"). NULL = suelto.
-- numero_saga  : su lugar en la saga; decimal para las precuelas o los
--                relatos intermedios (1.5). NULL = sin número conocido.
-- portada_propia: TRUE si la obra tiene su propia portada en
--                /datos/portadas/{obraId}.jpg (elegida en «Buscar datos»).
--                La portada del archivo (normalizados/{archivoId}) se comparte
--                entre usuarios con el mismo fichero; esta no, porque hay UNA
--                obra por ejemplar (ver V1).
--
-- Sin RLS nueva: misma tabla, aislada por el ejemplar (usuario_id) que la usa.
-- ============================================================================

ALTER TABLE bah_lib_obra ADD COLUMN saga VARCHAR(300);
ALTER TABLE bah_lib_obra ADD COLUMN numero_saga NUMERIC(6, 2);
ALTER TABLE bah_lib_obra ADD COLUMN portada_propia BOOLEAN NOT NULL DEFAULT FALSE;
