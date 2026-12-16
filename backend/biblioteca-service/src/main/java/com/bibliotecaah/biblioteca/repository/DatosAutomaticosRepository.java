package com.bibliotecaah.biblioteca.repository;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Array;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * (0.7.2, V12) Lo que guarda el completado automatico de datos: ajustes del usuario, sugerencias, lotes del admin y
 * el registro de cambios (con el antes) para deshacer. SQL directo: son tablas de apoyo, sin entidad.
 */
@Repository
public class DatosAutomaticosRepository {

    /** Una sugerencia guardada: lo que se encontro (CandidatoDatosDTO en JSON) y por que no se aplico solo. */
    public record Sugerencia(UUID id, UUID ejemplarId, String confianza, String motivo, JsonNode candidato) { }

    public record Lote(UUID id, Long pedidoPor, List<Long> usuarios, String estado, int total, int hechos,
                       JsonNode informe, String error, Instant creado, Instant actualizado) { }

    public record Cambio(UUID id, UUID loteId, Long usuarioId, UUID ejemplarId, UUID obraId, JsonNode antes,
                         JsonNode despues, boolean portada, Long portadaMarca, boolean deshecho) { }

    /** (0.7.4) En {@link #camposYaCompletados}: algun cambio automatico puso la portada. */
    public static final String PORTADA = "portada";

    private final JdbcTemplate jdbc;
    private final ObjectMapper json;
    private final boolean completarPorDefecto;

    public DatosAutomaticosRepository(JdbcTemplate jdbc, ObjectMapper json,
                                      @Value("${biblioteca.datos-auto.por-defecto:true}") boolean completarPorDefecto) {
        this.jdbc = jdbc;
        this.json = json;
        this.completarPorDefecto = completarPorDefecto;
    }

    // ------------------------------------------------------------------ ajustes

    public boolean completarDatos(Long usuarioId) {
        List<Boolean> r = jdbc.queryForList("SELECT completar_datos FROM bah_lib_ajuste WHERE usuario_id = ?",
                Boolean.class, usuarioId);
        return r.isEmpty() ? completarPorDefecto : Boolean.TRUE.equals(r.get(0));
    }

    public void guardarCompletarDatos(Long usuarioId, boolean valor) {
        jdbc.update("INSERT INTO bah_lib_ajuste (usuario_id, completar_datos) VALUES (?, ?) "
                + "ON CONFLICT (usuario_id) DO UPDATE SET completar_datos = EXCLUDED.completar_datos, actualizado = now()",
                usuarioId, valor);
    }

    // ------------------------------------------------------------------ libros

    /** Ejemplares LIBRO recien subidos que esperan datos (archivo convertido y con sus metadatos ya aplicados). */
    public List<UUID> pendientes(int maximo) {
        return jdbc.queryForList("SELECT e.id FROM bah_lib_ejemplar e JOIN bah_lib_obra o ON o.id = e.obra_id "
                + "JOIN bah_lib_archivo a ON a.id = e.archivo_id "
                + "WHERE o.datos_pendientes AND e.tipo = 'LIBRO' AND e.retirado_en IS NULL "
                + "AND a.estado_conversion = 'LISTO' AND a.metadatos_aplicados ORDER BY e.fecha_llegada LIMIT ?",
                UUID.class, maximo);
    }

    public void marcarRevisada(UUID obraId) {
        jdbc.update("UPDATE bah_lib_obra SET datos_pendientes = FALSE WHERE id = ?", obraId);
    }

    /** Los libros (no documentos ni deseos, no retirados) de estos usuarios, del mas antiguo al mas nuevo. */
    public List<UUID> librosDe(Collection<Long> usuarios) {
        if (usuarios.isEmpty()) return List.of();
        return jdbc.queryForList("SELECT id FROM bah_lib_ejemplar WHERE tipo = 'LIBRO' AND retirado_en IS NULL "
                + "AND usuario_id = ANY (?) ORDER BY fecha_llegada, id", UUID.class, (Object) usuarios.toArray(Long[]::new));
    }

    // ------------------------------------------------------------------ repaso (0.7.4, V14)

    /**
     * (0.7.4) ¿Alguien uso la app en los ultimos {@code minutos}? Latidos de lectura o escucha (bah_lib_sesion, cada
     * minuto mientras se lee o se escucha), progreso guardado (bah_lib_progreso) o eventos del reproductor
     * (bah_lib_diario). Todo con la hora del SERVIDOR (last_update / creado_en), nunca la del movil.
     */
    public boolean enUsoReciente(int minutos) {
        return Boolean.TRUE.equals(jdbc.queryForObject("SELECT "
                + "EXISTS (SELECT 1 FROM bah_lib_sesion WHERE last_update > now() - make_interval(mins => ?)) "
                + "OR EXISTS (SELECT 1 FROM bah_lib_progreso WHERE last_update > now() - make_interval(mins => ?)) "
                + "OR EXISTS (SELECT 1 FROM bah_lib_diario WHERE creado_en > now() - make_interval(mins => ?))",
                Boolean.class, minutos, minutos, minutos));
    }

