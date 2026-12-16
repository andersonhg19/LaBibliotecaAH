-- ============================================================================
-- V14 — Repaso de datos en horas sin uso (0.7.4)
-- ============================================================================
--
-- SOLO ADITIVA: una columna nueva, nula, sin tocar filas.
-- Ningun libro cambia al desplegar.
--
-- bah_lib_obra.datos_repasados_en: cuando TareaRepasoDatos repaso por ultima
--   vez esta obra (buscando en Open Library y Wikidata lo que le falta), haya
--   encontrado algo o no. NULL = nunca repasada. No se vuelve a repasar antes
--   de biblioteca.datos-auto.repaso-dias. Si una fuente falla, no se marca
--   (queda para la siguiente vuelta).
--
-- Los cambios del repaso van a bah_lib_cambio_datos con origen REPASO y un
-- lote por noche en bah_lib_lote_datos (estado APLICADO), para deshacerlos con
-- ops/completar-biblioteca.sh deshacer <lote>.
-- ============================================================================

ALTER TABLE bah_lib_obra ADD COLUMN datos_repasados_en TIMESTAMPTZ;
