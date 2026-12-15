package com.bibliotecaah.biblioteca.integracion;

import com.bibliotecaah.biblioteca.OpenLibraryFalso;
import com.bibliotecaah.biblioteca.PostgresDeVerdad;
import com.bibliotecaah.biblioteca.client.OpenLibraryAutomatico;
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
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * (0.7.2) Datos automaticos, contra OpenLibraryFalso (nunca sale a internet): al subir un libro se rellenan SOLO
 * sus huecos (confianza alta) o queda una sugerencia (media); «completar biblioteca» del admin ensaya sin tocar
 * nada, aplica exactamente el ensayo, es idempotente y se deshace sin pisar lo que el usuario cambio despues.
 */
@DisplayName("0.7.2: datos automaticos")
class DatosAutomaticos072Test extends PostgresDeVerdad {

    private static final String FARO = "{\"titulo\":\"La casa del faro\",\"autores\":[\"Ana Pérez\"]}";

    @Autowired private TareaMetadatos metadatos;
    @Autowired private TareaCompletarDatos completar;
    @Autowired private OpenLibraryAutomatico automatico;

    @BeforeEach
    void sinCache() {
        automatico.olvidar();
    }

    /** Sube un EPUB, lo deja LISTO con esos metadatos y los aplica (como al terminar el taller). */
    private String libro(long usuario, String nombre, String metadatosJson, boolean conPortada) throws Exception {
        JsonNode a = subirLibro(usuario, nombre);
        UUID archivo = uuid(a.get("archivoId"));
        marcarListo(archivo, 2, metadatosJson);
        if (!conPortada) jdbc.update("UPDATE bah_lib_archivo SET tiene_portada = FALSE WHERE id = ?", archivo);
        metadatos.revisar();
        return a.get("id").asText();
    }

    private JsonNode ficha(long usuario, String id) throws Exception {
        return pedir(usuario, "/v1/libros/get/" + id).get("object");
    }

    private JsonNode objeto(JsonNode r) {
        assertThat(r.get("correct").asBoolean()).as(r.toString()).isTrue();
        return r.get("object");
    }

    private boolean pendiente(String ejemplarId) {
        return Boolean.TRUE.equals(jdbc.queryForObject("SELECT o.datos_pendientes FROM bah_lib_obra o "
                + "JOIN bah_lib_ejemplar e ON e.obra_id = o.id WHERE e.id = ?", Boolean.class, UUID.fromString(ejemplarId)));
    }

    /** Peticion de mantenimiento como la del script de ops/: desde dentro (127.0.0.1) con la cabecera. */
    private MvcResult mantenimiento(String ruta, Object cuerpo, String ip, String clave) throws Exception {
        var req = post("/biblioteca" + ruta).contextPath("/biblioteca").contentType(MediaType.APPLICATION_JSON)
                .with(r -> {
                    r.setRemoteAddr(ip);
                    return r;
                });
        if (clave != null) req.header("X-Mantenimiento", clave);
        if (cuerpo != null) req.content(json.writeValueAsString(cuerpo));
        return mvc.perform(req).andReturn();
    }

    private JsonNode admin(String ruta, Object cuerpo) throws Exception {
        MvcResult r = mantenimiento(ruta, cuerpo, "127.0.0.1", SECRETO);
        assertThat(r.getResponse().getStatus()).isEqualTo(200);
        return objeto(json.readTree(r.getResponse().getContentAsString(StandardCharsets.UTF_8)));
    }

    /** Espera a que el lote salga de ENSAYANDO/APLICANDO. */
    private JsonNode esperar(String lote) throws Exception {
        for (int i = 0; i < 200; i++) {
            JsonNode l = admin("/v1/admin/datos/lote/" + lote, null);
            String estado = l.get("estado").asText();
            if (!estado.equals("ENSAYANDO") && !estado.equals("APLICANDO")) return l;
            Thread.sleep(50);
        }
        throw new AssertionError("El lote " + lote + " no termino");
    }

    private JsonNode ensayar(List<Long> usuarios) throws Exception {
        return esperar(admin("/v1/admin/datos/ensayar", Map.of("usuarios", usuarios)).get("id").asText());
    }

