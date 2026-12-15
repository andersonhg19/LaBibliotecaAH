package com.bibliotecaah.biblioteca.util;

import java.text.Normalizer;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * (0.7.2) ¿Es este candidato de Open Library el mismo libro? Puntua titulo y autor y da una confianza:
 *
 * <ul>
 *   <li><b>ALTA</b> (se aplica sola, solo en huecos): encontrado por el ISBN del libro con un titulo parecido
 *       (similitud &gt;= {@value #ISBN_TITULO}); o por titulo con el MISMO autor (apellido) y titulo casi igual
 *       (&gt;= {@value #ALTA_TITULO}).</li>
 *   <li><b>MEDIA</b> (queda como sugerencia, nunca se aplica sola): mismo autor con titulo parecido
 *       (&gt;= {@value #MEDIA_TITULO}); o el libro no tiene autor y el titulo es igual (&gt;= {@value #ALTA_TITULO});
 *       o el ISBN coincide pero el titulo no se parece.</li>
 *   <li><b>BAJA</b>: lo demas (se ignora). Un autor distinto siempre es BAJA.</li>
 * </ul>
 *
 * La similitud de titulos compara sin tildes, mayusculas, signos ni articulos iniciales, el titulo entero y el
 * titulo sin subtitulo (lo de despues de «:», « - » o «(»), y se queda con la mejor (distancia de Levenshtein
 * normalizada). Umbrales probados en {@code CoincidenciaDeLibroTest}.
 */
public final class CoincidenciaDeLibro {

    public enum Confianza { ALTA, MEDIA, BAJA }

    static final double ALTA_TITULO = 0.9;
    static final double MEDIA_TITULO = 0.7;
    static final double ISBN_TITULO = 0.5;

    private static final Pattern SIGNOS = Pattern.compile("[^\\p{L}\\p{N}]+");
    private static final Pattern TILDES = Pattern.compile("\\p{M}+");
    private static final Set<String> ARTICULOS = Set.of("el", "la", "los", "las", "un", "una", "lo", "the", "a", "an",
            "le", "les", "il", "der", "die", "das");
    /** Particulas de apellido que no identifican a nadie por si solas. */
    private static final Set<String> PARTICULAS = Set.of("de", "del", "la", "las", "los", "y", "van", "von", "da", "di",
            "jr", "sr");

    private CoincidenciaDeLibro() { }

    /**
     * @param porIsbn el candidato salio de buscar por el ISBN del libro
     */
    public static Confianza confianza(String titulo, List<String> autores, String tituloCandidato,
                                      List<String> autoresCandidato, boolean porIsbn) {
        double sim = similitudTitulo(titulo, tituloCandidato);
        Boolean mismoAutor = mismoAutor(autores, autoresCandidato);
        if (Boolean.FALSE.equals(mismoAutor)) return Confianza.BAJA;
        if (porIsbn) return sim >= ISBN_TITULO ? Confianza.ALTA : Confianza.MEDIA;
        if (mismoAutor == null) return sim >= ALTA_TITULO ? Confianza.MEDIA : Confianza.BAJA;
        if (sim >= ALTA_TITULO) return Confianza.ALTA;
        return sim >= MEDIA_TITULO ? Confianza.MEDIA : Confianza.BAJA;
    }

    /** 0 a 1: lo mejor entre comparar los titulos enteros y sin subtitulo. */
    public static double similitudTitulo(String a, String b) {
        if (a == null || b == null) return 0;
        double entero = similitud(normalizar(a), normalizar(b));
        double base = similitud(normalizar(sinSubtitulo(a)), normalizar(sinSubtitulo(b)));
        return Math.max(entero, base);
    }

    /**
     * ¿Comparten autor? null si alguno no tiene autores (no se puede saber). Mismo autor = algun apellido (palabra
     * significativa de al menos 3 letras) de un autor del libro esta en algun autor del candidato.
     */
    public static Boolean mismoAutor(List<String> autores, List<String> autoresCandidato) {
        if (autores == null || autores.isEmpty() || autoresCandidato == null || autoresCandidato.isEmpty()) return null;
        Set<String> delCandidato = new HashSet<>();
        for (String a : autoresCandidato) delCandidato.addAll(palabras(a));
        for (String a : autores) {
            for (String p : palabras(a)) {
                if (delCandidato.contains(p)) return true;
            }
        }
        return false;
    }

    /** Minusculas, sin tildes ni signos y sin articulo inicial: "¡El Señor de los Anillos!" -> "senor de los anillos". */
    public static String normalizar(String s) {
        if (s == null) return "";
        String t = TILDES.matcher(Normalizer.normalize(s, Normalizer.Form.NFD)).replaceAll("");
        t = SIGNOS.matcher(t.toLowerCase(Locale.ROOT)).replaceAll(" ").trim();
        int espacio = t.indexOf(' ');
        if (espacio > 0 && ARTICULOS.contains(t.substring(0, espacio))) t = t.substring(espacio + 1);
        return t;
    }

    /** Lo de antes de «:», « - », « — » o «(»; si no hay, el titulo entero. */
    public static String sinSubtitulo(String s) {
        if (s == null) return "";
        String[] partes = s.split("\\s*(:|\\s[-–—]\\s|\\()", 2);
        return partes[0].isBlank() ? s : partes[0];
    }

    private static Set<String> palabras(String autor) {
        Set<String> r = new HashSet<>();
        for (String p : normalizar(autor).split(" ")) {
            if (p.length() >= 3 && !PARTICULAS.contains(p)) r.add(p);
        }
        return r;
    }

    /** 1 - distancia de Levenshtein / longitud mayor. */
    static double similitud(String a, String b) {
        if (a.isEmpty() || b.isEmpty()) return 0;
        if (a.equals(b)) return 1;
        int[] previa = new int[b.length() + 1];
        int[] actual = new int[b.length() + 1];
        for (int j = 0; j <= b.length(); j++) previa[j] = j;
        for (int i = 1; i <= a.length(); i++) {
            actual[0] = i;
            for (int j = 1; j <= b.length(); j++) {
                int coste = a.charAt(i - 1) == b.charAt(j - 1) ? 0 : 1;
                actual[j] = Math.min(Math.min(actual[j - 1] + 1, previa[j] + 1), previa[j - 1] + coste);
            }
            int[] t = previa;
            previa = actual;
            actual = t;
        }
        return 1.0 - (double) previa[b.length()] / Math.max(a.length(), b.length());
    }
}
