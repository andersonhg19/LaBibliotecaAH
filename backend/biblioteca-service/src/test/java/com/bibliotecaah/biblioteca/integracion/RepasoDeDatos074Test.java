package com.bibliotecaah.biblioteca.integracion;

import com.bibliotecaah.biblioteca.OpenLibraryFalso;
import com.bibliotecaah.biblioteca.PostgresDeVerdad;
import com.bibliotecaah.biblioteca.WikidataFalso;
import com.bibliotecaah.biblioteca.client.OpenLibraryAutomatico;
import com.bibliotecaah.biblioteca.client.WikidataClient;
import com.bibliotecaah.biblioteca.repository.DatosAutomaticosRepository;
import com.bibliotecaah.biblioteca.service.impl.CompletadorDeDatos;
import com.bibliotecaah.biblioteca.service.impl.TareaMetadatos;
import com.bibliotecaah.biblioteca.service.impl.TareaRepasoDatos;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * (0.7.4) Repaso de datos en horas sin uso, contra OpenLibraryFalso y WikidataFalso (nunca sale a internet): solo en la
 * ventana, sin uso reciente, solo para los usuarios de la lista con el ajuste encendido, pocos libros por vuelta, cada
 * libro como mucho una vez cada X dias, fuente caida = el libro queda pendiente, y nunca pisa lo puesto a mano.
 */
@DisplayName("0.7.4: repaso de datos en horas sin uso")
class RepasoDeDatos074Test extends PostgresDeVerdad {

    private static final ZoneId BOGOTA = ZoneId.of("America/Bogota");
    private static final String FARO = "{\"titulo\":\"La casa del faro\",\"autores\":[\"Ana Pérez\"]}";

    @Autowired private TareaMetadatos metadatos;
    @Autowired private OpenLibraryAutomatico automatico;
    @Autowired private WikidataClient wikidata;
    @Autowired private DatosAutomaticosRepository repo;
    @Autowired private CompletadorDeDatos completador;

    @BeforeEach
    void sinCache() {
        automatico.olvidar();
        wikidata.olvidar();
    }

    /** Las 3 de la madrugada en Colombia (dentro de la ventana de fabrica). */
    private static Clock aLas(int hora) {
        return Clock.fixed(ZonedDateTime.of(2026, 12, 17, hora, 0, 0, 0, BOGOTA).toInstant(), BOGOTA);
    }

    private TareaRepasoDatos tarea(String usuarios, int porVuelta, Clock reloj) {
        return new TareaRepasoDatos(repo, completador, wikidata, true, usuarios, "01:00-06:00", 30, porVuelta, 30, reloj);
    }

    private TareaRepasoDatos tarea(String usuarios) {
        return tarea(usuarios, 3, aLas(3));
    }

    /** Un libro que ya estaba (sin la marca de recien subido: el repaso es para estos). */
    private String viejo(long usuario, String nombre, String metadatosJson) throws Exception {
        JsonNode a = subirLibro(usuario, nombre);
        marcarListo(uuid(a.get("archivoId")), 2, metadatosJson);
        metadatos.revisar();
        jdbc.update("UPDATE bah_lib_obra SET datos_pendientes = FALSE");
        return a.get("id").asText();
    }

    private JsonNode ficha(long usuario, String id) throws Exception {
        return pedir(usuario, "/v1/libros/get/" + id).get("object");
    }

    private JsonNode objeto(JsonNode r) {
        assertThat(r.get("correct").asBoolean()).as(r.toString()).isTrue();
        return r.get("object");
    }

    private boolean repasado(String ejemplarId) {
        return Boolean.TRUE.equals(jdbc.queryForObject("SELECT o.datos_repasados_en IS NOT NULL FROM bah_lib_obra o "
                + "JOIN bah_lib_ejemplar e ON e.obra_id = o.id WHERE e.id = ?", Boolean.class, UUID.fromString(ejemplarId)));
    }

    private void repasadoHaceDias(String ejemplarId, int dias) {
        jdbc.update("UPDATE bah_lib_obra SET datos_repasados_en = now() - make_interval(days => ?) WHERE id = "
                + "(SELECT obra_id FROM bah_lib_ejemplar WHERE id = ?)", dias, UUID.fromString(ejemplarId));
    }

    private JsonNode admin(String ruta) throws Exception {
        var req = post("/biblioteca" + ruta).contextPath("/biblioteca").contentType(MediaType.APPLICATION_JSON)
                .header("X-Mantenimiento", SECRETO).with(r -> {
                    r.setRemoteAddr("127.0.0.1");
                    return r;
                });
        MvcResult r = mvc.perform(req).andReturn();
        assertThat(r.getResponse().getStatus()).isEqualTo(200);
        return objeto(json.readTree(r.getResponse().getContentAsString(StandardCharsets.UTF_8)));
    }

