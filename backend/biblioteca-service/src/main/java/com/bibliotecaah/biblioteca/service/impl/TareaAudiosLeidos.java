package com.bibliotecaah.biblioteca.service.impl;

import com.bibliotecaah.biblioteca.util.AlmacenDeArchivos;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.io.IOException;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.BasicFileAttributes;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.stream.Stream;

/**
 * (0.7.4) Libera el audio de los libros que ya nadie va a escuchar. Pedido del dueño: «debería eliminar los audios
 * cuando marque el libro como leído, pero una regla de control por si quedan rezagos me parece súper bien».
 *
 * El audio va por ARCHIVO y voz ({@code audio/<archivo>/<voz>/cap-NNN…}, filas de bah_lib_audio), no por ejemplar:
 * dos personas que subieron el mismo fichero (mismo sha256) comparten un archivo y su audio. Por eso no se borra al
 * marcar «Leído» (la respuesta no espera a nada), sino en esta pasada, que mira TODOS los ejemplares del archivo. Un
 * archivo se libera solo si:
 * <ul>
 *   <li>tiene al menos un ejemplar y todos (los retirados ya no apuntan al archivo, V2) están LEIDO o ABANDONADO;</li>
 *   <li>y nada se movió en los últimos {@code dias-gracia} (7): ni el cambio de estado ({@code estado_cambiado_en}),
 *       ni la última apertura, ni el ejemplar, ni el progreso, ni una sesión de lectura o escucha, ni el audio (un
 *       capítulo generado hace poco es que alguien escucha). Así «Leído» puesto sin querer o volver a oír el final
 *       aplazan el borrado; pasar a LEYENDO (relectura) lo cancela;</li>
 *   <li>y no hay trabajos de voz PENDIENTE o EN_CURSO de ese archivo.</li>
 * </ul>
 * Esa es la «programación» del borrado: el cambio de estado deja su fecha y esta pasada (diaria) actúa cuando vence la
 * gracia. No hace falta una tabla de borrados pendientes, y cualquier cambio posterior la anula solo.
 *
 * Al liberar, en una transacción que bloquea los ejemplares del archivo (un cambio de estado a la vez espera) se
 * vuelve a comprobar la condición y se borran sus filas de bah_lib_audio: sin fila, el reproductor pide el capítulo
 * como en un libro nuevo y el taller lo regenera (AudioServiceImpl encola lo que falta). Después se borran del disco
 * los ficheros de {@code audio/<archivo>/} anteriores a esta pasada (lo que el taller escriba mientras tanto se queda).
 *
 * Regla de control, en la misma pasada: carpetas {@code audio/<archivo>/<voz>/} de un archivo que existe pero sin
 * ninguna fila de esa voz en bah_lib_audio ni trabajo de voz vivo, con más de {@code edad-minima-horas} sin tocarse
 * (restos de un borrado a medias). Las de archivos que ya no existen las recoge {@link TareaLimpieza}.
 *
 * Solo toca {@code audio/}: nunca originales, normalizados, portadas ni la base de los libros. Si /datos no está
 * montado o la base no responde, no borra nada (la consulta falla antes de tocar el disco). Idempotente.
 *
 * {@code modo}: {@code activo} (por defecto), {@code ensayo} (solo dice en el log qué liberaría) o {@code apagado}.
 */
@Slf4j
@Component
public class TareaAudiosLeidos {

    public enum Modo {
        ACTIVO, ENSAYO, APAGADO;

        static Modo de(String texto) {
            if (texto == null || texto.isBlank()) return ACTIVO;
            return switch (texto.trim().toLowerCase(Locale.ROOT)) {
                case "ensayo" -> ENSAYO;
                case "apagado", "false", "no", "0" -> APAGADO;
                default -> ACTIVO;
            };
        }
    }

    /** Lo que hizo (o haría, en ensayo) una pasada. */
    public record Resultado(int archivos, long bytesLibros, int carpetasHuerfanas, long bytesHuerfanos) {
        public long bytes() {
            return bytesLibros + bytesHuerfanos;
        }
    }

