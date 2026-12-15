package com.bibliotecaah.biblioteca.util;

import com.bibliotecaah.biblioteca.util.CoincidenciaDeLibro.Confianza;
import com.bibliotecaah.biblioteca.util.DetectorDeSagas.Libro;
import com.bibliotecaah.biblioteca.util.DetectorDeSagas.Saga;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** (0.7.2) Las dos piezas sin red del completado automatico: la confianza de una coincidencia y las sagas deducidas. */
@DisplayName("0.7.2: coincidencia de libros y sagas deducidas")
class DatosAutomaticos072Test {

    @Nested
    @DisplayName("Confianza de un candidato de Open Library")
    class Confianzas {

        private Confianza de(String titulo, List<String> autores, String tituloC, List<String> autoresC, boolean isbn) {
            return CoincidenciaDeLibro.confianza(titulo, autores, tituloC, autoresC, isbn);
        }

        @Test
        @DisplayName("mismo titulo (sin tildes, mayusculas ni articulo) y mismo apellido: ALTA")
        void alta() {
            assertThat(de("El nombre del viento", List.of("Patrick Rothfuss"), "Nombre Del Viento",
                    List.of("Patrick Rothfuss"), false)).isEqualTo(Confianza.ALTA);
            assertThat(de("Cien años de soledad", List.of("García Márquez, Gabriel"), "Cien anos de soledad",
                    List.of("Gabriel García Márquez"), false)).isEqualTo(Confianza.ALTA);
        }

        @Test
        @DisplayName("el subtitulo no estorba: «Dune: edición aniversario» es «Dune»")
        void subtitulo() {
            assertThat(de("Dune: edición aniversario", List.of("Frank Herbert"), "Dune", List.of("Frank Herbert"), false))
                    .isEqualTo(Confianza.ALTA);
        }

        @Test
        @DisplayName("otro autor siempre es BAJA, aunque el titulo sea igual (y aunque venga por ISBN)")
        void otroAutor() {
            assertThat(de("Drácula", List.of("Bram Stoker"), "Drácula", List.of("Marc Gascoigne"), false))
                    .isEqualTo(Confianza.BAJA);
            assertThat(de("Drácula", List.of("Bram Stoker"), "Drácula", List.of("Marc Gascoigne"), true))
                    .isEqualTo(Confianza.BAJA);
        }

        @Test
        @DisplayName("titulo parecido del mismo autor: MEDIA (sugerencia); muy distinto: BAJA")
        void parecido() {
            assertThat(de("El temor de un hombre sabio", List.of("Patrick Rothfuss"), "El temor de un sabio",
                    List.of("Patrick Rothfuss"), false)).isEqualTo(Confianza.MEDIA);
            assertThat(de("El temor de un hombre sabio", List.of("Patrick Rothfuss"), "El nombre del viento",
                    List.of("Patrick Rothfuss"), false)).isEqualTo(Confianza.BAJA);
        }

        @Test
        @DisplayName("sin autor en el libro no se puede confirmar: como mucho MEDIA")
        void sinAutor() {
            assertThat(de("La isla del tesoro", List.of(), "La isla del tesoro", List.of("R. L. Stevenson"), false))
                    .isEqualTo(Confianza.MEDIA);
            assertThat(de("La isla", List.of(), "La isla del tesoro", List.of("R. L. Stevenson"), false))
                    .isEqualTo(Confianza.BAJA);
        }

        @Test
        @DisplayName("por ISBN basta un titulo que se parezca; si no se parece, MEDIA")
        void porIsbn() {
            assertThat(de("Rayuela", List.of("Julio Cortázar"), "Rayuela (edición crítica)", List.of("Julio Cortázar"),
                    true)).isEqualTo(Confianza.ALTA);
            assertThat(de("Mi libro escaneado", List.of(), "Rayuela", List.of("Julio Cortázar"), true))
                    .isEqualTo(Confianza.MEDIA);
        }
    }

