package com.bibliotecaah.biblioteca.integracion;

import com.bibliotecaah.biblioteca.OpenLibraryFalso;
import com.bibliotecaah.biblioteca.PostgresDeVerdad;
import com.bibliotecaah.biblioteca.client.OpenLibraryClient;
import com.bibliotecaah.biblioteca.service.impl.TareaMetadatos;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MvcResult;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

/**
 * (0.7.0) «Completar datos» con Open Library (contra OpenLibraryFalso: nunca sale a internet) y sagas.
 * Nada se guarda al buscar; aplicar solo escribe lo elegido, en la obra de TU ejemplar (una por ejemplar): el
 * mismo libro de otro usuario no cambia.
 */
@DisplayName("0.7.0: completar datos con Open Library y sagas")
class DatosYSagas070Test extends PostgresDeVerdad {

    @Autowired private TareaMetadatos metadatos;
    @Autowired private OpenLibraryClient openLibrary;

    private JsonNode objeto(JsonNode r) {
        assertThat(r.get("correct").asBoolean()).as(r.toString()).isTrue();
        return r.get("object");
    }

    private String libro(long usuario, String nombre, Map<String, Object> datos) throws Exception {
        String id = subirLibro(usuario, nombre).get("id").asText();
        if (!datos.isEmpty()) {
            Map<String, Object> cuerpo = new HashMap<>(datos);
            cuerpo.put("id", id);
            objeto(pedir(usuario, "/v1/libros/save", cuerpo));
        }
        return id;
    }

    private JsonNode ficha(long usuario, String id) throws Exception {
        return pedir(usuario, "/v1/libros/get/" + id).get("object");
    }

    private MvcResult portada(long usuario, String id) throws Exception {
        return mvc.perform(get("/biblioteca/v1/portadas/" + id + ".jpg").contextPath("/biblioteca")
                .param("t", token(usuario))).andReturn();
    }

    @Nested
    @DisplayName("Buscar datos")
    class Buscar {

        @Test
        @DisplayName("por titulo y autor: el candidato trae todo, sin guardar nada y sin mandar nada del usuario")
        void porTitulo() throws Exception {
            String id = libro(ANDERSON, "faro.epub", Map.of("titulo", "La casa del faro", "autores", List.of("Ana Pérez")));
            JsonNode c = objeto(pedir(ANDERSON, "/v1/libros/datos/buscar/" + id)).get(0);

            assertThat(c.get("titulo").asText()).isEqualTo("La casa del faro");
            assertThat(c.get("subtitulo").asText()).isEqualTo("una historia de mareas");
            assertThat(c.get("autores").get(0).asText()).isEqualTo("Ana Pérez");
            assertThat(c.get("anio").asInt()).isEqualTo(1901);
            assertThat(c.get("editorial").asText()).isEqualTo("Editorial del Puerto");
            assertThat(c.get("isbn").asText()).isEqualTo("9780306406157");
            assertThat(c.get("sinopsis").asText()).as("sin la cola de enlaces de Open Library")
                    .isEqualTo("Una farera cuenta las mareas.");
            assertThat(c.get("saga").asText()).isEqualTo("Saga del faro");
            assertThat(c.get("numeroSaga").decimalValue()).isEqualByComparingTo("2");
            assertThat(c.get("portadaId").asLong()).isEqualTo(42);
            assertThat(c.get("portadaMiniatura").asText()).startsWith("data:image/jpeg;base64,");
            assertThat(c.get("generos")).isNotEmpty();

            JsonNode f = ficha(ANDERSON, id);
            assertThat(f.get("fuenteMetadatos").asText()).as("buscar no guarda").isEqualTo("MANUAL");
            assertThat(f.get("saga").isNull()).isTrue();
            assertThat(f.get("portadaPropia").asBoolean()).isFalse();

            String busqueda = OPEN_LIBRARY.peticiones().get(0);
            assertThat(busqueda).startsWith("/search.json").contains("title=La casa del faro", "author=Ana Pérez")
                    .doesNotContain("isbn=", "biblioteca.ah", "Bearer");
        }

        @Test
        @DisplayName("con ISBN se busca por ISBN y, si no da nada, por titulo")
        void porIsbn() throws Exception {
            String id = libro(ANDERSON, "isbn.epub", Map.of("titulo", "La casa del faro", "isbn", "0-000-00000-0"));
            assertThat(objeto(pedir(ANDERSON, "/v1/libros/datos/buscar/" + id))).hasSize(1);
            List<String> busquedas = OPEN_LIBRARY.peticiones().stream().filter(p -> p.startsWith("/search.json")).toList();
            assertThat(busquedas).hasSize(2);
            assertThat(busquedas.get(0)).contains("isbn=0000000000").doesNotContain("title=");
            assertThat(busquedas.get(1)).contains("title=La casa del faro");
        }