    @Nested
    @DisplayName("Al subir un libro")
    class AlSubir {

        @Test
        @DisplayName("coincidencia segura: rellena solo los huecos (año del archivo intacto), saga y fuente")
        void rellenaHuecos() throws Exception {
            String id = libro(ANDERSON, "faro.epub",
                    "{\"titulo\":\"La casa del faro\",\"autores\":[\"Ana Pérez\"],\"anio\":1999}", true);
            assertThat(pendiente(id)).isTrue();

            completar.revisar();

            JsonNode f = ficha(ANDERSON, id);
            assertThat(f.get("anio").asInt()).as("lo que ya tenia no se pisa").isEqualTo(1999);
            assertThat(f.get("editorial").asText()).isEqualTo("Editorial del Puerto");
            assertThat(f.get("isbn").asText()).isEqualTo("9780306406157");
            assertThat(f.get("sinopsis").asText()).isEqualTo("Una farera cuenta las mareas.");
            assertThat(f.get("saga").asText()).isEqualTo("Saga del faro");
            assertThat(f.get("numeroSaga").decimalValue()).isEqualByComparingTo("2");
            assertThat(f.get("fuenteMetadatos").asText()).isEqualTo("OPEN_LIBRARY");
            assertThat(f.get("portadaPropia").asBoolean()).as("un EPUB con portada de verdad la conserva").isFalse();
            assertThat(pendiente(id)).isFalse();
            assertThat(OPEN_LIBRARY.peticiones()).noneMatch(p -> p.startsWith("/b/"));

            int antes = OPEN_LIBRARY.peticiones().size();
            completar.revisar();
            assertThat(OPEN_LIBRARY.peticiones()).as("ya revisado: no vuelve a preguntar").hasSize(antes);
        }

        @Test
        @DisplayName("portada automatica (sin portada): se usa la de Open Library como portada propia")
        void portadaFea() throws Exception {
            String id = libro(ANDERSON, "fea.epub", FARO, false);
            completar.revisar();

            JsonNode f = ficha(ANDERSON, id);
            assertThat(f.get("portadaPropia").asBoolean()).isTrue();
            MvcResult p = mvc.perform(get("/biblioteca/v1/portadas/" + id + ".jpg").contextPath("/biblioteca")
                    .param("t", token(ANDERSON))).andReturn();
            assertThat(p.getResponse().getContentAsByteArray()).isEqualTo(OpenLibraryFalso.JPEG);
        }

        @Test
        @DisplayName("parecido pero no seguro: no toca nada y deja una sugerencia que se aplica o se descarta")
        void sugerencia() throws Exception {
            String id = libro(ANDERSON, "rojo.epub",
                    "{\"titulo\":\"La casa del faro rojo\",\"autores\":[\"Ana Pérez\"]}", true);
            completar.revisar();

            JsonNode f = ficha(ANDERSON, id);
            assertThat(f.get("editorial").isNull()).isTrue();
            assertThat(f.get("fuenteMetadatos").asText()).isEqualTo("ARCHIVO");

            JsonNode s = objeto(pedir(ANDERSON, "/v1/libros/datos/sugerencia/" + id));
            assertThat(s.get("confianza").asText()).isEqualTo("MEDIA");
            assertThat(s.get("candidato").get("editorial").asText()).isEqualTo("Editorial del Puerto");
            assertThat(s.get("candidato").get("portadaMiniatura").asText()).startsWith("data:image/jpeg;base64,");

            JsonNode ajena = pedir(SAMY, "/v1/libros/datos/sugerencia/" + id);
            assertThat(ajena.get("errorCode").asInt()).as("la de otro no existe para ti").isEqualTo(102);

            objeto(pedir(ANDERSON, "/v1/libros/datos/aplicar",
                    Map.of("datos", Map.of("id", id, "editorial", "Editorial del Puerto"))));
            assertThat(objeto(pedir(ANDERSON, "/v1/libros/datos/sugerencia/" + id)).isNull())
                    .as("aplicar quita la sugerencia").isTrue();
        }

