package com.bibliotecaah.biblioteca.client;

import com.bibliotecaah.biblioteca.client.WikidataClient.Miembro;
import com.bibliotecaah.biblioteca.client.WikidataClient.Serie;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** (0.7.3) Las piezas sin red de Wikidata y del idioma de una edicion de Open Library. */
@DisplayName("0.7.3: Wikidata y el idioma de la edicion (sin red)")
class Sagas073ClientesTest {

    private static Miembro m(String titulo, String autor, String numero) {
        return new Miembro("Q1", List.of(titulo), List.of(autor), numero == null ? null : new BigDecimal(numero));
    }

    @Test
    @DisplayName("una saga numerada: el total son los numeros enteros distintos (la precuela 0,5 no cuenta)")
    void total() {
        Serie s = WikidataClient.evaluar("Q9", "Las torres", List.of(m("Uno", "Lucía Marín", "1"),
                m("Dos", "Lucía Marín", "2"), m("Tres", "Lucía Marín", "3"), m("Cero", "Lucía Marín", "0.5")));
        assertThat(s).isNotNull();
        assertThat(s.total()).isEqualTo(3);
        assertThat(WikidataClient.evaluar("Q9", "Las torres", List.of(m("Uno", "Lucía Marín", null))).total())
                .as("sin numeros no hay total").isNull();
    }

    @Test
    @DisplayName("no es saga: una coleccion editorial, ni obras de autores distintos sin numero, ni sin nombre")
    void noSonSaga() {
        assertThat(WikidataClient.evaluar("Q9", "Colección Austral", List.of(m("Uno", "Rosa Gil", "1")))).isNull();
        assertThat(WikidataClient.evaluar("Q9", "Histórica", List.of(m("Uno", "Rosa Gil", "1")))).isNull();
        assertThat(WikidataClient.evaluar("Q9", "Lecturas de verano",
                List.of(m("Uno", "Pablo Sanz", null), m("Dos", "Marta Vidal", null)))).isNull();
        assertThat(WikidataClient.evaluar("Q9", null, List.of(m("Uno", "Rosa Gil", "1")))).isNull();
        assertThat(WikidataClient.evaluar("Q9", "Saga compartida",
                List.of(m("Uno", "Pablo Sanz", "1"), m("Dos", "Marta Vidal", "2"))))
                .as("numerada, aunque sea a cuatro manos, si es saga").isNotNull();
    }

    @Test
    @DisplayName("el texto que va a Wikidata: NFC, sin controles, como mucho 200; sin articulo ni operadores")
    void texto() {
        assertThat(WikidataClient.nfc("E\u0301lite\n  roja")).isEqualTo("\u00C9lite roja");
        assertThat(WikidataClient.nfc("x".repeat(300))).hasSize(200);
        assertThat(WikidataClient.sinArticulo("La Élite")).isEqualTo("Élite");
        assertThat(WikidataClient.sinArticulo("The \"Elite\" (2)")).isEqualTo("Elite 2");
        assertThat(WikidataClient.sinArticulo("Alas de sangre")).isEqualTo("Alas de sangre");
    }

    @Test
    @DisplayName("el nombre ingles de una serie sin «series»: «Robert Langdon series» → «Robert Langdon»")
    void sinSeries() {
        assertThat(WikidataClient.sinSeries("Robert Langdon series")).isEqualTo("Robert Langdon");
        assertThat(WikidataClient.sinSeries("The Selection (series)")).isEqualTo("The Selection");
        assertThat(WikidataClient.sinSeries("Harry Potter")).isEqualTo("Harry Potter");
    }

    @Test
    @DisplayName("el numero en la serie: «2», «2.5», «2,5»; lo demas no")
    void numero() {
        assertThat(WikidataClient.numero("2")).isEqualByComparingTo("2");
        assertThat(WikidataClient.numero("2,5")).isEqualByComparingTo("2.5");
        assertThat(WikidataClient.numero("libro dos", "3")).isEqualByComparingTo("3");
        assertThat(WikidataClient.numero("II", null)).isNull();
    }

    @Test
    @DisplayName("es miembro: titulo casi igual (en español o ingles) y mismo autor")
    void miembro() {
        Miembro x = new Miembro("Q1", List.of("La torre del ocaso", "The Dusk Tower"), List.of("Lucía Marín"),
                new BigDecimal("2"));
        assertThat(WikidataClient.esMiembro(x, "La Torre del Ocaso", List.of("Lucia Marin"))).isTrue();
        assertThat(WikidataClient.esMiembro(x, "The Dusk Tower", List.of("Marín, Lucía"))).isTrue();
        assertThat(WikidataClient.esMiembro(x, "La torre del ocaso", List.of("Otra Persona"))).isFalse();
        assertThat(WikidataClient.esMiembro(x, "La torre del alba", List.of("Lucía Marín"))).isFalse();
    }

    @Test
    @DisplayName("idioma de la edicion de Open Library: «/languages/spa» → es; varios distintos o ninguno → null")
    void idiomaDeEdicion() throws Exception {
        ObjectMapper j = new ObjectMapper();
        assertThat(OpenLibraryClient.idiomaDe(j.readTree("{\"languages\":[{\"key\":\"/languages/spa\"}]}"))).isEqualTo("es");
        assertThat(OpenLibraryClient.idiomaDe(j.readTree("{\"languages\":[{\"key\":\"/languages/fre\"}]}"))).isEqualTo("fr");
        assertThat(OpenLibraryClient.idiomaDe(j.readTree(
                "{\"languages\":[{\"key\":\"/languages/spa\"},{\"key\":\"/languages/eng\"}]}"))).isNull();
        assertThat(OpenLibraryClient.idiomaDe(j.readTree("{}"))).isNull();
        assertThat(OpenLibraryClient.idiomaDe(null)).isNull();
    }
}