        @Test
        @DisplayName("Open Library caido: 503 con mensaje claro, nunca 500")
        void caido() throws Exception {
            String id = libro(ANDERSON, "caido.epub", Map.of());
            OPEN_LIBRARY.modo(OpenLibraryFalso.Modo.ERROR_500);
            JsonNode r = pedir(ANDERSON, "/v1/libros/datos/buscar/" + id);
            assertThat(r.get("correct").asBoolean()).isFalse();
            assertThat(r.get("errorCode").asInt()).isEqualTo(503);
            assertThat(r.get("message").asText()).contains("Open Library");
        }

        @Test
        @DisplayName("sin resultados: lista vacia")
        void vacio() throws Exception {
            String id = libro(ANDERSON, "vacio.epub", Map.of());
            OPEN_LIBRARY.modo(OpenLibraryFalso.Modo.VACIO);
            assertThat(objeto(pedir(ANDERSON, "/v1/libros/datos/buscar/" + id))).isEmpty();
        }

        @Test
        @DisplayName("el libro de otro usuario no se puede buscar (no existe para ti)")
        void ajeno() throws Exception {
            String id = libro(SAMY, "ajeno.epub", Map.of());
            JsonNode r = pedir(ANDERSON, "/v1/libros/datos/buscar/" + id);
            assertThat(r.get("correct").asBoolean()).isFalse();
            assertThat(r.get("errorCode").asInt()).isEqualTo(102);
            assertThat(OPEN_LIBRARY.peticiones()).isEmpty();
        }
    }

    @Nested
    @DisplayName("Aplicar datos")
    class Aplicar {

        private JsonNode aplicar(long usuario, String id, Map<String, Object> datos, Long portadaId) throws Exception {
            Map<String, Object> d = new HashMap<>(datos);
            d.put("id", id);
            Map<String, Object> cuerpo = new HashMap<>();
            cuerpo.put("datos", d);
            if (portadaId != null) cuerpo.put("portadaId", portadaId);
            return pedir(usuario, "/v1/libros/datos/aplicar", cuerpo);
        }

        @Test
        @DisplayName("solo lo elegido, con la portada propia; el mismo archivo de Samy no cambia")
        void loElegido() throws Exception {
            String mio = libro(ANDERSON, "comun.epub", Map.of("titulo", "faro"));
            String deSamy = subir(SAMY, "comun.epub", epub("comun.epub")).get("object").get(0).get("id").asText();

            JsonNode e = objeto(aplicar(ANDERSON, mio, Map.of("titulo", "La casa del faro", "anio", 1901,
                    "saga", "Saga del faro", "numeroSaga", 2), 42L));
            assertThat(e.get("titulo").asText()).isEqualTo("La casa del faro");
            assertThat(e.get("anio").asInt()).isEqualTo(1901);
            assertThat(e.get("editorial").isNull()).as("no elegida").isTrue();
            assertThat(e.get("saga").asText()).isEqualTo("Saga del faro");
            assertThat(e.get("numeroSaga").decimalValue()).isEqualByComparingTo("2");
            assertThat(e.get("portadaPropia").asBoolean()).isTrue();
            assertThat(e.get("fuenteMetadatos").asText()).isEqualTo("OPEN_LIBRARY");

            MvcResult p = portada(ANDERSON, mio);
            assertThat(p.getResponse().getStatus()).isEqualTo(200);
            assertThat(p.getResponse().getContentType()).isEqualTo("image/jpeg");
            assertThat(p.getResponse().getContentAsByteArray()).isEqualTo(OpenLibraryFalso.JPEG);

            JsonNode suyo = ficha(SAMY, deSamy);
            assertThat(suyo.get("titulo").asText()).isNotEqualTo("La casa del faro");
            assertThat(suyo.get("saga").isNull()).isTrue();
            assertThat(suyo.get("portadaPropia").asBoolean()).isFalse();
            assertThat(portada(SAMY, deSamy).getResponse().getStatus()).isEqualTo(404);
            assertThat(portada(SAMY, mio).getResponse().getStatus()).as("la portada de otro no existe para ti")
                    .isEqualTo(404);
        }