        @Test
        @DisplayName("descartar quita la sugerencia; descartar dos veces dice que no hay")
        void descartar() throws Exception {
            String id = libro(ANDERSON, "rojo2.epub",
                    "{\"titulo\":\"La casa del faro rojo\",\"autores\":[\"Ana Pérez\"]}", true);
            completar.revisar();
            objeto(pedir(ANDERSON, "/v1/libros/datos/descartar/" + id));
            assertThat(objeto(pedir(ANDERSON, "/v1/libros/datos/sugerencia/" + id)).isNull()).isTrue();
            assertThat(pedir(ANDERSON, "/v1/libros/datos/descartar/" + id).get("errorCode").asInt()).isEqualTo(102);
        }

        @Test
        @DisplayName("la saga sale del nombre del archivo, sin Open Library que la sepa")
        void sagaDelNombre() throws Exception {
            OPEN_LIBRARY.modo(OpenLibraryFalso.Modo.VACIO);
            String id = libro(ANDERSON, "Crónicas del Alba, libro 2 - La torre.epub",
                    "{\"titulo\":\"La torre\",\"autores\":[\"Ana Pérez\"]}", true);
            completar.revisar();
            JsonNode f = ficha(ANDERSON, id);
            assertThat(f.get("saga").asText()).isEqualTo("Crónicas del Alba");
            assertThat(f.get("numeroSaga").decimalValue()).isEqualByComparingTo("2");
        }

        @Test
        @DisplayName("con el ajuste apagado no busca nada; el ajuste es de cada usuario")
        void ajusteApagado() throws Exception {
            assertThat(objeto(pedir(ANDERSON, "/v1/libros/datos/ajuste")).get("completarDatos").asBoolean()).isTrue();
            objeto(pedir(ANDERSON, "/v1/libros/datos/ajuste/save", Map.of("completarDatos", false)));
            assertThat(objeto(pedir(ANDERSON, "/v1/libros/datos/ajuste")).get("completarDatos").asBoolean()).isFalse();
            assertThat(objeto(pedir(SAMY, "/v1/libros/datos/ajuste")).get("completarDatos").asBoolean()).isTrue();

            String id = libro(ANDERSON, "apagado.epub", FARO, true);
            completar.revisar();
            assertThat(ficha(ANDERSON, id).get("editorial").isNull()).isTrue();
            assertThat(pendiente(id)).isFalse();
            assertThat(OPEN_LIBRARY.peticiones()).isEmpty();
        }

        @Test
        @DisplayName("Open Library caido: el libro sigue pendiente para la siguiente vuelta")
        void caido() throws Exception {
            String id = libro(ANDERSON, "caido.epub", FARO, true);
            OPEN_LIBRARY.modo(OpenLibraryFalso.Modo.ERROR_500);
            completar.revisar();
            assertThat(pendiente(id)).isTrue();
            OPEN_LIBRARY.modo(OpenLibraryFalso.Modo.BIEN);
            completar.revisar();
            assertThat(ficha(ANDERSON, id).get("editorial").asText()).isEqualTo("Editorial del Puerto");
        }
    }

    @Nested
    @DisplayName("Completar biblioteca (admin)")
    class Lote {

        /** Libros «de antes»: sin la marca de pendiente, como los que ya hay en casa. */
        private String viejo(long usuario, String nombre, String metadatosJson, boolean conPortada) throws Exception {
            String id = libro(usuario, nombre, metadatosJson, conPortada);
            jdbc.update("UPDATE bah_lib_obra SET datos_pendientes = FALSE");
            return id;
        }

