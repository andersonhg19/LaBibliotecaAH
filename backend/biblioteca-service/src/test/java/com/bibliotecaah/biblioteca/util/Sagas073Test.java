package com.bibliotecaah.biblioteca.util;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;

/** (0.7.3) Colecciones editoriales que no son sagas y el idioma del ISBN. */
@DisplayName("0.7.3: colecciones editoriales e idioma del ISBN")
class Sagas073Test {

    @ParameterizedTest
    @ValueSource(strings = {"Histórica", "HISTORICA", "Booket", "Bestseller", "Best Seller", "Debolsillo", "Planeta",
            "Colección Austral", "Coleccion Booket", "Biblioteca Clásica", "Serie Negra", "Serie negra 12",
            "Novela histórica", "Narrativa", "Ediciones B", "Penguin Classics", "Obras completas", " "})
    @DisplayName("es una coleccion editorial, no una saga")
    void colecciones(String serie) {
        assertThat(ColeccionesEditoriales.esColeccion(serie)).isTrue();
    }

    @ParameterizedTest
    @ValueSource(strings = {"Saga del faro", "Empíreo", "Crónica del asesino de reyes", "Las torres de ceniza",
            "Harry Potter", "Bibliotecaria de las sombras", "Novelaria"})
    @DisplayName("una saga de verdad no se confunde con una coleccion")
    void sagas(String serie) {
        assertThat(ColeccionesEditoriales.esColeccion(serie)).isFalse();
    }

    @ParameterizedTest
    @CsvSource(nullValues = "-", value = {
            "es,    spa, true",
            "es-ES, spa, true",
            "spa,   es,  true",
            "en,    eng, true",
            "es,    fre, false",
            "es,    eng, false",
            "-,     spa, true",
            "-,     eng, false",
            "-,     fre, false",
            "es,    -,   false",
            "-,     -,   false"})
    @DisplayName("el ISBN solo sirve si la edicion es del idioma del libro (en español si el libro no lo dice)")
    void isbn(String libro, String edicion, boolean sirve) {
        assertThat(Idiomas.isbnSirve(libro, edicion)).isEqualTo(sirve);
    }

    @Test
    @DisplayName("codigos de idioma a ISO 639-1")
    void iso1() {
        assertThat(Idiomas.iso1("spa")).isEqualTo("es");
        assertThat(Idiomas.iso1("ES_es")).isEqualTo("es");
        assertThat(Idiomas.iso1("ger")).isEqualTo("de");
        assertThat(Idiomas.iso1("xyz")).isNull();
        assertThat(Idiomas.iso1("español")).isNull();
    }
}
