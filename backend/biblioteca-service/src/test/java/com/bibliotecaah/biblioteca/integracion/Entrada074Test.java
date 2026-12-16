package com.bibliotecaah.biblioteca.integracion;

import com.bibliotecaah.biblioteca.PostgresDeVerdad;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 0.7.4 (contrato v1.16): POST /libros/entrada junta en una respuesta lo que la entrada de la web pedía en tres
 * /libros/all, /estantes/all y un /estantes/{id}/libros por estante. Tiene que dar EXACTAMENTE lo mismo que esas
 * rutas (siguen ahí, sin cambios) y solo lo del usuario del token.
 */
@DisplayName("0.7.4 · La entrada en una sola petición")
class Entrada074Test extends PostgresDeVerdad {

    private String leyendo;
    private String porLeer;
    private String coleccion;

    @BeforeEach
    void biblioteca() throws Exception {
        leyendo = libro("rayuela.epub", "LEYENDO");
        porLeer = libro("aleph.epub", "POR_LEER");
        libro("quijote.epub", "LEIDO");
        subir(ANDERSON, "DOCUMENTO", new org.springframework.mock.web.MockMultipartFile(
                "archivos", "contrato.pdf", "application/pdf", pdf("contrato")));
        coleccion = pedir(ANDERSON, "/v1/estantes/save", Map.of("nombre", "Clasicos")).get("object").get("id").asText();
        pedir(ANDERSON, "/v1/estantes/" + coleccion + "/agregar", Map.of("ejemplarId", porLeer));
        pedir(ANDERSON, "/v1/estantes/" + coleccion + "/agregar", Map.of("ejemplarId", leyendo));
        subirLibro(SAMY, "de-samy.epub");
    }

    private String libro(String nombre, String estado) throws Exception {
        String id = subirLibro(ANDERSON, nombre).get("id").asText();
        Map<String, Object> cuerpo = new HashMap<>();
        cuerpo.put("id", id);
        cuerpo.put("estado", estado);
        pedir(ANDERSON, "/v1/libros/save", cuerpo);
        return id;
    }

    private JsonNode todos(String pestana, String orden, int size) throws Exception {
        return pedir(ANDERSON, "/v1/libros/all", Map.of("pestana", pestana, "orden", orden, "page", 0, "size", size))
                .get("object");
    }

    private static List<String> ids(JsonNode lista) {
        List<String> ids = new ArrayList<>();
        lista.forEach(n -> ids.add(n.get("id").asText()));
        return ids;
    }

    @Test
    @DisplayName("da las mismas páginas que /libros/all y los mismos estantes que /estantes/all + /{id}/libros")
    void loMismoQueLasRutasDeSiempre() throws Exception {
        JsonNode r = pedir(ANDERSON, "/v1/libros/entrada");
        assertThat(r.get("correct").asBoolean()).isTrue();
        JsonNode e = r.get("object");

        assertThat(e.get("leyendo")).isEqualTo(todos("LEYENDO", "ULTIMO_ABIERTO", 20));
        assertThat(e.get("porLeer")).isEqualTo(todos("POR_LEER", "RECIENTES", 24));
        assertThat(e.get("recientes")).isEqualTo(todos("TODO", "RECIENTES", 48));
        assertThat(ids(e.get("leyendo").get("list"))).containsExactly(leyendo);
        assertThat(ids(e.get("porLeer").get("list"))).containsExactly(porLeer);
        assertThat(e.get("recientes").get("totalElements").asInt()).isEqualTo(3);

        JsonNode estantes = pedir(ANDERSON, "/v1/estantes/all").get("object");
        JsonNode conLibros = e.get("estantes");
        assertThat(conLibros).hasSize(estantes.size()).hasSize(2);
        for (int i = 0; i < estantes.size(); i++) {
            String id = estantes.get(i).get("id").asText();
            assertThat(conLibros.get(i).get("estante")).isEqualTo(estantes.get(i));
            assertThat(conLibros.get(i).get("libros")).isEqualTo(pedir(ANDERSON, "/v1/estantes/" + id + "/libros").get("object"));
        }
        assertThat(conLibros.get(0).get("estante").get("tipo").asText()).isEqualTo("FAVORITOS");
        assertThat(ids(conLibros.get(1).get("libros"))).containsExactly(porLeer, leyendo);
    }

    @Test
    @DisplayName("cada usuario ve solo lo suyo; sin libros, todo vacío y FAVORITOS creado como en /estantes/all")
    void soloLoDelUsuario() throws Exception {
        JsonNode samy = pedir(SAMY, "/v1/libros/entrada").get("object");
        assertThat(samy.get("leyendo").get("list")).isEmpty();
        assertThat(samy.get("recientes").get("list")).hasSize(1);
        assertThat(samy.get("estantes")).hasSize(1);
        assertThat(samy.get("estantes").get(0).get("estante").get("tipo").asText()).isEqualTo("FAVORITOS");

        JsonNode nadie = pedir(3L, "/v1/libros/entrada").get("object");
        assertThat(nadie.get("leyendo").get("list")).isEmpty();
        assertThat(nadie.get("porLeer").get("list")).isEmpty();
        assertThat(nadie.get("recientes").get("list")).isEmpty();
        assertThat(nadie.get("estantes")).hasSize(1);
    }

    @Test
    @DisplayName("sin token no entra (401), como el resto de /v1")
    void sinToken() throws Exception {
        int estado = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                .post("/biblioteca/v1/libros/entrada").contextPath("/biblioteca")).andReturn().getResponse().getStatus();
        assertThat(estado).isEqualTo(401);
    }
}