        @Test
        @DisplayName("ensayo: informe por libro y NADA cambia; solo los usuarios pedidos")
        void ensayo() throws Exception {
            String mio = viejo(ANDERSON, "faro.epub", FARO, false);
            String deSamy = viejo(SAMY, "faro-samy.epub", FARO, false);

            JsonNode l = ensayar(List.of(ANDERSON));
            assertThat(l.get("estado").asText()).isEqualTo("ENSAYO");
            JsonNode libros = l.get("informe").get("libros");
            assertThat(libros).hasSize(1);
            assertThat(libros.get(0).get("ejemplarId").asText()).isEqualTo(mio);
            assertThat(libros.get(0).get("confianza").asText()).isEqualTo("ALTA");
            assertThat(libros.get(0).get("rellenar").get("editorial").asText()).isEqualTo("Editorial del Puerto");
            assertThat(libros.get(0).get("portadaId").asLong()).isEqualTo(42);
            assertThat(l.get("informe").get("resumen").get("portadas").asInt()).isEqualTo(1);

            JsonNode f = ficha(ANDERSON, mio);
            assertThat(f.get("editorial").isNull()).as("el ensayo no toca nada").isTrue();
            assertThat(f.get("portadaPropia").asBoolean()).isFalse();
            assertThat(OPEN_LIBRARY.peticiones()).as("el ensayo no descarga portadas").noneMatch(p -> p.startsWith("/b/"));
            assertThat(ficha(SAMY, deSamy).get("editorial").isNull()).isTrue();
        }

        @Test
        @DisplayName("aplicar hace exactamente el ensayo (o un subconjunto), es idempotente y se deshace")
        void aplicarYDeshacer() throws Exception {
            String uno = viejo(ANDERSON, "faro.epub", FARO, false);
            String dos = viejo(ANDERSON, "faro2.epub", FARO, true);
            String deSamy = viejo(SAMY, "faro-samy.epub", FARO, false);
            String lote = ensayar(List.of(ANDERSON)).get("id").asText();

            JsonNode hecho = esperar(admin("/v1/admin/datos/aplicar", Map.of("lote", lote, "ejemplares", List.of(uno)))
                    .get("id").asText());
            assertThat(hecho.get("estado").asText()).isEqualTo("APLICADO");
            assertThat(hecho.get("informe").get("aplicado").get("portadas").asInt()).isEqualTo(1);
            JsonNode f = ficha(ANDERSON, uno);
            assertThat(f.get("editorial").asText()).isEqualTo("Editorial del Puerto");
            assertThat(f.get("anio").asInt()).isEqualTo(1901);
            assertThat(f.get("portadaPropia").asBoolean()).isTrue();
            assertThat(ficha(ANDERSON, dos).get("editorial").isNull()).as("no estaba en el subconjunto").isTrue();
            assertThat(ficha(SAMY, deSamy).get("editorial").isNull()).as("Samy no se pidio").isTrue();

            JsonNode otraVez = json.readTree(mantenimiento("/v1/admin/datos/aplicar", Map.of("lote", lote), "127.0.0.1",
                    SECRETO).getResponse().getContentAsString(StandardCharsets.UTF_8));
            assertThat(otraVez.get("errorCode").asInt()).as("un lote se aplica una vez").isEqualTo(120);

            JsonNode ensayo2 = ensayar(List.of(ANDERSON));
            assertThat(ensayo2.get("informe").get("libros")).as("idempotente: al ya completado no le falta nada")
                    .noneMatch(p -> p.get("ejemplarId").asText().equals(uno) && p.get("rellenar").size() > 0);

            objeto(pedir(ANDERSON, "/v1/libros/save", Map.of("id", uno, "editorial", "La mia")));

            JsonNode deshecho = admin("/v1/admin/datos/deshacer/" + lote, null);
            assertThat(deshecho.get("estado").asText()).isEqualTo("DESHECHO");
            JsonNode d = ficha(ANDERSON, uno);
            assertThat(d.get("anio").isNull()).as("vuelve a su antes").isTrue();
            assertThat(d.get("sinopsis").isNull()).isTrue();
            assertThat(d.get("saga").isNull()).isTrue();
            assertThat(d.get("editorial").asText()).as("lo que el usuario cambio despues se queda").isEqualTo("La mia");
            assertThat(d.get("portadaPropia").asBoolean()).isFalse();
            assertThat(DATOS.resolve("portadas")).isEmptyDirectory();

            JsonNode r = json.readTree(mantenimiento("/v1/admin/datos/deshacer/" + lote, null, "127.0.0.1", SECRETO)
                    .getResponse().getContentAsString(StandardCharsets.UTF_8));
            assertThat(r.get("errorCode").asInt()).as("deshacer dos veces no se puede").isEqualTo(120);
        }