    private static final String VOZ_VIVA = "t.tipo = 'VOZ_CAPITULO' AND t.estado IN ('PENDIENTE', 'EN_CURSO')";

    private final JdbcTemplate jdbc;
    private final TransactionTemplate tx;
    private final AlmacenDeArchivos almacen;
    private final Modo modo;
    private final long horasGracia;
    private final Duration edadMinima;

    @Autowired
    public TareaAudiosLeidos(JdbcTemplate jdbc, TransactionTemplate tx, AlmacenDeArchivos almacen,
                             @Value("${biblioteca.audios-leidos.modo:activo}") String modo,
                             @Value("${biblioteca.audios-leidos.dias-gracia:7}") long diasGracia,
                             @Value("${biblioteca.limpieza.edad-minima-horas:6}") long edadMinimaHoras) {
        this(jdbc, tx, almacen, Modo.de(modo), diasGracia, edadMinimaHoras);
    }

    public TareaAudiosLeidos(JdbcTemplate jdbc, TransactionTemplate tx, AlmacenDeArchivos almacen, Modo modo,
                             long diasGracia, long edadMinimaHoras) {
        this.jdbc = jdbc;
        this.tx = tx;
        this.almacen = almacen;
        this.modo = modo;
        /* Nunca menos de un día: «Leído» puesto sin querer siempre tiene margen para deshacerse. */
        this.horasGracia = Math.max(diasGracia, 1) * 24;
        this.edadMinima = Duration.ofHours(Math.max(edadMinimaHoras, 1));
    }

    @Scheduled(fixedDelayString = "${biblioteca.tareas.audios-leidos-ms:86400000}", initialDelay = 900000)
    public void revisar() {
        try {
            liberar();
        } catch (RuntimeException e) {
            log.error("La liberacion de audios de libros leidos fallo; no se borro nada mas y se reintenta en la "
                    + "siguiente pasada", e);
        }
    }

    /** Una pasada. Lanza si la base falla (antes de borrar nada de ese archivo). */
    public Resultado liberar() {
        if (modo == Modo.APAGADO) return new Resultado(0, 0, 0, 0);
        if (!almacen.disponible()) {
            log.warn("Audios de libros leidos: /datos no esta disponible, no se hace nada");
            return new Resultado(0, 0, 0, 0);
        }
        Instant inicio = Instant.now();
        boolean ensayo = modo == Modo.ENSAYO;
        int archivos = 0;
        long bytesLibros = 0;
        for (UUID id : candidatos()) {
            Path carpeta = carpetaAudio(id);
            boolean hayFilas = contar("SELECT COUNT(*) FROM bah_lib_audio WHERE archivo_id = ?", id) > 0;
            if (!hayFilas && !Files.isDirectory(carpeta)) continue; // ya liberado
            if (ensayo) {
                long b = medir(carpeta, inicio);
                log.info("Audios de libros leidos (ensayo): liberaria el audio del archivo {} ({})", id, mb(b));
                archivos++;
                bytesLibros += b;
                continue;
            }
            if (!Boolean.TRUE.equals(tx.execute(s -> soltarFilas(id)))) continue;
            long b = borrarAnteriores(carpeta, inicio);
            log.info("Audios de libros leidos: liberado el audio del archivo {} ({})", id, mb(b));
            archivos++;
            bytesLibros += b;
        }
        int huerfanas = 0;
        long bytesHuerfanos = 0;
        for (Path voz : vocesSinFilas(inicio.minus(edadMinima))) {
            long b = ensayo ? medir(voz, inicio) : borrarAnteriores(voz, inicio);
            log.info("Audios de libros leidos{}: carpeta de voz sin filas {} ({})", ensayo ? " (ensayo)" : "",
                    almacen.raiz().relativize(voz), mb(b));
            huerfanas++;
            bytesHuerfanos += b;
        }
        Resultado r = new Resultado(archivos, bytesLibros, huerfanas, bytesHuerfanos);
        if (archivos + huerfanas > 0) {
            log.info("Audios de libros leidos{}: {} libro(s) y {} carpeta(s) huerfana(s), {} {}",
                    ensayo ? " (ensayo)" : "", archivos, huerfanas, mb(r.bytes()),
                    ensayo ? "se liberarian" : "liberados");
        }
        return r;
    }

