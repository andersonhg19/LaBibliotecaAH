package com.bibliotecaah.biblioteca.integracion;

import com.bibliotecaah.biblioteca.PostgresDeVerdad;
import com.bibliotecaah.biblioteca.service.impl.TareaAudiosLeidos;
import com.bibliotecaah.biblioteca.service.impl.TareaAudiosLeidos.Modo;
import com.bibliotecaah.biblioteca.service.impl.TareaAudiosLeidos.Resultado;
import com.bibliotecaah.biblioteca.util.AlmacenDeArchivos;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.support.TransactionTemplate;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 0.7.4: el audio de los libros que ya nadie va a escuchar se libera tras la gracia (TareaAudiosLeidos), y una regla
 * de control recoge las carpetas de voz sin filas. Nunca se toca lo que alguien aun puede escuchar.
 */
@DisplayName("0.7.4: audios de libros leidos")
class AudiosLeidos074Test extends PostgresDeVerdad {

    private static final String VOZ = "edge.es-ES-AlvaroNeural";
    private static final byte[] AUDIO = new byte[2048];

    @Autowired private TareaAudiosLeidos tarea;
    @Autowired private TransactionTemplate tx;
    @Autowired private AlmacenDeArchivos almacen;

    private JsonNode ejemplar;
    private String id;
    private UUID archivo;

    @BeforeEach
    void libroConAudio() throws Exception {
        ejemplar = subirLibro(ANDERSON, "leido.epub");
        id = ejemplar.get("id").asText();
        archivo = uuid(ejemplar.get("archivoId"));
        marcarListo(archivo, 3, "{}");
        jdbc.update("UPDATE bah_lib_trabajo SET estado = 'HECHO' WHERE archivo_id = ?", archivo);
        conAudio(archivo);
    }

    // ------------------------------------------------------------------ ayudas

    private void conAudio(UUID a) throws IOException {
        for (int cap = 0; cap < 2; cap++) {
            jdbc.update("INSERT INTO bah_lib_audio (archivo_id, voz_id, capitulo, estado, duracion_seg) "
                    + "VALUES (?, ?, ?, 'LISTO', 60)", a, VOZ, cap);
            String base = String.format("cap-%03d", cap);
            for (String f : List.of(base + ".m4a", base + "-2x.m4a", base + ".tiempos.json")) {
                viejo(escribir(DATOS.resolve("audio/" + a + "/" + VOZ + "/" + f), AUDIO));
            }
        }
        escribir(DATOS.resolve("normalizados/" + a + "/frases/cap-000.json"), "{}".getBytes());
    }

    private static Path viejo(Path p) throws IOException {
        Files.setLastModifiedTime(p, FileTime.from(Instant.now().minus(10, ChronoUnit.DAYS)));
        return p;
    }

    private void estado(long usuario, String ejemplarId, String estado) throws Exception {
        JsonNode r = pedir(usuario, "/v1/libros/save", Map.of("id", ejemplarId, "estado", estado));
        assertThat(r.get("correct").asBoolean()).as(r.toString()).isTrue();
    }

    /** Lleva hacia atras todo lo que cuenta como movimiento de los ejemplares de ese archivo y de su audio. */
    private void pasanDias(UUID a, int dias) {
        String hace = "now() - make_interval(days => " + dias + ")";
        jdbc.update("UPDATE bah_lib_ejemplar SET estado_cambiado_en = " + hace + ", ultima_apertura = " + hace
                + ", last_update = " + hace + " WHERE archivo_id = ?", a);
        jdbc.update("UPDATE bah_lib_progreso SET actualizado_en = " + hace + ", last_update = " + hace
                + " WHERE ejemplar_id IN (SELECT id FROM bah_lib_ejemplar WHERE archivo_id = ?)", a);
        jdbc.update("UPDATE bah_lib_audio SET actualizado = " + hace + " WHERE archivo_id = ?", a);
    }