    @Nested
    @DisplayName("Sagas deducidas del titulo o del archivo")
    class Sagas {

        private Optional<Saga> de(String titulo) {
            return DetectorDeSagas.detectar(titulo, null, List.of("Ana Pérez"));
        }

        @ParameterizedTest(name = "{0} -> {1} #{2} ({3})")
        @CsvSource(delimiter = '|', value = {
                "El pozo de la ascensión (Nacidos de la bruma, #2)|Nacidos de la bruma|2|ALTA",
                "El imperio final [Nacidos de la bruma 1]|Nacidos de la bruma|1|ALTA",
                "Juego de tronos (Canción de hielo y fuego, libro I)|Canción de hielo y fuego|1|ALTA",
                "Harry Potter 3 - El prisionero de Azkaban|Harry Potter|3|MEDIA",
                "Mundodisco, libro 13: Pirómides|Mundodisco|13|ALTA",
                "Dune 2 - El mesías de Dune|Dune|2|MEDIA",
                "Los Cinco II - Los Cinco se escapan|Los Cinco|2|ALTA",
                "Crónicas del Alba #3 - El regreso|Crónicas del Alba|3|ALTA",
                "Luna nueva. Libro 2 de la saga Crepúsculo|Crepúsculo|2|ALTA",
                "Las dos torres, tomo 2 de El Señor de los Anillos|El Señor de los Anillos|2|MEDIA",
                "La saga de los Longevos 1.5 - Relato|La saga de los Longevos|1.5|MEDIA"})
        void detecta(String titulo, String saga, String numero, Confianza c) {
            Saga s = de(titulo).orElseThrow();
            assertThat(s.nombre()).isEqualTo(saga);
            assertThat(s.numero()).isEqualByComparingTo(numero);
            assertThat(s.confianza()).isEqualTo(c);
        }

        @ParameterizedTest(name = "{0}: no es saga")
        @CsvSource(delimiter = '|', value = {
                "Fahrenheit 451", "1984", "Fahrenheit 451 - Ray Bradbury", "El conde de Montecristo (Spanish Edition)",
                "Cien años de soledad", "Yo, robot", "Vol. 1 - Historia", "Rayuela (edición 2)", "Mi vida en 2030: memorias",
                "El principito (Ilustrado 3)"})
        void noDetecta(String titulo) {
            assertThat(de(titulo)).isEmpty();
        }

        @Test
        @DisplayName("revision 0.7.2: sin autor no se deduce saga, ni con marcador")
        void sinAutor() {
            assertThat(DetectorDeSagas.detectar("El pozo de la ascensión (Nacidos de la bruma, #2)", null, List.of()))
                    .isEmpty();
            assertThat(DetectorDeSagas.detectar("Word Document", "qa-datos-D04-docx.docx", null)).isEmpty();
        }

        @ParameterizedTest(name = "archivo {0}: no es saga")
        @CsvSource(delimiter = '|', value = {
                "qa-datos-D01-docx-con-titulos.docx", "qa datos D02 - docx sin titulos.docx",
                "lote-B07-escaneo.pdf", "Documento 3 - final.docx", "test 2 - prueba.epub", "Copia 2 - Informe.pdf",
                "IMG 12 - Pagina.pdf", "Serie D 01 - Algo.epub"})
        void archivosDeTrabajo(String archivo) {
            assertThat(DetectorDeSagas.detectar("Un libro cualquiera", archivo, List.of("Ana Pérez"))).isEmpty();
        }