        @Test
        @DisplayName("si la portada no llega no se guarda nada")
        void portadaRota() throws Exception {
            String id = libro(ANDERSON, "rota.epub", Map.of("titulo", "faro"));
            OPEN_LIBRARY.modo(OpenLibraryFalso.Modo.PORTADA_ROTA);
            JsonNode r = aplicar(ANDERSON, id, Map.of("titulo", "La casa del faro"), 42L);
            assertThat(r.get("errorCode").asInt()).isEqualTo(503);
            JsonNode f = ficha(ANDERSON, id);
            assertThat(f.get("titulo").asText()).isEqualTo("faro");
            assertThat(f.get("portadaPropia").asBoolean()).isFalse();
        }

        @Test
        @DisplayName("sin nada elegido, 120; estado y favorito se ignoran")
        void sinNada() throws Exception {
            String id = libro(ANDERSON, "nada.epub", Map.of());
            JsonNode r = aplicar(ANDERSON, id, Map.of("estado", "LEIDO", "favorito", true), null);
            assertThat(r.get("errorCode").asInt()).isEqualTo(120);
            assertThat(ficha(ANDERSON, id).get("estado").asText()).isNotEqualTo("LEIDO");
        }

        @Test
        @DisplayName("borrar un deseo con portada propia borra su portada")
        void borrarDeseo() throws Exception {
            String id = objeto(pedir(ANDERSON, "/v1/libros/deseo", Map.of("titulo", "La casa del faro"))).get("id")
                    .asText();
            objeto(aplicar(ANDERSON, id, Map.of(), 42L));
            Path fichero;
            try (var s = Files.list(DATOS.resolve("portadas"))) {
                fichero = s.findFirst().orElseThrow();
            }
            objeto(pedir(ANDERSON, "/v1/libros/delete/" + id));
            assertThat(fichero).doesNotExist();
        }
    }

    @Nested
    @DisplayName("Sagas")
    class Sagas {

        @Test
        @DisplayName("filtro y orden por saga (1.5 entre el 1 y el 2), facetas y numero que se va con la saga")
        void ordenYFiltro() throws Exception {
            String dos = libro(ANDERSON, "dos.epub", Map.of("titulo", "Dos", "saga", "Saga del faro", "numeroSaga", 2));
            String uno = libro(ANDERSON, "uno.epub", Map.of("titulo", "Uno", "saga", "saga del faro", "numeroSaga", 1));
            String medio = libro(ANDERSON, "medio.epub", Map.of("titulo", "Medio", "saga", "Saga del faro",
                    "numeroSaga", 1.5));
            libro(ANDERSON, "suelto.epub", Map.of("titulo", "Suelto"));
            libro(SAMY, "de-samy.epub", Map.of("titulo", "Otro", "saga", "Saga del faro", "numeroSaga", 3));

            JsonNode lista = objeto(pedir(ANDERSON, "/v1/libros/all",
                    Map.of("sagas", List.of("SAGA DEL FARO"), "orden", "SAGA"))).get("list");
            List<String> ids = new ArrayList<>();
            lista.forEach(l -> ids.add(l.get("id").asText()));
            assertThat(ids).containsExactly(uno, medio, dos);

            JsonNode sagas = objeto(pedir(ANDERSON, "/v1/libros/facetas", Map.of())).get("sagas");
            assertThat(sagas).hasSize(1);
            assertThat(sagas.get(0).get("n").asInt()).isEqualTo(3);

            Map<String, Object> sinSaga = new HashMap<>();
            sinSaga.put("id", dos);
            sinSaga.put("saga", null);
            JsonNode suelto = objeto(pedir(ANDERSON, "/v1/libros/save", sinSaga));
            assertThat(suelto.get("saga").isNull()).isTrue();
            assertThat(suelto.get("numeroSaga").isNull()).as("sin saga no hay numero").isTrue();
        }

        @Test
        @DisplayName("numero de saga fuera de rango o ISBN imposible: 120")
        void invalidos() throws Exception {
            String id = libro(ANDERSON, "mal.epub", Map.of());
            assertThat(pedir(ANDERSON, "/v1/libros/save", Map.of("id", id, "saga", "S", "numeroSaga", -1))
                    .get("errorCode").asInt()).isEqualTo(120);
            assertThat(pedir(ANDERSON, "/v1/libros/save", Map.of("id", id, "isbn", "123")).get("errorCode").asInt())
                    .isEqualTo(120);
            assertThat(objeto(pedir(ANDERSON, "/v1/libros/save", Map.of("id", id, "isbn", "978-0-306-40615-7")))
                    .get("isbn").asText()).isEqualTo("9780306406157");
        }