    private int filasDeAudio(UUID a) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM bah_lib_audio WHERE archivo_id = ?", Integer.class, a);
    }

    private long ficherosDeAudio(UUID a) throws IOException {
        Path carpeta = DATOS.resolve("audio/" + a);
        if (!Files.exists(carpeta)) return 0;
        try (Stream<Path> s = Files.walk(carpeta)) {
            return s.filter(Files::isRegularFile).count();
        }
    }

    private void sigueIntacto(UUID a) throws IOException {
        assertThat(filasDeAudio(a)).isEqualTo(2);
        assertThat(ficherosDeAudio(a)).isEqualTo(6);
    }

    // ------------------------------------------------------------------ pruebas

    @Nested
    @DisplayName("Libro leido de un solo dueno")
    class UnSoloDueno {

        @Test
        @DisplayName("dentro de la gracia no se toca; pasada la gracia se liberan filas y ficheros, y nada mas")
        void seLiberaTrasLaGracia() throws Exception {
            estado(ANDERSON, id, "LEIDO");
            assertThat(tarea.liberar().archivos()).as("recien marcado: gracia de 7 dias").isZero();
            sigueIntacto(archivo);

            pasanDias(archivo, 6);
            assertThat(tarea.liberar().archivos()).as("6 dias: aun en la gracia").isZero();
            sigueIntacto(archivo);

            pasanDias(archivo, 8);
            Resultado r = tarea.liberar();

            assertThat(r.archivos()).isEqualTo(1);
            assertThat(r.bytesLibros()).isEqualTo(6L * AUDIO.length);
            assertThat(filasDeAudio(archivo)).as("sin filas: el reproductor lo pide como nuevo").isZero();
            assertThat(Files.exists(DATOS.resolve("audio/" + archivo))).isFalse();
            assertThat(Files.exists(DATOS.resolve("normalizados/" + archivo + "/frases/cap-000.json"))).isTrue();
            assertThat(Files.list(DATOS.resolve("originales/" + archivo)).count()).as("el libro sigue").isPositive();
            JsonNode libro = pedir(ANDERSON, "/v1/libros/get/" + id).get("object");
            assertThat(libro.get("estado").asText()).isEqualTo("LEIDO");
        }

        @Test
        @DisplayName("ABANDONADO cuenta igual que LEIDO; un libro sin estado o por leer nunca se libera")
        void abandonadoYSinEmpezar() throws Exception {
            pasanDias(archivo, 30);
            assertThat(tarea.liberar().archivos()).as("SIN_ESTADO: quiza lo va a escuchar").isZero();
            estado(ANDERSON, id, "POR_LEER");
            pasanDias(archivo, 30);
            assertThat(tarea.liberar().archivos()).isZero();
            sigueIntacto(archivo);

            estado(ANDERSON, id, "ABANDONADO");
            pasanDias(archivo, 8);
            assertThat(tarea.liberar().archivos()).isEqualTo(1);
            assertThat(filasDeAudio(archivo)).isZero();
        }

        @Test
        @DisplayName("la regla es idempotente: una segunda pasada no encuentra nada que liberar")
        void idempotente() throws Exception {
            estado(ANDERSON, id, "LEIDO");
            pasanDias(archivo, 8);
            assertThat(tarea.liberar().archivos()).isEqualTo(1);

            Resultado otra = tarea.liberar();
            assertThat(otra.archivos()).isZero();
            assertThat(otra.carpetasHuerfanas()).isZero();
            assertThat(otra.bytes()).isZero();
        }

        @Test
        @DisplayName("si un borrado anterior quedo a medias (filas fuera, ficheros dentro) la pasada siguiente los recoge")
        void restosDeUnBorradoAMedias() throws Exception {
            estado(ANDERSON, id, "LEIDO");
            pasanDias(archivo, 8);
            jdbc.update("DELETE FROM bah_lib_audio WHERE archivo_id = ?", archivo);

            Resultado r = tarea.liberar();

            assertThat(r.archivos()).isEqualTo(1);
            assertThat(ficherosDeAudio(archivo)).isZero();
        }

        @Test
        @DisplayName("lo escrito durante la pasada (el taller regenerando) se queda")
        void loNuevoSeQueda() throws Exception {
            estado(ANDERSON, id, "LEIDO");
            pasanDias(archivo, 8);
            Path nuevo = escribir(DATOS.resolve("audio/" + archivo + "/" + VOZ + "/cap-002.m4a"), AUDIO);
            Files.setLastModifiedTime(nuevo, FileTime.from(Instant.now().plus(1, ChronoUnit.HOURS)));

            tarea.liberar();

            assertThat(Files.exists(nuevo)).isTrue();
            assertThat(ficherosDeAudio(archivo)).isEqualTo(1);
        }
    }

    @Nested
    @DisplayName("Archivo compartido por varios ejemplares")
    class Compartido {

        @Test
        @DisplayName("con otro ejemplar del mismo archivo en LEYENDO no se libera; abandonado o retirado, si")
        void otroLoEscucha() throws Exception {
            JsonNode deSamy = subir(SAMY, "leido.epub", epub("leido.epub")).get("object").get(0);
            String suyo = deSamy.get("id").asText();
            assertThat(uuid(deSamy.get("archivoId"))).as("mismo fichero, mismo archivo").isEqualTo(archivo);
            estado(ANDERSON, id, "LEIDO");
            estado(SAMY, suyo, "LEYENDO");
            pasanDias(archivo, 30);

            assertThat(tarea.liberar().archivos()).as("Samy lo esta escuchando").isZero();
            sigueIntacto(archivo);

            estado(SAMY, suyo, "PARA_DESPUES");
            pasanDias(archivo, 30);
            assertThat(tarea.liberar().archivos()).as("para despues: lo va a escuchar").isZero();
            sigueIntacto(archivo);

            assertThat(pedir(SAMY, "/v1/libros/delete/" + suyo).get("object").asBoolean()).isTrue();
            pasanDias(archivo, 8);
            assertThat(tarea.liberar().archivos()).as("el retirado ya no cuenta").isEqualTo(1);
            assertThat(filasDeAudio(archivo)).isZero();
        }
    }

    @Nested
    @DisplayName("Cambios dentro de la gracia")
    class CambiosAntes {

        @Test
        @DisplayName("relectura (LEYENDO) antes de la gracia: no se libera nunca mientras siga asi")
        void releer() throws Exception {
            estado(ANDERSON, id, "LEIDO");
            pasanDias(archivo, 3);
            estado(ANDERSON, id, "LEYENDO");
            pasanDias(archivo, 30);

            assertThat(tarea.liberar().archivos()).isZero();
            sigueIntacto(archivo);
        }

        @Test
        @DisplayName("volver a escuchar el final de un leido (progreso nuevo) aplaza el borrado otra gracia entera")
        void volverAEscuchar() throws Exception {
            estado(ANDERSON, id, "LEIDO");
            pasanDias(archivo, 8);
            JsonNode r = pedir(ANDERSON, "/v1/progreso/save", Map.of("ejemplarId", id, "capitulo", 1, "porcentaje", 99.0));
            assertThat(r.get("correct").asBoolean()).as(r.toString()).isTrue();

            assertThat(tarea.liberar().archivos()).isZero();
            sigueIntacto(archivo);
        }

        @Test
        @DisplayName("un capitulo generado hace poco o voz en cola tambien aplazan el borrado")
        void audioReciente() throws Exception {
            estado(ANDERSON, id, "LEIDO");
            pasanDias(archivo, 8);
            jdbc.update("UPDATE bah_lib_audio SET actualizado = now() WHERE archivo_id = ? AND capitulo = 1", archivo);
            assertThat(tarea.liberar().archivos()).isZero();

            pasanDias(archivo, 8);
            jdbc.update("INSERT INTO bah_lib_trabajo (id, tipo, archivo_id, payload, estado) VALUES (?, 'VOZ_CAPITULO', ?, "
                    + "jsonb_build_object('vozId', ?::text, 'capitulo', 2), 'PENDIENTE')", UUID.randomUUID(), archivo, VOZ);
            assertThat(tarea.liberar().archivos()).isZero();
            sigueIntacto(archivo);
        }
    }

    @Nested
    @DisplayName("Relectura despues de liberar")
    class RelecturaDespues {

        @Test
        @DisplayName("el audio se pide de nuevo como en un libro nuevo y las filas quedan coherentes")
        void seRegenera() throws Exception {
            estado(ANDERSON, id, "LEIDO");
            pasanDias(archivo, 8);
            assertThat(tarea.liberar().archivos()).isEqualTo(1);

            estado(ANDERSON, id, "LEYENDO");
            JsonNode r = pedir(ANDERSON, "/v1/audio/estado", Map.of("ejemplarId", id, "vozId", VOZ, "capitulo", 0))
                    .get("object");

            assertThat(r.get("estado").asText()).isEqualTo("PENDIENTE");
            assertThat(r.get("url1x").isNull()).as("ninguna URL a un fichero que ya no esta").isTrue();
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM bah_lib_trabajo WHERE tipo = 'VOZ_CAPITULO' "
                    + "AND archivo_id = ? AND estado = 'PENDIENTE' AND (payload->>'capitulo')::int = 0",
                    Integer.class, archivo)).isEqualTo(1);

            // El taller lo genera: fila LISTO y ficheros nuevos.
            jdbc.update("INSERT INTO bah_lib_audio (archivo_id, voz_id, capitulo, estado, duracion_seg) "
                    + "VALUES (?, ?, 0, 'LISTO', 60)", archivo, VOZ);
            escribir(DATOS.resolve("audio/" + archivo + "/" + VOZ + "/cap-000.m4a"), AUDIO);
            assertThat(pedir(ANDERSON, "/v1/audio/estado", Map.of("ejemplarId", id, "vozId", VOZ, "capitulo", 0))
                    .get("object").get("estado").asText()).isEqualTo("LISTO");
            assertThat(tarea.liberar().archivos()).as("se esta releyendo").isZero();
            assertThat(Files.exists(DATOS.resolve("audio/" + archivo + "/" + VOZ + "/cap-000.m4a"))).isTrue();
        }
    }

    @Nested
    @DisplayName("Regla de control: carpetas de voz sin filas")
    class Huerfanas {

        @Test
        @DisplayName("se borra la voz sin filas ni cola con mas de 6 h; la reciente, la que tiene filas y las ajenas no")
        void voces() throws Exception {
            estado(ANDERSON, id, "LEYENDO");
            Path sinFilas = viejo(escribir(DATOS.resolve("audio/" + archivo + "/edge.es-MX-JorgeNeural/cap-000.m4a"), AUDIO));
            viejo(sinFilas.getParent());
            Path reciente = escribir(DATOS.resolve("audio/" + archivo + "/edge.es-CO-GonzaloNeural/cap-000.m4a"), AUDIO);
            Path enCola = viejo(escribir(DATOS.resolve("audio/" + archivo + "/edge.es-AR-TomasNeural/cap-000.m4a"), AUDIO));
            viejo(enCola.getParent());
            jdbc.update("INSERT INTO bah_lib_trabajo (id, tipo, archivo_id, payload, estado) VALUES (?, 'VOZ_CAPITULO', ?, "
                    + "jsonb_build_object('vozId', 'edge.es-AR-TomasNeural'::text, 'capitulo', 0), 'PENDIENTE')",
                    UUID.randomUUID(), archivo);
            UUID sinArchivo = UUID.randomUUID();
            Path deOtro = viejo(escribir(DATOS.resolve("audio/" + sinArchivo + "/" + VOZ + "/cap-000.m4a"), AUDIO));

            Resultado r = tarea.liberar();

            assertThat(r.archivos()).isZero();
            assertThat(r.carpetasHuerfanas()).isEqualTo(1);
            assertThat(r.bytesHuerfanos()).isEqualTo(AUDIO.length);
            assertThat(Files.exists(sinFilas.getParent())).isFalse();
            assertThat(Files.exists(reciente)).isTrue();
            assertThat(Files.exists(enCola)).isTrue();
            assertThat(Files.exists(deOtro)).as("archivo inexistente: es cosa de TareaLimpieza").isTrue();
            assertThat(filasDeAudio(archivo)).isEqualTo(2);
            try (Stream<Path> s = Files.list(DATOS.resolve("audio/" + archivo + "/" + VOZ))) {
                assertThat(s.count()).as("la voz con filas sigue entera").isEqualTo(6);
            }
            assertThat(tarea.liberar().carpetasHuerfanas()).as("idempotente").isZero();
        }
    }

    @Nested
    @DisplayName("Interruptor y seguridad")
    class Interruptor {

        @Test
        @DisplayName("en ensayo cuenta lo que liberaria sin tocar nada; apagado no hace nada")
        void ensayoYApagado() throws Exception {
            estado(ANDERSON, id, "LEIDO");
            pasanDias(archivo, 8);

            Resultado ensayo = new TareaAudiosLeidos(jdbc, tx, almacen, Modo.ENSAYO, 7, 6).liberar();
            assertThat(ensayo.archivos()).isEqualTo(1);
            assertThat(ensayo.bytesLibros()).isEqualTo(6L * AUDIO.length);
            sigueIntacto(archivo);

            assertThat(new TareaAudiosLeidos(jdbc, tx, almacen, Modo.APAGADO, 7, 6).liberar().bytes()).isZero();
            sigueIntacto(archivo);
        }

        @Test
        @DisplayName("la gracia es configurable (y nunca menor de un dia)")
        void graciaConfigurable() throws Exception {
            estado(ANDERSON, id, "LEIDO");
            pasanDias(archivo, 3);
            assertThat(new TareaAudiosLeidos(jdbc, tx, almacen, Modo.ACTIVO, 0, 6).liberar().archivos())
                    .as("0 dias se toma como 1: ya pasaron 3").isEqualTo(1);
        }

        @Test
        @DisplayName("con /datos sin montar no borra filas ni nada")
        void sinDatos() throws Exception {
            estado(ANDERSON, id, "LEIDO");
            pasanDias(archivo, 8);
            AlmacenDeArchivos desmontado = new AlmacenDeArchivos(DATOS.resolve("no-montado").toString());

            assertThat(new TareaAudiosLeidos(jdbc, tx, desmontado, Modo.ACTIVO, 7, 6).liberar().archivos()).isZero();
            sigueIntacto(archivo);
        }
    }
}
