-- ============================================================================
-- V13 — Total de la saga (0.7.3)
-- ============================================================================
--
-- SOLO ADITIVA: una columna nueva, nula, sin tocar filas. Ningun libro cambia
-- al desplegar.
--
-- bah_lib_obra.total_saga: cuantos libros tiene la saga (los numerados que
--   conoce Wikidata), para que la ficha diga «Libro 2 de 5». NULL = no se sabe.
--   Lo rellena el completado automatico (Wikidata) y se vacia si el usuario
--   cambia a mano el nombre de la saga (el total era de la otra).
-- ============================================================================

ALTER TABLE bah_lib_obra ADD COLUMN total_saga INTEGER;
