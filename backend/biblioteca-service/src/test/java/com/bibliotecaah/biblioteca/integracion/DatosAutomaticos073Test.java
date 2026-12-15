package com.bibliotecaah.biblioteca.integracion;

import com.bibliotecaah.biblioteca.PostgresDeVerdad;
import com.bibliotecaah.biblioteca.WikidataFalso;
import com.bibliotecaah.biblioteca.client.OpenLibraryAutomatico;
import com.bibliotecaah.biblioteca.client.WikidataClient;
import com.bibliotecaah.biblioteca.service.impl.TareaCompletarDatos;
import com.bibliotecaah.biblioteca.service.impl.TareaMetadatos;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * (0.7.3) Sagas con Wikidata (contra WikidataFalso y OpenLibraryFalso: nunca sale a internet), el ISBN solo de una
 * edicion en el idioma del libro, las colecciones editoriales que no son sagas y la coherencia entre hermanos.
 */
@DisplayName("0.7.3: sagas con Wikidata")
class DatosAutomaticos073Test extends PostgresDeVerdad {

    @Autowired private TareaMetadatos metadatos;
    @Autowired private TareaCompletarDatos completar;
    @Autowired private OpenLibraryAutomatico automatico;
    @Autowired private WikidataClient wikidata;

    @BeforeEach
    void sinCache() {
        automatico.olvidar();
        wikidata.olvidar();
    }

    private String libro(long usuario, String nombre, String metadatosJson) throws Exception {
        JsonNode a = subirLibro(usuario, nombre);
        marcarListo(uuid(a.get("archivoId")), 2, metadatosJson);
        metadatos.revisar();
        return a.get("id").asText();
    }

    /** Un libro de antes de la 0.7.2 (solo lo completa el lote del admin). */
    private String viejo(long usuario, String nombre, String metadatosJson) throws Exception {
        String id = libro(usuario, nombre, metadatosJson);
        jdbc.update("UPDATE bah_lib_obra SET datos_pendientes = FALSE");
        return id;
    }

    private static String meta(String titulo, String autor, String idioma) {
        return "{\"titulo\":\"" + titulo + "\",\"autores\":[\"" + autor + "\"]"
                + (idioma == null ? "" : ",\"idioma\":\"" + idioma + "\"") + "}";
    }

    private JsonNode ficha(long usuario, String id) throws Exception {
        return pedir(usuario, "/v1/libros/get/" + id).get("object");
    }

    private JsonNode objeto(JsonNode r) {
        assertThat(r.get("correct").asBoolean()).as(r.toString()).isTrue();
        return r.get("object");
    }

    private JsonNode admin(String ruta, Object cuerpo) throws Exception {
        var req = post("/biblioteca" + ruta).contextPath("/biblioteca").contentType(MediaType.APPLICATION_JSON)
                .header("X-Mantenimiento", SECRETO).with(r -> {
                    r.setRemoteAddr("127.0.0.1");
                    return r;
                });
        if (cuerpo != null) req.content(json.writeValueAsString(cuerpo));
        MvcResult r = mvc.perform(req).andReturn();
        assertThat(r.getResponse().getStatus()).isEqualTo(200);
        return objeto(json.readTree(r.getResponse().getContentAsString(StandardCharsets.UTF_8)));
    }

    private JsonNode esperar(String lote) throws Exception {
        for (int i = 0; i < 200; i++) {
            JsonNode l = admin("/v1/admin/datos/lote/" + lote, null);
            String estado = l.get("estado").asText();
            if (!estado.equals("ENSAYANDO") && !estado.equals("APLICANDO")) return l;
            Thread.sleep(50);
        }
        throw new AssertionError("El lote " + lote + " no termino");
    }

    private JsonNode enInforme(JsonNode lote, String ejemplarId) {
        for (JsonNode p : lote.get("informe").get("libros")) {
            if (p.get("ejemplarId").asText().equals(ejemplarId)) return p;
        }
        throw new AssertionError("El libro " + ejemplarId + " no esta en el informe: " + lote.get("informe"));
    }