        @Test
        @DisplayName("revision 0.7.2: deshacer no le quita la marca MANUAL a un libro que el usuario edito despues")
        void deshacerRespetaManual() throws Exception {
            String uno = viejo(ANDERSON, "faro.epub", FARO, true);
            String lote = ensayar(List.of(ANDERSON)).get("id").asText();
            esperar(admin("/v1/admin/datos/aplicar", Map.of("lote", lote)).get("id").asText());
            assertThat(fuente(uno)).isEqualTo("OPEN_LIBRARY");

            objeto(pedir(ANDERSON, "/v1/libros/save", Map.of("id", uno, "titulo", "El faro, a mi manera")));
            assertThat(fuente(uno)).isEqualTo("MANUAL");

            admin("/v1/admin/datos/deshacer/" + lote, null);
            JsonNode d = ficha(ANDERSON, uno);
            assertThat(d.get("anio").isNull()).as("los datos del lote si vuelven").isTrue();
            assertThat(d.get("titulo").asText()).isEqualTo("El faro, a mi manera");
            assertThat(fuente(uno)).as("la fuente no vuelve: el usuario edito despues").isEqualTo("MANUAL");
        }

        private String fuente(String ejemplarId) {
            return jdbc.queryForObject("SELECT o.fuente_metadatos FROM bah_lib_obra o JOIN bah_lib_ejemplar e "
                    + "ON e.obra_id = o.id WHERE e.id = ?", String.class, UUID.fromString(ejemplarId));
        }

        @Test
        @DisplayName("el informe avisa de autores «Apellido, Nombre» y de posibles duplicados, sin cambiarlos")
        void avisos() throws Exception {
            OPEN_LIBRARY.modo(OpenLibraryFalso.Modo.VACIO);
            String a = viejo(ANDERSON, "a.epub", "{\"titulo\":\"Rayuela\",\"autores\":[\"Cortázar, Julio\"]}", true);
            viejo(ANDERSON, "b.epub", "{\"titulo\":\"Rayuela\",\"autores\":[\"Cortázar, Julio\"]}", true);

            JsonNode informe = ensayar(List.of(ANDERSON)).get("informe");
            assertThat(informe.get("libros").get(0).get("avisos").get(0).asText()).contains("Julio Cortázar");
            assertThat(informe.get("duplicados")).hasSize(1);
            assertThat(ficha(ANDERSON, a).get("autores").get(0).asText()).isEqualTo("Cortázar, Julio");
        }

        @Test
        @DisplayName("solo ADMIN o mantenimiento local con el SECRET; los usuarios son obligatorios")
        void seguridad() throws Exception {
            MvcResult usuario = mvc.perform(post("/biblioteca/v1/admin/datos/ensayar").contextPath("/biblioteca")
                    .header("Authorization", bearer(ANDERSON)).contentType(MediaType.APPLICATION_JSON)
                    .content("{\"usuarios\":[1]}")).andReturn();
            assertThat(usuario.getResponse().getStatus()).isEqualTo(403);

            Map<String, Object> cuerpo = Map.of("usuarios", List.of(1));
            assertThat(mantenimiento("/v1/admin/datos/ensayar", cuerpo, "172.18.0.5", SECRETO).getResponse()
                    .getStatus()).as("desde fuera del contenedor").isEqualTo(401);
            assertThat(mantenimiento("/v1/admin/datos/ensayar", cuerpo, "127.0.0.1", "otra").getResponse()
                    .getStatus()).as("clave equivocada").isEqualTo(401);
            assertThat(mantenimiento("/v1/libros/search", Map.of(), "127.0.0.1", SECRETO).getResponse()
                    .getStatus()).as("fuera de /v1/admin no vale").isEqualTo(401);

            JsonNode sinUsuarios = json.readTree(mantenimiento("/v1/admin/datos/ensayar", Map.of("usuarios", List.of()),
                    "127.0.0.1", SECRETO).getResponse().getContentAsString(StandardCharsets.UTF_8));
            assertThat(sinUsuarios.get("correct").asBoolean()).isFalse();
            assertThat(jdbc.queryForObject("SELECT count(*) FROM bah_lib_lote_datos", Integer.class)).isZero();
        }
    }
}