    // ------------------------------------------------------------------ la condicion

    /**
     * Archivo {@code a} que ya nadie va a escuchar: con ejemplares, todos LEIDO o ABANDONADO y sin movimiento en la
     * gracia, y sin voz en cola. {@code GREATEST} ignora los NULL y {@code last_update} nunca lo es.
     */
    private String condicion() {
        String limite = "(now() - make_interval(hours => " + horasGracia + "))";
        return "EXISTS (SELECT 1 FROM bah_lib_ejemplar e WHERE e.archivo_id = a.id) "
                + "AND NOT EXISTS (SELECT 1 FROM bah_lib_ejemplar e WHERE e.archivo_id = a.id "
                + "  AND (e.estado NOT IN ('LEIDO', 'ABANDONADO') "
                + "       OR GREATEST(e.estado_cambiado_en, e.ultima_apertura, e.last_update) > " + limite + ")) "
                + "AND NOT EXISTS (SELECT 1 FROM bah_lib_progreso p JOIN bah_lib_ejemplar e ON e.id = p.ejemplar_id "
                + "  WHERE e.archivo_id = a.id AND (p.actualizado_en > " + limite + " OR p.last_update > " + limite + ")) "
                + "AND NOT EXISTS (SELECT 1 FROM bah_lib_sesion s JOIN bah_lib_ejemplar e ON e.id = s.ejemplar_id "
                + "  WHERE e.archivo_id = a.id AND s.fin > " + limite + ") "
                + "AND NOT EXISTS (SELECT 1 FROM bah_lib_audio au WHERE au.archivo_id = a.id "
                + "  AND (au.estado = 'GENERANDO' OR au.actualizado > " + limite + ")) "
                + "AND NOT EXISTS (SELECT 1 FROM bah_lib_trabajo t WHERE t.archivo_id = a.id AND " + VOZ_VIVA + ")";
    }

    private List<UUID> candidatos() {
        return jdbc.queryForList("SELECT a.id FROM bah_lib_archivo a WHERE " + condicion() + " ORDER BY a.id",
                UUID.class);
    }

