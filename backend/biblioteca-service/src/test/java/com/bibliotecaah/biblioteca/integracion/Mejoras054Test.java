package com.bibliotecaah.biblioteca.integracion;

import com.bibliotecaah.biblioteca.PostgresDeVerdad;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Mejoras 0.5.4 en biblioteca-service: «Por leer» como eleccion (lo que llega no tiene estado), un progreso nunca
 * devuelve un libro leido a «Leyendo», cambios en lote (subida y seleccion multiple), la red de seguridad de los
 * libros terminados y la cuenta de cada pestana.
 */
@DisplayName("Mejoras 0.5.4 de biblioteca-service")
class Mejoras054Test extends PostgresDeVerdad {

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

    private static void error(JsonNode r, int codigo) {
        assertThat(r.get("correct").asBoolean()).as(r.toString()).isFalse();
        assertThat(r.get("errorCode").asInt()).as(r.toString()).isEqualTo(codigo);
    }

    private JsonNode ficha(long usuario, String id) throws Exception {
        return bien(pedir(usuario, "/v1/libros/get/" + id));
    }

    private String estado(String id) throws Exception {
        return ficha(ANDERSON, id).get("estado").asText();
    }

    private String libro(String nombre) throws Exception {
        return subirLibro(ANDERSON, nombre).get("id").asText();
    }

    /* Como la web: cada guardado lleva su hora y va despues del anterior. */
    private Instant hora = Instant.now().truncatedTo(ChronoUnit.MILLIS).minus(2, ChronoUnit.HOURS);

    private void progreso(long usuario, String id, double porcentaje) throws Exception {
        hora = hora.plusSeconds(5);
        bien(pedir(usuario, "/v1/progreso/save", mapa("ejemplarId", id, "capitulo", porcentaje > 0 ? 3 : 0, "porcentaje", porcentaje,
                "modo", "VOZ", "actualizadoEn", hora.toString())));
    }

    private void cambiarEstado(String id, String estado) throws Exception {
        bien(pedir(ANDERSON, "/v1/libros/save", mapa("id", id, "estado", estado)));
    }

    private List<String> ids(JsonNode lista) {
        List<String> r = new ArrayList<>();
        lista.forEach(n -> r.add(n.get("id").asText()));
        return r;
    }

    private int vecesLeido(String id) {
        return jdbc.queryForObject("SELECT veces_leido FROM bah_lib_ejemplar WHERE id = ?", Integer.class, UUID.fromString(id));
    }

    private Instant estadoCambiadoEn(String id) {
        Timestamp t = jdbc.queryForObject("SELECT estado_cambiado_en FROM bah_lib_ejemplar WHERE id = ?",
                Timestamp.class, UUID.fromString(id));
        return t == null ? null : t.toInstant();
    }

    // ------------------------------------------------------------------ «Por leer»

    @Nested
    @DisplayName("«Por leer» es una eleccion: lo que llega no tiene estado")
    class PorLeer {

        @Test
        @DisplayName("un libro recien subido llega SIN_ESTADO y no sale en Por leer hasta que se elige")
        void llegaSinEstado() throws Exception {
            String id = libro("nuevo.epub");
            assertThat(estado(id)).isEqualTo("SIN_ESTADO");
            assertThat(bien(pedir(ANDERSON, "/v1/libros/all", mapa("pestana", "POR_LEER"))).get("totalElements").asInt())
                    .isZero();
            assertThat(bien(pedir(ANDERSON, "/v1/libros/all", mapa("pestana", "TODO"))).get("totalElements").asInt())
                    .isEqualTo(1);

            cambiarEstado(id, "POR_LEER");
            assertThat(ids(bien(pedir(ANDERSON, "/v1/libros/all", mapa("pestana", "POR_LEER"))).get("list")))
                    .containsExactly(id);
        }

