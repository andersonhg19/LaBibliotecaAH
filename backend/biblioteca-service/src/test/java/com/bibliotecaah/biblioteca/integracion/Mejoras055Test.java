package com.bibliotecaah.biblioteca.integracion;

import com.bibliotecaah.biblioteca.PostgresDeVerdad;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Mejoras 0.5.5 en biblioteca-service: el estado «Para despues» (PARA_DESPUES: pendientes de menor interes, aparte de
 * «Por leer») y una pestana del catalogo por cada estado de lectura (PARA_DESPUES, ABANDONADOS y SIN_ESTADO se suman
 * a LEYENDO, POR_LEER y LEIDOS), cada una con su cuenta en las facetas.
 */
@DisplayName("Mejoras 0.5.5 de biblioteca-service")
class Mejoras055Test extends PostgresDeVerdad {

    // ------------------------------------------------------------------ ayudas

    private static Map<String, Object> mapa(Object... kv) {
        Map<String, Object> m = new HashMap<>();
        for (int i = 0; i < kv.length; i += 2) m.put((String) kv[i], kv[i + 1]);
        return m;
    }

    private static JsonNode bien(JsonNode r) {
        assertThat(r.get("correct").asBoolean()).as(r.toString()).isTrue();
        return r.get("object");
    }

    private JsonNode ficha(String id) throws Exception {
        return bien(pedir(ANDERSON, "/v1/libros/get/" + id));
    }

    private String estado(String id) throws Exception {
        return ficha(id).get("estado").asText();
    }

    private String libro(String nombre) throws Exception {
        return subirLibro(ANDERSON, nombre).get("id").asText();
    }

    /* Como la web: cada guardado lleva su hora y va despues del anterior. */
    private Instant hora = Instant.now().truncatedTo(ChronoUnit.MILLIS).minus(2, ChronoUnit.HOURS);

    private void progreso(String id, double porcentaje) throws Exception {
        hora = hora.plusSeconds(5);
        bien(pedir(ANDERSON, "/v1/progreso/save", mapa("ejemplarId", id, "capitulo", porcentaje > 0 ? 3 : 0,
                "porcentaje", porcentaje, "modo", "VOZ", "actualizadoEn", hora.toString())));
    }

    private void cambiarEstado(String id, String estado) throws Exception {
        bien(pedir(ANDERSON, "/v1/libros/save", mapa("id", id, "estado", estado)));
    }

    private List<String> ids(JsonNode lista) {
        List<String> r = new ArrayList<>();
        lista.forEach(n -> r.add(n.get("id").asText()));
        return r;
    }

    private List<String> dePestana(String pestana) throws Exception {
        return ids(bien(pedir(ANDERSON, "/v1/libros/all", mapa("pestana", pestana))).get("list"));
    }

    private Map<String, Integer> cuentas(String pestana) throws Exception {
        Map<String, Integer> n = new HashMap<>();
        bien(pedir(ANDERSON, "/v1/libros/facetas", mapa("pestana", pestana))).get("pestanas")
                .forEach(x -> n.put(x.get("nombre").asText(), x.get("n").asInt()));
        return n;
    }

    // ------------------------------------------------------------------ «Para despues»

    @Nested
    @DisplayName("«Para despues»: pendiente de menor interes, aparte de «Por leer»")
    class ParaDespues {

        @Test
        @DisplayName("se elige desde la ficha y sale solo en su pestana (y en Todo), no en «Por leer»")
        void suPestana() throws Exception {
            String despues = libro("despues.epub");
            String pronto = libro("pronto.epub");
            cambiarEstado(despues, "PARA_DESPUES");
            cambiarEstado(pronto, "POR_LEER");

            assertThat(estado(despues)).isEqualTo("PARA_DESPUES");
            assertThat(dePestana("PARA_DESPUES")).containsExactly(despues);
            assertThat(dePestana("POR_LEER")).containsExactly(pronto);
            assertThat(dePestana("TODO")).containsExactlyInAnyOrder(despues, pronto);
        }

        @Test
        @DisplayName("cuenta como sin empezar: pasa a LEYENDO con el primer avance de verdad, no al abrir sin moverse")
        void empezarLoMeteEnLeyendo() throws Exception {
            String id = libro("empezar.epub");
            cambiarEstado(id, "PARA_DESPUES");
            progreso(id, 0.0);
            assertThat(estado(id)).as("sin avanzar").isEqualTo("PARA_DESPUES");
            progreso(id, 1.5);
            assertThat(estado(id)).as("al avanzar").isEqualTo("LEYENDO");
        }

        @Test
        @DisplayName("de LEIDO a PARA_DESPUES deja de estar terminado (sin fecha de fin; la lectura se queda)")
        void deLeidoAParaDespues() throws Exception {
            String id = libro("releer.epub");
            cambiarEstado(id, "LEIDO");
            assertThat(ficha(id).get("fechaFin").isNull()).isFalse();
            cambiarEstado(id, "PARA_DESPUES");
            JsonNode f = ficha(id);
            assertThat(f.get("estado").asText()).isEqualTo("PARA_DESPUES");
            assertThat(f.get("fechaFin").isNull()).isTrue();
            assertThat(jdbc.queryForObject("SELECT veces_leido FROM bah_lib_ejemplar WHERE id = ?", Integer.class,
                    UUID.fromString(id))).isEqualTo(1);
        }