    /** Dentro de la transaccion: bloquea los ejemplares, comprueba otra vez y borra las filas de audio. */
    private boolean soltarFilas(UUID id) {
        jdbc.queryForList("SELECT id FROM bah_lib_ejemplar WHERE archivo_id = ? FOR UPDATE", UUID.class, id);
        Boolean sigue = jdbc.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM bah_lib_archivo a WHERE a.id = ? AND " + condicion() + ")",
                Boolean.class, id);
        if (!Boolean.TRUE.equals(sigue)) return false;
        jdbc.update("DELETE FROM bah_lib_audio WHERE archivo_id = ?", id);
        return true;
    }

    // ------------------------------------------------------------------ restos

    /** audio/<archivo existente>/<voz>/ sin filas de esa voz, sin voz viva en cola y sin tocar desde {@code limite}. */
    private List<Path> vocesSinFilas(Instant limite) {
        List<Path> voces = new ArrayList<>();
        Path raiz = almacen.raiz().resolve("audio");
        if (!Files.isDirectory(raiz)) return voces;
        try (DirectoryStream<Path> archivos = Files.newDirectoryStream(raiz, Files::isDirectory)) {
            for (Path carpeta : archivos) {
                UUID id = TareaLimpieza.uuid(carpeta.getFileName().toString());
                if (id == null || contar("SELECT COUNT(*) FROM bah_lib_archivo WHERE id = ?", id) == 0) continue;
                try (DirectoryStream<Path> deVoz = Files.newDirectoryStream(carpeta, Files::isDirectory)) {
                    for (Path voz : deVoz) {
                        String vozId = voz.getFileName().toString();
                        int filas = contar("SELECT COUNT(*) FROM bah_lib_audio WHERE archivo_id = ? AND voz_id = ?",
                                id, vozId);
                        int vivos = contar("SELECT COUNT(*) FROM bah_lib_trabajo t WHERE t.archivo_id = ? AND "
                                + VOZ_VIVA + " AND t.payload->>'vozId' = ?", id, vozId);
                        if (filas == 0 && vivos == 0 && !tocadaDespues(voz, limite)) voces.add(voz);
                    }
                }
            }
        } catch (IOException e) {
            log.warn("No se pudo recorrer {}: {}", raiz, e.getMessage());
        }
        return voces;
    }

    /** La carpeta o algo dentro se modifico despues de {@code limite} (o no se puede saber). */
    static boolean tocadaDespues(Path carpeta, Instant limite) {
        try (Stream<Path> arbol = Files.walk(carpeta)) {
            return arbol.anyMatch(p -> TareaLimpieza.reciente(p, limite));
        } catch (IOException e) {
            return true;
        }
    }

    // ------------------------------------------------------------------ disco

    private Path carpetaAudio(UUID archivoId) {
        return almacen.raiz().resolve("audio").resolve(archivoId.toString());
    }

    /** Bytes de los ficheros de {@code carpeta} modificados antes de {@code antes}. */
    static long medir(Path carpeta, Instant antes) {
        if (!Files.isDirectory(carpeta)) return 0;
        long total = 0;
        try (Stream<Path> arbol = Files.walk(carpeta)) {
            for (Path p : arbol.toList()) {
                BasicFileAttributes at = atributos(p);
                if (at != null && at.isRegularFile() && at.lastModifiedTime().toInstant().isBefore(antes)) {
                    total += at.size();
                }
            }
        } catch (IOException e) {
            log.warn("No se pudo medir {}: {}", carpeta, e.getMessage());
        }
        return total;
    }

    /**
     * Borra los ficheros de {@code carpeta} anteriores a {@code antes} y las carpetas que queden vacias. Lo escrito
     * despues (el taller regenerando porque alguien volvio a abrir el libro) se queda. Devuelve los bytes liberados.
     */
    static long borrarAnteriores(Path carpeta, Instant antes) {
        if (!Files.isDirectory(carpeta)) return 0;
        long liberados = 0;
        try (Stream<Path> arbol = Files.walk(carpeta)) {
            for (Path p : arbol.sorted(Comparator.reverseOrder()).toList()) {
                BasicFileAttributes at = atributos(p);
                if (at == null) continue;
                try {
                    if (at.isDirectory()) {
                        if (estaVacia(p)) Files.deleteIfExists(p);
                    } else if (at.lastModifiedTime().toInstant().isBefore(antes)) {
                        Files.deleteIfExists(p);
                        liberados += at.size();
                    }
                } catch (IOException e) {
                    log.warn("No se pudo borrar {}: {}", p, e.getMessage());
                }
            }
        } catch (IOException e) {
            log.warn("No se pudo recorrer {}: {}", carpeta, e.getMessage());
        }
        return liberados;
    }

    private static boolean estaVacia(Path carpeta) throws IOException {
        try (DirectoryStream<Path> d = Files.newDirectoryStream(carpeta)) {
            return !d.iterator().hasNext();
        }
    }

    private static BasicFileAttributes atributos(Path p) {
        try {
            return Files.readAttributes(p, BasicFileAttributes.class,
                    java.nio.file.LinkOption.NOFOLLOW_LINKS);
        } catch (IOException e) {
            return null;
        }
    }

    private int contar(String sql, Object... args) {
        Integer n = jdbc.queryForObject(sql, Integer.class, args);
        return n == null ? 0 : n;
    }

    private static String mb(long bytes) {
        return String.format(Locale.ROOT, "%.1f MB", bytes / 1024.0 / 1024.0);
    }
}