        @Test
        @DisplayName("SIN_ESTADO y POR_LEER pasan a LEYENDO con el primer avance de verdad (no al abrir sin moverse)")
        void empezarLoMeteEnLeyendo() throws Exception {
            for (String inicial : List.of("SIN_ESTADO", "POR_LEER")) {
                String id = libro("empezar-" + inicial + ".epub");
                if (!inicial.equals("SIN_ESTADO")) cambiarEstado(id, inicial);
                progreso(ANDERSON, id, 0.0);
                assertThat(estado(id)).as(inicial + " sin avanzar").isEqualTo(inicial);
                progreso(ANDERSON, id, 1.5);
                assertThat(estado(id)).as(inicial + " al avanzar").isEqualTo("LEYENDO");
            }
        }

        @Test
        @DisplayName("de LEIDO a SIN_ESTADO o POR_LEER deja de estar terminado (sin fecha de fin; la lectura se queda)")
        void deLeidoAPorLeer() throws Exception {
            for (String destino : List.of("SIN_ESTADO", "POR_LEER")) {
                String id = libro("releer-" + destino + ".epub");
                cambiarEstado(id, "LEIDO");
                assertThat(ficha(ANDERSON, id).get("fechaFin").isNull()).isFalse();
                cambiarEstado(id, destino);
                JsonNode f = ficha(ANDERSON, id);
                assertThat(f.get("estado").asText()).isEqualTo(destino);
                assertThat(f.get("fechaFin").isNull()).as(destino).isTrue();
                assertThat(vecesLeido(f.get("id").asText())).isEqualTo(1);
            }
        }

        @Test
        @DisplayName("cada cambio de estado apunta cuando fue; guardar el mismo estado no lo mueve")
        void apuntaElCambio() throws Exception {
            String id = libro("cambio.epub");
            assertThat(estadoCambiadoEn(id)).as("recien llegado").isNull();
            cambiarEstado(id, "POR_LEER");
            Instant primero = estadoCambiadoEn(id);
            assertThat(primero).isNotNull();
            cambiarEstado(id, "POR_LEER");
            assertThat(estadoCambiadoEn(id)).isEqualTo(primero);
            cambiarEstado(id, "LEYENDO");
            assertThat(estadoCambiadoEn(id)).isAfterOrEqualTo(primero);
        }
    }

    // ------------------------------------------------------------------ leido no vuelve

    @Nested
    @DisplayName("Un guardado de progreso nunca devuelve un libro leido a «Leyendo»")
    class LeidoNoVuelve {

        @Test
        @DisplayName("terminado (LEIDO), un progreso posterior que avanza no lo cambia ni toca su fecha ni sus lecturas")
        void progresoTardio() throws Exception {
            String id = libro("tardio.epub");
            progreso(ANDERSON, id, 40.0);
            assertThat(estado(id)).isEqualTo("LEYENDO");
            cambiarEstado(id, "LEIDO");
            String fecha = ficha(ANDERSON, id).get("fechaFin").asText();

            progreso(ANDERSON, id, 99.0);
            progreso(ANDERSON, id, 100.0);
            JsonNode f = ficha(ANDERSON, id);
            assertThat(f.get("estado").asText()).isEqualTo("LEIDO");
            assertThat(f.get("fechaFin").asText()).isEqualTo(fecha);
            assertThat(vecesLeido(f.get("id").asText())).isEqualTo(1);
        }

        @Test
        @DisplayName("marcar LEIDO dos veces (el reproductor y «Ya lo terminé») cuenta una sola lectura")
        void dosVeces() throws Exception {
            String id = libro("dos-veces.epub");
            cambiarEstado(id, "LEIDO");
            String fecha = ficha(ANDERSON, id).get("fechaFin").asText();
            cambiarEstado(id, "LEIDO");
            JsonNode f = ficha(ANDERSON, id);
            assertThat(vecesLeido(f.get("id").asText())).isEqualTo(1);
            assertThat(f.get("fechaFin").asText()).isEqualTo(fecha);
        }
    }

