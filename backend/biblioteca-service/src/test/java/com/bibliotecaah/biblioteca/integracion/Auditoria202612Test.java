package com.bibliotecaah.biblioteca.integracion;

import com.bibliotecaah.biblioteca.PostgresDeVerdad;
import com.bibliotecaah.biblioteca.repository.TrabajoRepository;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MvcResult;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@DisplayName("Auditoria 2026-12: carreras de progreso y de la cola de voz, y audio que se revalida con 304")
class Auditoria202612Test extends PostgresDeVerdad {

    private static final String VOZ = "edge.es-ES-AlvaroNeural";

    @Autowired private TrabajoRepository trabajos;

    /** Lanza las tareas a la vez (todas esperan a una salida comun) y devuelve sus resultados. */
    private static <T> List<T> aLaVez(List<Callable<T>> tareas) throws Exception {
        ExecutorService hilos = Executors.newFixedThreadPool(tareas.size());
        CountDownLatch salida = new CountDownLatch(1);
        try {
            List<Future<T>> futuros = new ArrayList<>();
            for (Callable<T> t : tareas) {
                futuros.add(hilos.submit(() -> {
                    salida.await();
                    return t.call();
                }));
            }
            salida.countDown();
            List<T> resultados = new ArrayList<>();
            for (Future<T> f : futuros) resultados.add(f.get());
            return resultados;
        } finally {
            hilos.shutdownNow();
        }
    }

    @Nested
    @DisplayName("H10: progreso guardado a la vez")
    class Progreso {

        @Test
        @DisplayName("seis guardados a la vez del primer progreso de un libro: ninguno falla, una sola fila y gana el mas reciente")
        void sinConflictoYGanaElMasReciente() throws Exception {
            String ejemplar = subirLibro(ANDERSON, "libro.epub").get("id").asText();
            List<Callable<JsonNode>> tareas = new ArrayList<>();
            for (int i = 1; i <= 6; i++) {
                int cap = i;
                Map<String, Object> p = new HashMap<>(Map.of("ejemplarId", ejemplar, "capitulo", cap,
                        "porcentaje", cap * 10.0, "modo", "VOZ",
                        "actualizadoEn", String.format("2026-11-10T1%d:00:00Z", cap)));
                tareas.add(() -> pedir(ANDERSON, "/v1/progreso/save", p));
            }
            List<JsonNode> r = aLaVez(tareas);

            assertThat(r).allSatisfy(x -> assertThat(x.get("correct").asBoolean()).isTrue());
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM bah_lib_progreso", Integer.class)).isEqualTo(1);
            JsonNode leido = pedir(ANDERSON, "/v1/progreso/get/" + ejemplar).get("object");
            assertThat(leido.get("capitulo").asInt()).isEqualTo(6);
            assertThat(leido.get("actualizadoEn").asText()).isEqualTo("2026-11-10T16:00:00Z");
        }
    }

    @Nested
    @DisplayName("H09: la cola de voz no duplica un capitulo")
    class ColaDeVoz {

        @Test
        @DisplayName("ocho peticiones a la vez del mismo capitulo encolan un solo trabajo; otro capitulo no espera a nadie")
        void unSoloTrabajo() throws Exception {
            UUID archivo = uuid(subirLibro(ANDERSON, "libro.epub").get("archivoId"));
            jdbc.update("DELETE FROM bah_lib_trabajo WHERE archivo_id = ?", archivo);
            List<Callable<Boolean>> tareas = new ArrayList<>();
            for (int i = 0; i < 8; i++) tareas.add(() -> trabajos.encolarVozSiFalta(archivo, VOZ, 4, 20));
            List<Boolean> r = aLaVez(tareas);

            assertThat(r.stream().filter(Boolean::booleanValue).count()).isEqualTo(1);
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM bah_lib_trabajo WHERE archivo_id = ? "
                    + "AND tipo = 'VOZ_CAPITULO' AND (payload->>'capitulo')::int = 4", Integer.class, archivo))
                    .isEqualTo(1);
            assertThat(trabajos.encolarVozSiFalta(archivo, VOZ, 5, 20)).isTrue();
        }
    }

    @Nested
    @DisplayName("H15: el audio se revalida en vez de bajarse otra vez")
    class Revalidar {

        @Test
        @DisplayName("el audio lleva Last-Modified y ETag; con If-None-Match o If-Modified-Since responde 304 sin cuerpo")
        void responde304() throws Exception {
            UUID archivo = uuid(subirLibro(ANDERSON, "libro.epub").get("archivoId"));
            byte[] audio = "audio-de-prueba".getBytes(StandardCharsets.UTF_8);
            escribir(DATOS.resolve("audio/" + archivo + "/" + VOZ + "/cap-001.m4a"), audio);
            String ruta = "/biblioteca/v1/archivos/" + archivo + "/audio/" + VOZ + "/cap-001.m4a";

            MvcResult primero = mvc.perform(get(ruta).contextPath("/biblioteca").param("t", token(ANDERSON)))
                    .andExpect(status().isOk())
                    .andExpect(header().exists("Last-Modified"))
                    .andExpect(header().exists("ETag"))
                    .andExpect(content().bytes(audio))
                    .andReturn();
            String etag = primero.getResponse().getHeader("ETag");
            String fecha = primero.getResponse().getHeader("Last-Modified");

            mvc.perform(get(ruta).contextPath("/biblioteca").param("t", token(ANDERSON))
                            .header("If-None-Match", etag))
                    .andExpect(status().isNotModified())
                    .andExpect(content().bytes(new byte[0]));
            mvc.perform(get(ruta).contextPath("/biblioteca").param("t", token(ANDERSON))
                            .header("If-Modified-Since", fecha))
                    .andExpect(status().isNotModified());
            // Range sigue funcionando
            mvc.perform(get(ruta).contextPath("/biblioteca").param("t", token(ANDERSON)).header("Range", "bytes=0-4"))
                    .andExpect(status().isPartialContent())
                    .andExpect(content().bytes("audio".getBytes(StandardCharsets.UTF_8)));
        }
    }
}