        @Test
        @DisplayName("revision 0.7.2: «Nombre 2 - Título» suelto es una sugerencia; dos del mismo autor, saga segura")
        void prefijoEnGrupo() {
            UUID a = UUID.randomUUID();
            UUID b = UUID.randomUUID();
            UUID c = UUID.randomUUID();
            Map<UUID, Saga> r = DetectorDeSagas.agrupar(List.of(
                    new Libro(a, "Las crónicas del faro 1 - La llegada", List.of("Ana Pérez")),
                    new Libro(b, "Las crónicas del faro 2 - La tormenta", List.of("Pérez, Ana")),
                    new Libro(c, "Las crónicas del faro 3 - La marea", List.of("Otra Persona"))));
            assertThat(r).containsOnlyKeys(a, b);
            assertThat(r.get(b).nombre()).isEqualTo("Las crónicas del faro");
            assertThat(r.get(b).numero()).isEqualByComparingTo("2");
            assertThat(r.get(b).confianza()).isEqualTo(Confianza.ALTA);
        }

        @Test
        @DisplayName("del nombre del archivo, quitando el autor del principio")
        void archivo() {
            Saga s = DetectorDeSagas.detectar("El imperio final", "Brandon Sanderson - Nacidos de la bruma 01 - El imperio final.epub",
                    List.of("Brandon Sanderson")).orElseThrow();
            assertThat(s.nombre()).isEqualTo("Nacidos de la bruma");
            assertThat(s.numero()).isEqualByComparingTo("1");
            assertThat(s.motivo()).contains("archivo");
        }

        @Test
        @DisplayName("«Título 2» y «Título 3» del mismo autor forman saga (ALTA); uno solo, no")
        void grupoConNumero() {
            UUID a = UUID.randomUUID();
            UUID b = UUID.randomUUID();
            UUID c = UUID.randomUUID();
            UUID d = UUID.randomUUID();
            Map<UUID, Saga> r = DetectorDeSagas.agrupar(List.of(
                    new Libro(a, "Los juegos del hambre", List.of("Suzanne Collins")),
                    new Libro(b, "Los juegos del hambre 2", List.of("Collins, Suzanne")),
                    new Libro(c, "Los juegos del hambre 3", List.of("Suzanne Collins")),
                    new Libro(d, "Fahrenheit 451", List.of("Ray Bradbury"))));
            assertThat(r).containsOnlyKeys(b, c);
            assertThat(r.get(b).nombre()).isEqualTo("Los juegos del hambre");
            assertThat(r.get(c).numero()).isEqualByComparingTo("3");
            assertThat(r.get(c).confianza()).isEqualTo(Confianza.ALTA);
        }

        @Test
        @DisplayName("«Nombre: uno» y «Nombre: otro» del mismo autor: saga sin numero, MEDIA; de autores distintos, nada")
        void grupoConPrefijo() {
            UUID a = UUID.randomUUID();
            UUID b = UUID.randomUUID();
            UUID c = UUID.randomUUID();
            Map<UUID, Saga> r = DetectorDeSagas.agrupar(List.of(
                    new Libro(a, "Crónicas de la Torre: El valle de los lobos", List.of("Laura Gallego")),
                    new Libro(b, "Crónicas de la Torre: La maldición del maestro", List.of("Laura Gallego")),
                    new Libro(c, "Crónicas de la Torre: Otra", List.of("Otra Persona"))));
            assertThat(r).containsOnlyKeys(a, b);
            assertThat(r.get(a).numero()).isNull();
            assertThat(r.get(a).confianza()).isEqualTo(Confianza.MEDIA);
        }

        @Test
        @DisplayName("numeros: 1 a 99, ,5 y romanos canonicos; «I» suelto solo con palabra clave")
        void numeros() {
            assertThat(DetectorDeSagas.numero("IV", false)).isEqualByComparingTo("4");
            assertThat(DetectorDeSagas.numero("IIII", false)).isNull();
            assertThat(DetectorDeSagas.numero("I", false)).isNull();
            assertThat(DetectorDeSagas.numero("I", true)).isEqualByComparingTo("1");
            assertThat(DetectorDeSagas.numero("2,5", false)).isEqualByComparingTo("2.5");
            assertThat(DetectorDeSagas.numero("0", false)).isNull();
        }
    }
}