    // ------------------------------------------------------------------ lote

    @Nested
    @DisplayName("Cambios en lote (POST /v1/libros/lote)")
    class Lote {

        private String a;
        private String b;
        private String doc;
        private String coleccion;

        @BeforeEach
        void biblioteca() throws Exception {
            a = libro("a.epub");
            b = libro("b.epub");
            doc = subir(ANDERSON, "DOCUMENTO", new MockMultipartFile("archivos", "doc.pdf", "application/pdf", pdf("d")))
                    .get("object").get(0).get("id").asText();
            coleccion = bien(pedir(ANDERSON, "/v1/estantes/save", mapa("nombre", "Verano"))).get("id").asText();
            bien(pedir(ANDERSON, "/v1/libros/save", mapa("id", a, "etiquetas", List.of("Clasico"))));
        }

        @Test
        @DisplayName("estado, etiquetas (se anaden sin repetir) y coleccion para todos; el estado no toca documentos")
        void todoJunto() throws Exception {
            JsonNode r = bien(pedir(ANDERSON, "/v1/libros/lote", mapa("ids", List.of(a, b, doc), "estado", "POR_LEER",
                    "etiquetas", List.of("verano", "clasico", " "), "estantes", List.of(coleccion))));

            assertThat(ids(r)).containsExactly(a, b, doc);
            assertThat(estado(a)).isEqualTo("POR_LEER");
            assertThat(estado(b)).isEqualTo("POR_LEER");
            assertThat(ficha(ANDERSON, doc).get("estado").asText()).as("documento").isEqualTo("SIN_ESTADO");
            assertThat(ficha(ANDERSON, a).get("etiquetas").toString()).isEqualTo("[\"Clasico\",\"verano\"]");
            assertThat(ficha(ANDERSON, b).get("etiquetas").toString()).isEqualTo("[\"verano\",\"clasico\"]");
            assertThat(ids(bien(pedir(ANDERSON, "/v1/estantes/" + coleccion + "/libros")))).containsExactlyInAnyOrder(a, b, doc);
        }

        @Test
        @DisplayName("LEYENDO y LEIDO en lote llevan sus fechas como uno a uno (fecha de inicio; fin y una lectura)")
        void fechas() throws Exception {
            bien(pedir(ANDERSON, "/v1/libros/lote", mapa("ids", List.of(a), "estado", "LEYENDO")));
            assertThat(jdbc.queryForObject("SELECT fecha_inicio IS NOT NULL FROM bah_lib_ejemplar WHERE id = ?", Boolean.class,
                    UUID.fromString(a))).isTrue();
            bien(pedir(ANDERSON, "/v1/libros/lote", mapa("ids", List.of(a, b), "estado", "LEIDO")));
            for (String id : List.of(a, b)) {
                JsonNode f = ficha(ANDERSON, id);
                assertThat(f.get("estado").asText()).isEqualTo("LEIDO");
                assertThat(f.get("fechaFin").isNull()).isFalse();
                assertThat(vecesLeido(f.get("id").asText())).isEqualTo(1);
            }
        }

        @Test
        @DisplayName("todo o nada: con un libro ajeno (o inexistente) da 102 y no cambia ninguno")
        void todoONada() throws Exception {
            String ajeno = subirLibro(SAMY, "de-samy.epub").get("id").asText();
            error(pedir(ANDERSON, "/v1/libros/lote", mapa("ids", List.of(a, ajeno), "estado", "LEIDO")), 102);
            error(pedir(ANDERSON, "/v1/libros/lote", mapa("ids", List.of(a, UUID.randomUUID().toString()),
                    "estado", "LEIDO")), 102);
            assertThat(estado(a)).isEqualTo("SIN_ESTADO");
            assertThat(ficha(SAMY, ajeno).get("estado").asText()).isEqualTo("SIN_ESTADO");
        }

