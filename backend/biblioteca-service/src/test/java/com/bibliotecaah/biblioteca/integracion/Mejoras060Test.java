package com.bibliotecaah.biblioteca.integracion;

import com.bibliotecaah.biblioteca.PostgresDeVerdad;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Mejoras 0.6.0 en biblioteca-service: «Tus lecturas» cuenta cada libro de su inicio a su fin. EjemplarDTO lleva
 * {@code fechaInicio} (v1.12, aditivo: la columna existe desde V1) en la ficha y en las listas.
 */
@DisplayName("Mejoras 0.6.0 de biblioteca-service")
class Mejoras060Test extends PostgresDeVerdad {

    private JsonNode objeto(JsonNode r) {
        assertThat(r.get("correct").asBoolean()).as(r.toString()).isTrue();
        return r.get("object");
    }

    private void estado(String id, String estado) throws Exception {
        objeto(pedir(ANDERSON, "/v1/libros/save", Map.of("id", id, "estado", estado)));
    }

    @Test
    @DisplayName("la ficha y la lista de «Leidos» dicen cuando se empezo y cuando se termino")
    void inicioYFin() throws Exception {
        String id = subirLibro(ANDERSON, "fechas.epub").get("id").asText();
        assertThat(objeto(pedir(ANDERSON, "/v1/libros/get/" + id)).get("fechaInicio").isNull())
                .as("sin empezar").isTrue();

        estado(id, "LEYENDO");
        String inicio = objeto(pedir(ANDERSON, "/v1/libros/get/" + id)).get("fechaInicio").asText();
        assertThat(inicio).isNotBlank();

        estado(id, "LEIDO");
        JsonNode leido = objeto(pedir(ANDERSON, "/v1/libros/all", Map.of("pestana", "LEIDOS"))).get("list").get(0);
        assertThat(leido.get("id").asText()).isEqualTo(id);
        assertThat(leido.get("fechaInicio").asText()).isEqualTo(inicio);
        assertThat(leido.get("fechaFin").isNull()).isFalse();
    }

    @Test
    @DisplayName("apuntado como leido sin pasar por LEYENDO: sin inicio (la web muestra solo el fin)")
    void sinInicio() throws Exception {
        String id = subirLibro(ANDERSON, "directo.epub").get("id").asText();
        estado(id, "LEIDO");
        JsonNode f = objeto(pedir(ANDERSON, "/v1/libros/get/" + id));
        assertThat(f.get("fechaInicio").isNull()).isTrue();
        assertThat(f.get("fechaFin").isNull()).isFalse();
    }
}