    @Nested
    @DisplayName("Saga de Wikidata")
    class DeWikidata {

        @Test
        @DisplayName("al subir: saga, numero y total («Libro 2 de 3») de Wikidata; Wikidata manda sobre Open Library")
        void alSubir() throws Exception {
            String id = libro(ANDERSON, "ocaso.epub", meta("La torre del ocaso", "Lucía Marín", "es"));
            completar.revisar();

            JsonNode f = ficha(ANDERSON, id);
            assertThat(f.get("saga").asText()).isEqualTo("Las torres de ceniza");
            assertThat(f.get("numeroSaga").decimalValue()).isEqualByComparingTo("2");
            assertThat(f.get("totalSaga").asInt()).as("la precuela 0,5 no cuenta").isEqualTo(3);
            assertThat(WIKIDATA.consultas()).isNotEmpty()
                    .allMatch(c -> !c.contains("Anderson") && !c.contains("@"));
        }

        @Test
        @DisplayName("titulo en español que Wikidata solo tiene en ingles: se encuentra por el autor (y una pelicula homonima no cuenta)")
        void porElAutor() throws Exception {
            OPEN_LIBRARY.modo(com.bibliotecaah.biblioteca.OpenLibraryFalso.Modo.VACIO);
            String id = libro(ANDERSON, "noche.epub", meta("El Nightfall", "Lucía Marín", "es"));
            completar.revisar();
            JsonNode f = ficha(ANDERSON, id);
            assertThat(f.get("saga").asText()).isEqualTo("Las torres de ceniza");
            assertThat(f.get("numeroSaga").decimalValue()).isEqualByComparingTo("3");
            assertThat(f.get("totalSaga").asInt()).isEqualTo(3);
            assertThat(WIKIDATA.consultas()).anyMatch(c -> c.contains("haswbstatement:P50=Q800001"));
        }

        @Test
        @DisplayName("una coleccion editorial o una «serie» de autores distintos sin numero no es saga")
        void noSonSaga() throws Exception {
            OPEN_LIBRARY.modo(com.bibliotecaah.biblioteca.OpenLibraryFalso.Modo.VACIO);
            String coleccion = libro(ANDERSON, "col.epub", meta("Un libro de colección", "Rosa Gil", "es"));
            String relato = libro(ANDERSON, "rel.epub", meta("Relato de agosto", "Pablo Sanz", "es"));
            completar.revisar();
            assertThat(ficha(ANDERSON, coleccion).get("saga").isNull()).isTrue();
            assertThat(ficha(ANDERSON, relato).get("saga").isNull()).isTrue();
        }

        @Test
        @DisplayName("Wikidata caido: el libro se completa igual con Open Library (sin saga de Wikidata)")
        void wikidataCaido() throws Exception {
            WIKIDATA.modo(WikidataFalso.Modo.ERROR_500);
            String id = libro(ANDERSON, "ocaso.epub", meta("La torre del ocaso", "Lucía Marín", "es"));
            completar.revisar();
            JsonNode f = ficha(ANDERSON, id);
            assertThat(f.get("saga").isNull()).isTrue();
            assertThat(f.get("totalSaga").isNull()).isTrue();

            WIKIDATA.modo(WikidataFalso.Modo.BIEN);
            assertThat(wikidata.sagaDe("La torre del ocaso", List.of("Lucía Marín")))
                    .as("el fallo no se queda en la cache").isPresent();
        }