        @Test
        @DisplayName("una coleccion ajena da 102")
        void coleccionAjena() throws Exception {
            String deSamy = bien(pedir(SAMY, "/v1/estantes/save", mapa("nombre", "Suya"))).get("id").asText();
            error(pedir(ANDERSON, "/v1/libros/lote", mapa("ids", List.of(a), "estantes", List.of(deSamy))), 102);
        }

        @Test
        @DisplayName("sin nada que cambiar, sin ids o con mas de 200: 120")
        void limites() throws Exception {
            JsonNode nada = pedir(ANDERSON, "/v1/libros/lote", mapa("ids", List.of(a), "etiquetas", List.of(" ")));
            error(nada, 120);
            assertThat(nada.get("message").asText())
                    .isEqualTo("Elige qué cambiar en los libros elegidos: el estado, etiquetas o colecciones.");
            error(pedir(ANDERSON, "/v1/libros/lote", mapa("ids", List.of(), "estado", "POR_LEER")), 120);
            List<String> muchos = new ArrayList<>();
            for (int i = 0; i < 201; i++) muchos.add(UUID.randomUUID().toString());
            error(pedir(ANDERSON, "/v1/libros/lote", mapa("ids", muchos, "estado", "POR_LEER")), 120);
        }

        @Test
        @DisplayName("ids repetidos cuentan una vez")
        void repetidos() throws Exception {
            assertThat(ids(bien(pedir(ANDERSON, "/v1/libros/lote", mapa("ids", List.of(a, a, b), "estado", "POR_LEER")))))
                    .containsExactly(a, b);
        }
    }

    // ------------------------------------------------------------------ terminados

    @Nested
    @DisplayName("Red de seguridad de los terminados (POST /v1/libros/terminados)")
    class Terminados {

        private JsonNode revisar(long usuario) throws Exception {
            return bien(pedir(usuario, "/v1/libros/terminados"));
        }

        @Test
        @DisplayName("un libro en Leyendo con el progreso al final pasa a LEIDO con la fecha de ese progreso; la segunda vez, nada")
        void marcaUnaVez() throws Exception {
            String id = libro("terminado.epub");
            progreso(ANDERSON, id, 50.0);
            progreso(ANDERSON, id, 98.98);
            Instant cuando = hora;

            assertThat(ids(revisar(ANDERSON))).containsExactly(id);
            JsonNode f = ficha(ANDERSON, id);
            assertThat(f.get("estado").asText()).isEqualTo("LEIDO");
            assertThat(Instant.parse(f.get("fechaFin").asText())).isEqualTo(cuando);
            assertThat(vecesLeido(f.get("id").asText())).isEqualTo(1);

            assertThat(revisar(ANDERSON)).isEmpty();
            assertThat(vecesLeido(id)).isEqualTo(1);
        }

        @Test
        @DisplayName("por debajo del umbral (98,4 %) no se marca")
        void bajoElUmbral() throws Exception {
            String id = libro("casi.epub");
            progreso(ANDERSON, id, 98.4);
            assertThat(revisar(ANDERSON)).isEmpty();
            assertThat(estado(id)).isEqualTo("LEYENDO");
        }

        @Test
        @DisplayName("releer: sacado de Leido a mano con el progreso viejo al 100 %, no vuelve solo a Leido")
        void releer() throws Exception {
            String id = libro("releer.epub");
            progreso(ANDERSON, id, 100.0);
            cambiarEstado(id, "LEIDO");
            cambiarEstado(id, "LEYENDO");
            assertThat(revisar(ANDERSON)).isEmpty();
            assertThat(estado(id)).isEqualTo("LEYENDO");

            /* Si vuelve a llegar al final despues del cambio, si. */
            progreso(ANDERSON, id, 10.0);
            progreso(ANDERSON, id, 99.9);
            assertThat(ids(revisar(ANDERSON))).containsExactly(id);
            assertThat(vecesLeido(id)).isEqualTo(2);
        }

