package com.bibliotecaah.biblioteca.util;

import java.util.Locale;
import java.util.Map;

/**
 * (0.7.3) Codigos de idioma a ISO 639-1 («es», «en»…): los de Open Library («spa», «eng», MARC) y los de los
 * libros («es-ES», «spa», «es»). Para no rellenar el ISBN de una edicion en otro idioma.
 */
public final class Idiomas {

    private static final Map<String, String> TRES = Map.ofEntries(
            Map.entry("spa", "es"), Map.entry("esp", "es"), Map.entry("eng", "en"), Map.entry("fre", "fr"),
            Map.entry("fra", "fr"), Map.entry("ger", "de"), Map.entry("deu", "de"), Map.entry("ita", "it"),
            Map.entry("por", "pt"), Map.entry("cat", "ca"), Map.entry("glg", "gl"), Map.entry("baq", "eu"),
            Map.entry("eus", "eu"), Map.entry("dut", "nl"), Map.entry("nld", "nl"), Map.entry("rus", "ru"),
            Map.entry("jpn", "ja"), Map.entry("chi", "zh"), Map.entry("zho", "zh"), Map.entry("pol", "pl"),
            Map.entry("swe", "sv"), Map.entry("dan", "da"), Map.entry("nor", "no"), Map.entry("fin", "fi"),
            Map.entry("gre", "el"), Map.entry("ell", "el"), Map.entry("tur", "tr"), Map.entry("ara", "ar"),
            Map.entry("heb", "he"), Map.entry("kor", "ko"), Map.entry("lat", "la"), Map.entry("rum", "ro"),
            Map.entry("ron", "ro"), Map.entry("hun", "hu"), Map.entry("cze", "cs"), Map.entry("ces", "cs"));

    private Idiomas() { }

    /** ISO 639-1 en minusculas, o null si no se reconoce. */
    public static String iso1(String codigo) {
        if (codigo == null) return null;
        String c = codigo.trim().toLowerCase(Locale.ROOT);
        int corte = c.indexOf('-') >= 0 ? c.indexOf('-') : c.indexOf('_');
        if (corte > 0) c = c.substring(0, corte);
        if (c.length() == 2 && c.chars().allMatch(Character::isLetter)) return c;
        return c.length() == 3 ? TRES.get(c) : null;
    }

    /**
     * ¿Sirve el ISBN de una edicion en {@code idiomaEdicion} para un libro en {@code idiomaLibro}? Mismo idioma; si
     * el libro no lo dice, solo una edicion en español (la biblioteca es de una familia hispanohablante). Si la
     * edicion no lo dice, no.
     */
    public static boolean isbnSirve(String idiomaLibro, String idiomaEdicion) {
        String edicion = iso1(idiomaEdicion);
        if (edicion == null) return false;
        String libro = iso1(idiomaLibro);
        return libro == null ? edicion.equals("es") : edicion.equals(libro);
    }
}