    @Nested
    @DisplayName("Cuando corre")
    class CuandoCorre {

        @Test
        @DisplayName("dentro de la ventana y sin uso: rellena los huecos de un libro viejo, con origen REPASO y su lote")
        void rellena() throws Exception {
            String id = viejo(ANDERSON, "faro.epub", FARO);

            TareaRepasoDatos.Vuelta v = tarea("1").vuelta();

            assertThat(v.motivo()).isEqualTo("hecho");
            assertThat(v.repasados()).isEqualTo(1);
            JsonNode f = ficha(ANDERSON, id);
            assertThat(f.get("editorial").asText()).isEqualTo("Editorial del Puerto");
            assertThat(f.get("saga").asText()).isEqualTo("Saga del faro");
            assertThat(repasado(id)).isTrue();
            assertThat(jdbc.queryForObject("SELECT origen FROM bah_lib_cambio_datos", String.class)).isEqualTo("REPASO");
            JsonNode lote = admin("/v1/admin/datos/lote/" + repo.loteDeRepaso("2026-12-17").orElseThrow());
            assertThat(lote.get("estado").asText()).isEqualTo("APLICADO");
            assertThat(lote.get("informe").get("origen").asText()).isEqualTo("REPASO");
        }

        @Test
        @DisplayName("fuera de la ventana (o cruzando la medianoche) solo corre en sus horas")
        void ventana() throws Exception {
            viejo(ANDERSON, "faro.epub", FARO);

            assertThat(tarea("1", 3, aLas(12)).vuelta().motivo()).isEqualTo("fuera de la ventana");
            assertThat(tarea("1", 3, aLas(6)).vuelta().motivo()).as("la hora de cierre ya no cuenta")
                    .isEqualTo("fuera de la ventana");
            assertThat(OPEN_LIBRARY.peticiones()).isEmpty();

            TareaRepasoDatos deNoche = new TareaRepasoDatos(repo, completador, wikidata, true, "1", "22:00-02:00", 30, 3,
                    30, aLas(23));
            assertThat(deNoche.vuelta().motivo()).isEqualTo("hecho");
        }

        @Test
        @DisplayName("si alguien uso la app hace poco (de cualquier usuario), no corre")
        void usoReciente() throws Exception {
            String id = viejo(ANDERSON, "faro.epub", FARO);
            jdbc.update("INSERT INTO bah_lib_diario (id, usuario_id, cuando, tipo) VALUES (?, ?, now(), 'PLAY')",
                    UUID.randomUUID(), SAMY);

            assertThat(tarea("1").vuelta().motivo()).isEqualTo("en uso");
            assertThat(OPEN_LIBRARY.peticiones()).isEmpty();
            assertThat(repasado(id)).isFalse();

            jdbc.update("UPDATE bah_lib_diario SET creado_en = now() - interval '31 minutes'");
            assertThat(tarea("1").vuelta().motivo()).as("pasados los 30 min, ya si").isEqualTo("hecho");
        }

        @Test
        @DisplayName("solo los usuarios de la lista y con «Completar datos solos» encendido; lista vacia = apagado")
        void soloLaLista() throws Exception {
            String deSamy = viejo(SAMY, "faro.epub", FARO);

            assertThat(tarea("").vuelta().motivo()).isEqualTo("apagado");
            assertThat(tarea("1").vuelta().motivo()).isEqualTo("nada pendiente");
            assertThat(repasado(deSamy)).isFalse();
            assertThat(ficha(SAMY, deSamy).get("editorial").isNull()).isTrue();

            repo.guardarCompletarDatos(SAMY, false);
            assertThat(tarea("2, x").vuelta().motivo()).isEqualTo("ajuste apagado");
            assertThat(OPEN_LIBRARY.peticiones()).isEmpty();
        }
    }

    @Nested
    @DisplayName("Ciclos y fuentes")
    class CiclosYFuentes {

        @Test
        @DisplayName("pocos libros por vuelta; y cada libro no se vuelve a consultar antes de X dias aunque le falte algo")
        void limiteYDias() throws Exception {
            String a = viejo(ANDERSON, "faro.epub", FARO);
            String b = viejo(ANDERSON, "faro2.epub", FARO);
            String c = viejo(ANDERSON, "faro3.epub", FARO);
            TareaRepasoDatos t = tarea("1", 2, aLas(3));

            assertThat(t.vuelta().repasados()).isEqualTo(2);
            assertThat(t.vuelta().repasados()).isEqualTo(1);
            assertThat(repasado(a) && repasado(b) && repasado(c)).isTrue();

            int peticiones = OPEN_LIBRARY.peticiones().size();
            int consultas = WIKIDATA.consultas().size();
            assertThat(ficha(ANDERSON, a).get("totalSaga").isNull()).as("aun le falta el total").isTrue();
            assertThat(t.vuelta().motivo()).isEqualTo("nada pendiente");
            assertThat(OPEN_LIBRARY.peticiones()).hasSize(peticiones);
            assertThat(WIKIDATA.consultas()).hasSize(consultas);

            repasadoHaceDias(a, 31);
            TareaRepasoDatos.Vuelta otra = t.vuelta();
            assertThat(otra.repasados()).as("pasados los 30 dias vuelve a mirarlo").isEqualTo(1);
        }