        @Test
        @DisplayName("cambiar a mano el nombre de la saga quita el total (era de la otra saga)")
        void renombrarQuitaElTotal() throws Exception {
            String id = libro(ANDERSON, "ocaso.epub", meta("La torre del ocaso", "Lucía Marín", "es"));
            completar.revisar();
            objeto(pedir(ANDERSON, "/v1/libros/save", Map.of("id", id, "saga", "Las torres de ceniza")));
            assertThat(ficha(ANDERSON, id).get("totalSaga").asInt()).as("el mismo nombre lo deja").isEqualTo(3);
            objeto(pedir(ANDERSON, "/v1/libros/save", Map.of("id", id, "saga", "Otra saga")));
            assertThat(ficha(ANDERSON, id).get("totalSaga").isNull()).isTrue();
        }
    }

    @Nested
    @DisplayName("ISBN y colecciones de Open Library")
    class DeOpenLibrary {

        @Test
        @DisplayName("ISBN solo de una edicion en el idioma del libro; sin idioma del libro, solo en español")
        void isbnPorIdioma() throws Exception {
            OPEN_LIBRARY.idiomaEdicion("fre");
            String frances = libro(ANDERSON, "faro.epub", meta("La casa del faro", "Ana Pérez", null));
            completar.revisar();
            JsonNode f = ficha(ANDERSON, frances);
            assertThat(f.get("isbn").isNull()).as("edicion francesa para un libro sin idioma").isTrue();
            assertThat(f.get("editorial").asText()).as("lo demas si se rellena").isEqualTo("Editorial del Puerto");

            limpiarTodo();
            automatico.olvidar();
            OPEN_LIBRARY.idiomaEdicion(null);
            String sinIdioma = libro(ANDERSON, "faro.epub", meta("La casa del faro", "Ana Pérez", "es"));
            completar.revisar();
            assertThat(ficha(ANDERSON, sinIdioma).get("isbn").isNull()).as("la edicion no dice su idioma").isTrue();

            limpiarTodo();
            automatico.olvidar();
            OPEN_LIBRARY.idiomaEdicion("eng");
            String ingles = libro(ANDERSON, "faro.epub", meta("La casa del faro", "Ana Pérez", "en"));
            completar.revisar();
            assertThat(ficha(ANDERSON, ingles).get("isbn").asText()).as("libro en ingles, edicion en ingles")
                    .isEqualTo("9780306406157");
        }

        @Test
        @DisplayName("la «serie» de la edicion que es una coleccion editorial («Histórica») no se pone como saga")
        void coleccionDeOpenLibrary() throws Exception {
            OPEN_LIBRARY.serieEdicion("Histórica");
            String id = libro(ANDERSON, "faro.epub", meta("La casa del faro", "Ana Pérez", "es"));
            completar.revisar();
            JsonNode f = ficha(ANDERSON, id);
            assertThat(f.get("saga").isNull()).isTrue();
            assertThat(f.get("isbn").asText()).isEqualTo("9780306406157");

            JsonNode c = objeto(pedir(ANDERSON, "/v1/libros/datos/buscar/" + id)).get(0);
            assertThat(c.get("saga").isNull()).as("tampoco en «Buscar datos»").isTrue();
        }
    }

    @Nested
    @DisplayName("Coherencia en el lote")
    class Coherencia {