        @Test
        @DisplayName("la saga del OPF llega con los metadatos del taller")
        void delArchivo() throws Exception {
            JsonNode a = subirLibro(ANDERSON, "opf.epub");
            marcarListo(uuid(a.get("archivoId")), 2, "{\"titulo\":\"La casa del faro\",\"autores\":[\"Ana Pérez\"],"
                    + "\"saga\":\"Saga del faro\",\"numeroSaga\":\"2\"}");
            metadatos.revisar();
            JsonNode f = ficha(ANDERSON, a.get("id").asText());
            assertThat(f.get("saga").asText()).isEqualTo("Saga del faro");
            assertThat(f.get("numeroSaga").decimalValue()).isEqualByComparingTo("2");
        }
    }

    @Nested
    @DisplayName("Revision 0.7.1")
    class Revision071 {

        @Test
        @DisplayName("la portada: redirecciones solo dentro de Open Library, y nunca mas de 5 MB")
        void portadaSegura() {
            assertThat(openLibrary.portada(44, 'L')).as("redirige a otra portada suya").isEqualTo(OpenLibraryFalso.JPEG);
            assertThat(openLibrary.portada(43, 'L')).as("redirige fuera: no se sigue").isNull();
            assertThat(OPEN_LIBRARY.peticiones()).noneMatch(p -> p.contains("robada"));
            assertThat(openLibrary.portada(45, 'L')).as("dice que pesa mas de 5 MB").isNull();
            assertThat(openLibrary.portada(46, 'L')).as("pesa mas de 5 MB sin decirlo").isNull();
        }

        @Test
        @DisplayName("la URL de la portada propia cambia al aplicar otra (portadaVersion)")
        void versionDePortada() throws Exception {
            String id = libro(ANDERSON, "version.epub", Map.of("titulo", "faro"));
            assertThat(ficha(ANDERSON, id).get("portadaVersion").isNull()).as("sin portada propia").isTrue();
            JsonNode e = objeto(pedir(ANDERSON, "/v1/libros/datos/aplicar",
                    Map.of("datos", Map.of("id", id, "titulo", "La casa del faro"), "portadaId", 42L)));
            assertThat(e.get("portadaVersion").asLong()).isPositive();
            assertThat(ficha(ANDERSON, id).get("portadaVersion").asLong()).isEqualTo(e.get("portadaVersion").asLong());
        }

        @Test
        @DisplayName("«Ya lo tengo»: la portada propia del deseo pasa al libro (el fichero se mueve tras confirmar)")
        void portadaDelDeseo() throws Exception {
            String deseo = objeto(pedir(ANDERSON, "/v1/libros/deseo", Map.of("titulo", "La casa del faro")))
                    .get("id").asText();
            objeto(pedir(ANDERSON, "/v1/libros/datos/aplicar", Map.of("datos", Map.of("id", deseo), "portadaId", 42L)));
            var req = org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                    .multipart("/biblioteca/v1/libros/subir")
                    .file(new org.springframework.mock.web.MockMultipartFile("archivos", "llego.epub",
                            "application/epub+zip", epub("llego.epub")));
            req.contextPath("/biblioteca").param("deseoId", deseo).header("Authorization", bearer(ANDERSON));
            JsonNode r = json.readTree(mvc.perform(req).andReturn().getResponse()
                    .getContentAsString(java.nio.charset.StandardCharsets.UTF_8));
            String libro = r.get("object").get(0).get("id").asText();
            assertThat(ficha(ANDERSON, libro).get("portadaPropia").asBoolean()).isTrue();
            MvcResult p = portada(ANDERSON, libro);
            assertThat(p.getResponse().getStatus()).isEqualTo(200);
            assertThat(p.getResponse().getContentAsByteArray()).isEqualTo(OpenLibraryFalso.JPEG);
        }

        @Test
        @DisplayName("un deseo con un ISBN que no es ISBN-10/13 se rechaza (120); con guiones se normaliza")
        void isbnDelDeseo() throws Exception {
            JsonNode malo = pedir(ANDERSON, "/v1/libros/deseo", Map.of("titulo", "Un deseo", "isbn", "pendiente"));
            assertThat(malo.get("errorCode").asInt()).isEqualTo(120);
            JsonNode bueno = objeto(pedir(ANDERSON, "/v1/libros/deseo",
                    Map.of("titulo", "Otro deseo", "isbn", "978-0-306-40615-7")));
            assertThat(bueno.get("isbn").asText()).isEqualTo("9780306406157");
        }
    }
}