        @Test
        @DisplayName("Open Library caido: no cambia nada y el libro queda para la siguiente vuelta")
        void openLibraryCaido() throws Exception {
            String id = viejo(ANDERSON, "faro.epub", FARO);
            OPEN_LIBRARY.modo(OpenLibraryFalso.Modo.ERROR_500);

            assertThat(tarea("1").vuelta().motivo()).isEqualTo("una fuente no responde");
            assertThat(repasado(id)).isFalse();

            OPEN_LIBRARY.modo(OpenLibraryFalso.Modo.BIEN);
            assertThat(tarea("1").vuelta().repasados()).isEqualTo(1);
            assertThat(ficha(ANDERSON, id).get("editorial").asText()).isEqualTo("Editorial del Puerto");
        }

        @Test
        @DisplayName("Wikidata caido: tampoco se aplica nada (la saga saldria de una fuente peor) ni se marca")
        void wikidataCaido() throws Exception {
            String id = viejo(ANDERSON, "ocaso.epub",
                    "{\"titulo\":\"La torre del ocaso\",\"autores\":[\"Lucía Marín\"],\"idioma\":\"es\"}");
            WIKIDATA.modo(WikidataFalso.Modo.ERROR_500);

            assertThat(tarea("1").vuelta().motivo()).isEqualTo("una fuente no responde");
            assertThat(repasado(id)).isFalse();
            assertThat(ficha(ANDERSON, id).get("saga").isNull()).isTrue();

            WIKIDATA.modo(WikidataFalso.Modo.BIEN);
            assertThat(tarea("1").vuelta().repasados()).isEqualTo(1);
            JsonNode f = ficha(ANDERSON, id);
            assertThat(f.get("saga").asText()).isEqualTo("Las torres de ceniza");
            assertThat(f.get("totalSaga").asInt()).isEqualTo(3);
        }
    }

    @Nested
    @DisplayName("Lo del usuario se respeta")
    class LoDelUsuario {

        @Test
        @DisplayName("lo escrito a mano no se pisa (y la fuente sigue MANUAL); solo se rellenan los huecos")
        void aMano() throws Exception {
            String id = viejo(ANDERSON, "faro.epub", FARO);
            objeto(pedir(ANDERSON, "/v1/libros/save", Map.of("id", id, "editorial", "Mi editorial")));

            tarea("1").vuelta();

            JsonNode f = ficha(ANDERSON, id);
            assertThat(f.get("editorial").asText()).isEqualTo("Mi editorial");
            assertThat(f.get("isbn").asText()).isEqualTo("9780306406157");
            assertThat(f.get("fuenteMetadatos").asText()).isEqualTo("MANUAL");
        }

        @Test
        @DisplayName("un dato que se completo solo y alguien vacio despues no vuelve en el siguiente repaso")
        void loVaciadoNoVuelve() throws Exception {
            String id = viejo(ANDERSON, "faro.epub", FARO);
            tarea("1").vuelta();
            assertThat(ficha(ANDERSON, id).get("saga").asText()).isEqualTo("Saga del faro");

            jdbc.update("UPDATE bah_lib_obra SET saga = NULL, numero_saga = NULL, editorial = NULL");
            repasadoHaceDias(id, 31);
            assertThat(tarea("1").vuelta().repasados()).isEqualTo(1);

            JsonNode f = ficha(ANDERSON, id);
            assertThat(f.get("saga").isNull()).isTrue();
            assertThat(f.get("numeroSaga").isNull()).isTrue();
            assertThat(f.get("editorial").isNull()).isTrue();
        }

        @Test
        @DisplayName("lo del repaso de una noche se deshace con su lote, como el resto")
        void deshacer() throws Exception {
            String id = viejo(ANDERSON, "faro.epub", FARO);
            tarea("1").vuelta();
            UUID lote = repo.loteDeRepaso("2026-12-17").orElseThrow();

            JsonNode l = admin("/v1/admin/datos/deshacer/" + lote);

            assertThat(l.get("estado").asText()).isEqualTo("DESHECHO");
            JsonNode f = ficha(ANDERSON, id);
            assertThat(f.get("editorial").isNull()).isTrue();
            assertThat(f.get("saga").isNull()).isTrue();
            assertThat(repo.loteDeRepaso("2026-12-17")).as("la noche sigue con otro lote").isEmpty();
        }
    }
}
