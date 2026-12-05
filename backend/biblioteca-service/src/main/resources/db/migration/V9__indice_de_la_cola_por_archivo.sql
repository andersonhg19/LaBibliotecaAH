-- Auditoria 2026-12 (H16): indice de la cola por archivo y tipo.
-- Cada sondeo de /audio/estado pregunta por los trabajos de UN archivo (encolarVozSiFalta,
-- capitulosEnCola, vozEnCurso, regenerando) y el unico indice de la tabla era el de la cola
-- (estado, prioridad, creado), que no sirve para filtrar por archivo. Solo anade un indice:
-- no cambia ni borra datos. La purga de trabajos HECHO antiguos queda para decidirla aparte.
CREATE INDEX IF NOT EXISTS ix_bah_lib_trabajo_archivo_tipo ON bah_lib_trabajo (archivo_id, tipo);