        @Test
        @DisplayName("en lote (al subir o con la seleccion multiple) va a los libros y no toca los documentos")
        void enLote() throws Exception {
            String a = libro("a.epub");
            String b = libro("b.epub");
            String doc = subir(ANDERSON, "DOCUMENTO", new MockMultipartFile("archivos", "doc.pdf", "application/pdf",
                    pdf("d"))).get("object").get(0).get("id").asText();

            JsonNode r = bien(pedir(ANDERSON, "/v1/libros/lote", mapa("ids", List.of(a, b, doc), "estado", "PARA_DESPUES")));

            assertThat(ids(r)).containsExactly(a, b, doc);
            assertThat(estado(a)).isEqualTo("PARA_DESPUES");
            assertThat(estado(b)).isEqualTo("PARA_DESPUES");
            assertThat(estado(doc)).as("documento").isEqualTo("SIN_ESTADO");
            assertThat(dePestana("PARA_DESPUES")).containsExactlyInAnyOrder(a, b);
        }

        @Test
        @DisplayName("un libro solo registro tambien se puede apuntar «Para despues»")
        void registro() throws Exception {
            JsonNode r = bien(pedir(ANDERSON, "/v1/libros/registro", mapa("titulo", "Pendiente", "estado", "PARA_DESPUES")));
            assertThat(r.get("estado").asText()).isEqualTo("PARA_DESPUES");
            assertThat(r.get("fechaFin").isNull()).isTrue();
            assertThat(dePestana("PARA_DESPUES")).containsExactly(r.get("id").asText());
        }
    }

    // ------------------------------------------------------------------ una pestana por estado

    @Nested
    @DisplayName("Una pestana por cada estado de lectura, con su cuenta")
    class PestanaPorEstado {

        @Test
        @DisplayName("SIN_ESTADO, PARA_DESPUES y ABANDONADOS dan solo libros de ese estado (ni documentos ni deseos)")
        void cadaEstado() throws Exception {
            String sin = libro("sin.epub");
            String despues = libro("despues.epub");
            cambiarEstado(despues, "PARA_DESPUES");
            String abandonado = libro("abandonado.epub");
            cambiarEstado(abandonado, "ABANDONADO");
            String leido = libro("leido.epub");
            cambiarEstado(leido, "LEIDO");
            /* El documento y el deseo tambien estan SIN_ESTADO, pero no son libros. */
            subir(ANDERSON, "DOCUMENTO", new MockMultipartFile("archivos", "d.pdf", "application/pdf", pdf("c")));
            bien(pedir(ANDERSON, "/v1/libros/deseo", mapa("titulo", "Deseo")));
            subirLibro(SAMY, "ajeno.epub");

            assertThat(dePestana("SIN_ESTADO")).containsExactly(sin);
            assertThat(dePestana("PARA_DESPUES")).containsExactly(despues);
            assertThat(dePestana("ABANDONADOS")).containsExactly(abandonado);
            assertThat(dePestana("LEIDOS")).containsExactly(leido);
        }

        @Test
        @DisplayName("las facetas cuentan cada estado, sea cual sea la pestana pedida; sin retirados")
        void cuentasPorEstado() throws Exception {
            libro("sin-1.epub");
            libro("sin-2.epub");
            String despues = libro("despues.epub");
            cambiarEstado(despues, "PARA_DESPUES");
            String abandonado = libro("abandonado.epub");
            cambiarEstado(abandonado, "ABANDONADO");
            String retirado = libro("retirado.epub");
            cambiarEstado(retirado, "PARA_DESPUES");
            bien(pedir(ANDERSON, "/v1/libros/delete/" + retirado));
            bien(pedir(ANDERSON, "/v1/libros/deseo", mapa("titulo", "Deseo")));

            for (String pestana : List.of("TODO", "PARA_DESPUES", "SIN_ESTADO")) {
                assertThat(cuentas(pestana)).as(pestana).containsAllEntriesOf(Map.of("TODO", 4, "SIN_ESTADO", 2,
                        "PARA_DESPUES", 1, "ABANDONADOS", 1, "POR_LEER", 0, "DESEOS", 1));
            }
        }

        @Test
        @DisplayName("los filtros de una pestana de estado (autor) se combinan como en las demas")
        void filtrosEnLaPestana() throws Exception {
            String uno = bien(pedir(ANDERSON, "/v1/libros/registro", mapa("titulo", "Uno", "autores", List.of("Autora A"),
                    "estado", "PARA_DESPUES"))).get("id").asText();
            bien(pedir(ANDERSON, "/v1/libros/registro", mapa("titulo", "Dos", "autores", List.of("Autor B"),
                    "estado", "PARA_DESPUES")));
            bien(pedir(ANDERSON, "/v1/libros/registro", mapa("titulo", "Tres", "autores", List.of("Autora A"),
                    "estado", "POR_LEER")));

            JsonNode r = bien(pedir(ANDERSON, "/v1/libros/all", mapa("pestana", "PARA_DESPUES", "autores",
                    List.of("Autora A"))));
            assertThat(ids(r.get("list"))).containsExactly(uno);
            JsonNode autores = bien(pedir(ANDERSON, "/v1/libros/facetas", mapa("pestana", "PARA_DESPUES"))).get("autores");
            assertThat(autores.toString()).contains("\"Autora A\"").contains("\"Autor B\"");
            assertThat(autores.size()).isEqualTo(2);
        }
    }
}