        @Test
        @DisplayName("lo de antes de la 0.5.4 (sin cambio apuntado) tambien cuenta")
        void datosViejos() throws Exception {
            String id = libro("viejo.epub");
            progreso(ANDERSON, id, 100.0);
            jdbc.update("UPDATE bah_lib_ejemplar SET estado_cambiado_en = NULL WHERE id = ?", UUID.fromString(id));
            assertThat(ids(revisar(ANDERSON))).containsExactly(id);
        }

        @Test
        @DisplayName("ni abandonados, ni documentos, ni lo de otro usuario")
        void soloLoSuyo() throws Exception {
            String abandonado = libro("abandonado.epub");
            progreso(ANDERSON, abandonado, 30.0);
            cambiarEstado(abandonado, "ABANDONADO");
            progreso(ANDERSON, abandonado, 100.0);

            String doc = subir(ANDERSON, "DOCUMENTO", new MockMultipartFile("archivos", "d.pdf", "application/pdf", pdf("x")))
                    .get("object").get(0).get("id").asText();
            progreso(ANDERSON, doc, 100.0);

            String deSamy = subirLibro(SAMY, "samy.epub").get("id").asText();
            progreso(SAMY, deSamy, 100.0);

            assertThat(revisar(ANDERSON)).isEmpty();
            assertThat(estado(abandonado)).isEqualTo("ABANDONADO");
            /* El de Samy paso solo a LEYENDO con ese mismo progreso: eso no es un cambio elegido, si cuenta. */
            assertThat(ficha(SAMY, deSamy).get("estado").asText()).isEqualTo("LEYENDO");
            assertThat(ids(revisar(SAMY))).containsExactly(deSamy);
        }
    }

    // ------------------------------------------------------------------ cuentas

    @Nested
    @DisplayName("Cuenta de cada pestana en las facetas")
    class Cuentas {

        @Test
        @DisplayName("cada pestana con su cuenta exacta, sea cual sea la pestana pedida; sin retirados ni lo ajeno")
        void cuentas() throws Exception {
            String leyendo = libro("l.epub");
            progreso(ANDERSON, leyendo, 10.0);
            String porLeer = libro("p.epub");
            cambiarEstado(porLeer, "POR_LEER");
            bien(pedir(ANDERSON, "/v1/libros/save", mapa("id", porLeer, "favorito", true)));
            String leido = libro("x.epub");
            cambiarEstado(leido, "LEIDO");
            libro("sin.epub");
            String retirado = libro("r.epub");
            bien(pedir(ANDERSON, "/v1/libros/delete/" + retirado));
            subir(ANDERSON, "DOCUMENTO", new MockMultipartFile("archivos", "d.pdf", "application/pdf", pdf("c")));
            bien(pedir(ANDERSON, "/v1/libros/deseo", mapa("titulo", "Deseo")));
            subirLibro(SAMY, "ajeno.epub");

            for (String pestana : List.of("TODO", "LEIDOS")) {
                JsonNode p = bien(pedir(ANDERSON, "/v1/libros/facetas", mapa("pestana", pestana))).get("pestanas");
                Map<String, Integer> n = new HashMap<>();
                p.forEach(x -> n.put(x.get("nombre").asText(), x.get("n").asInt()));
                assertThat(n).as(pestana).containsExactlyInAnyOrderEntriesOf(Map.of("TODO", 4, "LEYENDO", 1,
                        "POR_LEER", 1, "LEIDOS", 1, "FAVORITOS", 1, "DESEOS", 1, "DOCUMENTOS", 1,
                        /* 0.5.5: una pestana por cada estado de lectura. */
                        "PARA_DESPUES", 0, "ABANDONADOS", 0, "SIN_ESTADO", 1));
            }
        }
    }
}