    /**
     * (0.7.4) Libros YA existentes de estos usuarios a los que les falta algo que el completado sabe buscar (año,
     * editorial, ISBN, sinopsis, generos, autores, saga, total de la saga, o la portada es automatica) y que no se
     * repasaron en los ultimos {@code dias}. Los recien subidos (datos_pendientes) son de TareaCompletarDatos. Primero
     * los nunca repasados.
     */
    public List<UUID> paraRepasar(Collection<Long> usuarios, int dias, int maximo) {
        if (usuarios.isEmpty() || maximo <= 0) return List.of();
        return jdbc.queryForList("SELECT e.id FROM bah_lib_ejemplar e JOIN bah_lib_obra o ON o.id = e.obra_id "
                + "JOIN bah_lib_archivo a ON a.id = e.archivo_id "
                + "WHERE e.usuario_id = ANY (?) AND e.tipo = 'LIBRO' AND e.retirado_en IS NULL AND NOT o.datos_pendientes "
                + "AND a.estado_conversion = 'LISTO' AND a.metadatos_aplicados "
                + "AND (o.datos_repasados_en IS NULL OR o.datos_repasados_en < now() - make_interval(days => ?)) "
                + "AND (o.anio IS NULL OR COALESCE(btrim(o.editorial), '') = '' OR COALESCE(btrim(o.isbn), '') = '' "
                + "  OR COALESCE(btrim(o.sinopsis), '') = '' OR cardinality(o.generos) = 0 OR cardinality(o.autores) = 0 "
                + "  OR o.saga IS NULL OR o.total_saga IS NULL "
                + "  OR (NOT o.portada_propia AND NOT (a.formato_original = 'EPUB' AND a.tiene_portada))) "
                + "ORDER BY o.datos_repasados_en NULLS FIRST, e.fecha_llegada, e.id LIMIT ?",
                UUID.class, usuarios.toArray(Long[]::new), dias, maximo);
    }

    public void marcarRepasada(UUID obraId) {
        jdbc.update("UPDATE bah_lib_obra SET datos_repasados_en = now() WHERE id = ?", obraId);
    }

    public boolean yaRepasada(UUID obraId) {
        return Boolean.TRUE.equals(jdbc.queryForObject("SELECT datos_repasados_en IS NOT NULL FROM bah_lib_obra WHERE id = ?",
                Boolean.class, obraId));
    }