        @Test
        @DisplayName("una saga del titulo encuentra su serie en Wikidata: saga, numero y total para el y sus hermanos")
        void hermanos() throws Exception {
            OPEN_LIBRARY.modo(com.bibliotecaah.biblioteca.OpenLibraryFalso.Modo.VACIO);
            String quieto = viejo(ANDERSON, "quieto.epub", meta("El mar quieto (Saga del mar, #1)", "Tomás Ruiz", "es"));
            String bravo = viejo(ANDERSON, "bravo.epub", meta("El mar bravo", "Tomás Ruiz", "es"));
            String ajeno = viejo(ANDERSON, "ajeno.epub", meta("El mar bravo", "Otra Persona", "es"));
            String deSamy = viejo(SAMY, "samy.epub", meta("El mar lejano", "Tomás Ruiz", "es"));

            JsonNode lote = esperar(admin("/v1/admin/datos/ensayar", Map.of("usuarios", List.of(ANDERSON)))
                    .get("id").asText());
            assertThat(lote.get("estado").asText()).isEqualTo("ENSAYO");
            JsonNode p1 = enInforme(lote, quieto);
            assertThat(p1.get("sagaFuente").asText()).as("Wikidata la confirma y manda sobre el titulo").isEqualTo("WIKIDATA");
            assertThat(p1.get("rellenar").get("saga").asText()).isEqualTo("Saga del mar");
            assertThat(p1.get("rellenar").get("numeroSaga").decimalValue()).isEqualByComparingTo("1");
            assertThat(p1.get("rellenar").get("totalSaga").asInt()).isEqualTo(3);
            JsonNode p2 = enInforme(lote, bravo);
            assertThat(p2.get("sagaFuente").asText()).isEqualTo("WIKIDATA");
            assertThat(p2.get("rellenar").get("saga").asText()).isEqualTo("Saga del mar");
            assertThat(p2.get("rellenar").get("numeroSaga").decimalValue()).isEqualByComparingTo("2");
            assertThat(p2.get("totalSaga").asInt()).isEqualTo(3);
            assertThat(lote.get("informe").get("libros")).as("otro autor con el mismo titulo: nada")
                    .noneMatch(p -> p.get("ejemplarId").asText().equals(ajeno));
            assertThat(lote.get("informe").get("resumen").get("sagas").get("WIKIDATA").asInt()).isEqualTo(2);
            assertThat(ficha(ANDERSON, bravo).get("saga").isNull()).as("el ensayo no toca nada").isTrue();

            esperar(admin("/v1/admin/datos/aplicar", Map.of("lote", lote.get("id").asText())).get("id").asText());
            JsonNode f = ficha(ANDERSON, bravo);
            assertThat(f.get("saga").asText()).isEqualTo("Saga del mar");
            assertThat(f.get("numeroSaga").decimalValue()).isEqualByComparingTo("2");
            assertThat(f.get("totalSaga").asInt()).isEqualTo(3);
            assertThat(ficha(ANDERSON, quieto).get("totalSaga").asInt()).isEqualTo(3);
            assertThat(ficha(SAMY, deSamy).get("saga").isNull()).as("Samy no se pidio").isTrue();

            admin("/v1/admin/datos/deshacer/" + lote.get("id").asText(), null);
            JsonNode d = ficha(ANDERSON, bravo);
            assertThat(d.get("saga").isNull()).isTrue();
            assertThat(d.get("totalSaga").isNull()).as("el total tambien se deshace").isTrue();
        }

        @Test
        @DisplayName("si el usuario cambia la saga entre el ensayo y aplicar, el total (de la otra saga) no se pone")
        void totalDeOtraSaga() throws Exception {
            OPEN_LIBRARY.modo(com.bibliotecaah.biblioteca.OpenLibraryFalso.Modo.VACIO);
            String bravo = viejo(ANDERSON, "bravo.epub", meta("El mar bravo", "Tomás Ruiz", "es"));
            viejo(ANDERSON, "quieto.epub", meta("El mar quieto (Saga del mar, #1)", "Tomás Ruiz", "es"));
            JsonNode lote = esperar(admin("/v1/admin/datos/ensayar", Map.of("usuarios", List.of(ANDERSON)))
                    .get("id").asText());
            objeto(pedir(ANDERSON, "/v1/libros/save", Map.of("id", bravo, "saga", "Mi saga")));
            esperar(admin("/v1/admin/datos/aplicar", Map.of("lote", lote.get("id").asText())).get("id").asText());
            JsonNode f = ficha(ANDERSON, bravo);
            assertThat(f.get("saga").asText()).isEqualTo("Mi saga");
            assertThat(f.get("totalSaga").isNull()).isTrue();
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM bah_lib_obra WHERE total_saga IS NOT NULL "
                    + "AND saga = 'Mi saga'", Integer.class)).isZero();
        }
    }
}