    /**
     * (0.7.4) Los campos que algun cambio automatico (subida, lote o repaso, deshecho o no) ya puso alguna vez en esta
     * obra, y "portada" si alguno puso la portada. Si hoy estan vacios es que alguien los vacio (a mano o deshaciendo):
     * el repaso no los vuelve a poner.
     */
    public Set<String> camposYaCompletados(UUID obraId) {
        Set<String> r = new HashSet<>(jdbc.queryForList(
                "SELECT DISTINCT jsonb_object_keys(despues) FROM bah_lib_cambio_datos WHERE obra_id = ?", String.class, obraId));
        if (Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM bah_lib_cambio_datos WHERE obra_id = ? AND portada)", Boolean.class, obraId))) {
            r.add(PORTADA);
        }
        return r;
    }

    /** (0.7.4) El lote (APLICADO) del repaso de esa noche, si ya existe. */
    public Optional<UUID> loteDeRepaso(String noche) {
        return jdbc.queryForList("SELECT id FROM bah_lib_lote_datos WHERE informe ->> 'origen' = 'REPASO' "
                + "AND informe ->> 'noche' = ? AND estado = 'APLICADO' ORDER BY creado LIMIT 1", UUID.class, noche).stream().findFirst();
    }

    // ------------------------------------------------------------------ sugerencias

    public void guardarSugerencia(UUID ejemplarId, Long usuarioId, String confianza, String motivo, Object candidato,
                                  UUID loteId) {
        jdbc.update("INSERT INTO bah_lib_sugerencia_datos (id, ejemplar_id, usuario_id, confianza, motivo, candidato, lote_id) "
                + "VALUES (?, ?, ?, ?, ?, CAST(? AS jsonb), ?) ON CONFLICT (ejemplar_id) DO UPDATE SET "
                + "confianza = EXCLUDED.confianza, motivo = EXCLUDED.motivo, candidato = EXCLUDED.candidato, "
                + "lote_id = EXCLUDED.lote_id, creado = now()",
                UUID.randomUUID(), ejemplarId, usuarioId, confianza, recortar(motivo, 300), texto(candidato), loteId);
    }

    public Optional<Sugerencia> sugerencia(UUID ejemplarId, Long usuarioId) {
        return jdbc.query("SELECT id, ejemplar_id, confianza, motivo, candidato::text FROM bah_lib_sugerencia_datos "
                        + "WHERE ejemplar_id = ? AND usuario_id = ?",
                (rs, i) -> new Sugerencia(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getString(3),
                        rs.getString(4), arbol(rs.getString(5))), ejemplarId, usuarioId).stream().findFirst();
    }

    public boolean borrarSugerencia(UUID ejemplarId, Long usuarioId) {
        return jdbc.update("DELETE FROM bah_lib_sugerencia_datos WHERE ejemplar_id = ? AND usuario_id = ?",
                ejemplarId, usuarioId) > 0;
    }

    public int borrarSugerenciasDeLote(UUID loteId) {
        return jdbc.update("DELETE FROM bah_lib_sugerencia_datos WHERE lote_id = ?", loteId);
    }

    // ------------------------------------------------------------------ lotes

    public void crearLote(UUID id, Long pedidoPor, Collection<Long> usuarios, String estado) {
        jdbc.update("INSERT INTO bah_lib_lote_datos (id, pedido_por, usuarios, estado) VALUES (?, ?, ?, ?)",
                id, pedidoPor, usuarios.toArray(Long[]::new), estado);
    }

    public void avanceLote(UUID id, String estado, int total, int hechos) {
        jdbc.update("UPDATE bah_lib_lote_datos SET estado = ?, total = ?, hechos = ?, actualizado = now() WHERE id = ?",
                estado, total, hechos, id);
    }

    public void cerrarLote(UUID id, String estado, Object informe, String error) {
        jdbc.update("UPDATE bah_lib_lote_datos SET estado = ?, informe = COALESCE(CAST(? AS jsonb), informe), "
                + "error = ?, actualizado = now() WHERE id = ?", estado, informe == null ? null : texto(informe), error, id);
    }

    public Optional<Lote> lote(UUID id) {
        return jdbc.query("SELECT id, pedido_por, usuarios, estado, total, hechos, informe::text, error, creado, actualizado "
                + "FROM bah_lib_lote_datos WHERE id = ?", (rs, i) -> lote(rs), id).stream().findFirst();
    }

    /** Lotes que se quedaron a medias (el servicio se reinicio): pasan a ERROR. */
    public int cerrarInterrumpidos() {
        return jdbc.update("UPDATE bah_lib_lote_datos SET estado = 'ERROR', error = 'Interrumpido: el servicio se "
                + "reinicio a mitad. Vuelve a lanzar el ensayo.', actualizado = now() "
                + "WHERE estado IN ('ENSAYANDO', 'APLICANDO')");
    }

    private Lote lote(ResultSet rs) throws SQLException {
        Array a = rs.getArray(3);
        List<Long> usuarios = new ArrayList<>();
        for (Object o : (Object[]) a.getArray()) usuarios.add(((Number) o).longValue());
        return new Lote(rs.getObject(1, UUID.class), rs.getLong(2), usuarios, rs.getString(4), rs.getInt(5),
                rs.getInt(6), arbol(rs.getString(7)), rs.getString(8), rs.getTimestamp(9).toInstant(),
                rs.getTimestamp(10).toInstant());
    }

    // ------------------------------------------------------------------ cambios

    public UUID guardarCambio(UUID loteId, String origen, Long usuarioId, UUID ejemplarId, UUID obraId, Object antes,
                              Object despues, boolean portada) {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO bah_lib_cambio_datos (id, lote_id, origen, usuario_id, ejemplar_id, obra_id, antes, "
                        + "despues, portada) VALUES (?, ?, ?, ?, ?, ?, CAST(? AS jsonb), CAST(? AS jsonb), ?)",
                id, loteId, origen, usuarioId, ejemplarId, obraId, texto(antes), texto(despues), portada);
        return id;
    }

    public void marcaDePortada(UUID cambioId, long marca) {
        jdbc.update("UPDATE bah_lib_cambio_datos SET portada_marca = ? WHERE id = ?", marca, cambioId);
    }

    public List<Cambio> cambiosDeLote(UUID loteId) {
        return jdbc.query("SELECT id, lote_id, usuario_id, ejemplar_id, obra_id, antes::text, despues::text, portada, "
                        + "portada_marca, deshecho FROM bah_lib_cambio_datos WHERE lote_id = ? ORDER BY creado, id",
                (rs, i) -> new Cambio(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getLong(3),
                        rs.getObject(4, UUID.class), rs.getObject(5, UUID.class), arbol(rs.getString(6)),
                        arbol(rs.getString(7)), rs.getBoolean(8), (Long) rs.getObject(9), rs.getBoolean(10)), loteId);
    }

    public void marcarDeshecho(UUID cambioId) {
        jdbc.update("UPDATE bah_lib_cambio_datos SET deshecho = TRUE WHERE id = ?", cambioId);
    }

    // ------------------------------------------------------------------ json

    private String texto(Object valor) {
        try {
            return valor instanceof JsonNode n ? n.toString() : json.writeValueAsString(valor);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("No se pudo escribir el JSON", e);
        }
    }

    private JsonNode arbol(String s) {
        if (s == null) return null;
        try {
            return json.readTree(s);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("JSON ilegible en la base", e);
        }
    }

    private static String recortar(String s, int max) {
        return s == null || s.length() <= max ? s : s.substring(0, max);
    }
}
