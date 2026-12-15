package com.bibliotecaah.biblioteca.util;

import com.bibliotecaah.biblioteca.util.CoincidenciaDeLibro.Confianza;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * (0.7.2) Saga y numero deducidos del titulo o del nombre del archivo, sin salir de casa.
 *
 * <ul>
 *   <li>«Título (Saga X, #3)», «Título [Saga X 3]» → ALTA.</li>
 *   <li>«Saga X 2 - Título», «Saga X, libro 2: Título» → ALTA con palabra clave (#, libro, tomo, vol.) o con un
 *       nombre de al menos dos palabras y numero hasta 30; si no, MEDIA (p. ej. «Dune 2 - El mesías»).</li>
 *   <li>«Libro 2 de la saga X» → ALTA (con «saga», «serie», «trilogía»…); «Tomo 2 de X» → MEDIA.</li>
 *   <li>«Título 2», «Título II» solo cuentan en grupo ({@link #agrupar}): dos o mas libros del mismo autor con el
 *       mismo nombre y numeros distintos → ALTA. Varios libros del mismo autor con el mismo «Nombre: …» → MEDIA, sin
 *       numero.</li>
 * </ul>
 *
 * Numeros de 1 a 99 (admite ,5 y romanos II–XCIX; «I» suelto solo con palabra clave o entre parentesis). Nunca
 * es saga lo que parece una edicion («Spanish Edition», «Edición especial»). Probado en {@code DetectorDeSagasTest}.
 */
public final class DetectorDeSagas {

    /** Lo deducido; {@code numero} null si solo se sabe el nombre. */
    public record Saga(String nombre, BigDecimal numero, Confianza confianza, String motivo) { }

    /** Lo minimo de un libro para agruparlo. */
    public record Libro(UUID id, String titulo, List<String> autores) { }

    private record Miembro(UUID id, String nombre, BigDecimal numero) { }

    private static final int FLAGS = Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE;
    private static final String NUM = "(?<num>\\d{1,2}(?:[.,]5)?|(?-i:[IVXLC]{1,7}))";
    private static final String CLAVE = "(?<kw>#\\s*|n[ºo°]\\.?\\s*|no\\.\\s*|libro\\s+|vol(?:\\.|umen)?\\s*|tomo\\s+"
            + "|book\\s+|parte\\s+)";
    /** «Título (Saga X, #3)» o con corchetes. */
    private static final Pattern PARENTESIS = Pattern.compile("^(?<titulo>.+?)\\s*[(\\[]\\s*"
            + "(?<saga>[^()\\[\\]]*?\\p{L}[^()\\[\\]]*?)\\s*[,;:]?\\s*" + CLAVE + "?" + NUM + "\\s*[)\\]]\\s*$", FLAGS);
    /** «Saga X 2 - Título». */
    private static final Pattern PREFIJO = Pattern.compile("^(?<saga>[^\\d()\\[\\]]*?\\p{L}[^\\d()\\[\\]]*?)\\s*[,;]?\\s*"
            + CLAVE + "?" + NUM + "\\s*(?:[-–—:.]|\\s[-–—]\\s)\\s*(?<titulo>\\S.*)$", FLAGS);
    /** «Libro 2 de la saga X». */
    private static final Pattern LIBRO_DE = Pattern.compile("(?:^|[\\s,(])(?:libro|tomo|volumen|vol\\.)\\s+" + NUM
            + "\\s+de\\s+(?:(?:la|el)\\s+(?<tipo>saga|serie|trilog[ií]a|tetralog[ií]a|ciclo)\\s+)?"
            + "(?<saga>[^()\\[\\],]*?\\p{L}[^()\\[\\],]*?)\\s*\\)?\\s*$", FLAGS);
    /** «Título 2», «Título II», «Título, tomo 2» (solo en grupo, o MEDIA con palabra clave). */
    private static final Pattern SUFIJO = Pattern.compile("^(?<saga>.*?\\p{L}.*?)[\\s,]+" + CLAVE + "?"
            + "(?<num>\\d{1,2}|(?-i:[IVXLC]{2,7}))$", FLAGS);
    private static final Set<String> NO_SON_SAGA = Set.of("edicion", "edition", "spanish edition", "edicion especial",
            "ed", "version", "version espanola", "spanish", "espanol", "ebook", "epub", "pdf", "parte", "libro", "tomo",
            "capitulo", "vol", "volumen", "book", "numero", "anotado", "ilustrado", "illustrated", "annotated", "completo", "complete");

    private DetectorDeSagas() { }

    /** Del titulo y, si no da nada, del nombre del archivo (sin extension). */
    public static Optional<Saga> detectar(String titulo, String nombreArchivo, List<String> autores) {
        Optional<Saga> s = deTexto(titulo, autores, "el título");
        if (s.isPresent() || nombreArchivo == null) return s;
        return deTexto(limpiarNombre(nombreArchivo), autores, "el nombre del archivo");
    }

    static Optional<Saga> deTexto(String texto, List<String> autores, String deDonde) {
        if (texto == null || texto.isBlank()) return Optional.empty();
        String t = texto.trim().replaceAll("\\s+", " ");
        Matcher m = PARENTESIS.matcher(t);
        if (m.matches()) {
            Optional<Saga> r = saga(m.group("saga"), m.group("num"), true, Confianza.ALTA, autores, deDonde);
            if (r.isPresent()) return r;
        }
        m = LIBRO_DE.matcher(t);
        if (m.find()) {
            Confianza c = m.group("tipo") != null ? Confianza.ALTA : Confianza.MEDIA;
            Optional<Saga> r = saga(m.group("saga"), m.group("num"), true, c, autores, deDonde);
            if (r.isPresent()) return r;
        }
        m = PREFIJO.matcher(t);
        if (m.matches()) {
            boolean clave = m.group("kw") != null;
            String nombre = sinAutor(m.group("saga"), autores);
            BigDecimal n = numero(m.group("num"), clave);
            boolean dosPalabras = nombre != null && nombre.trim().split(" ").length >= 2;
            boolean arabigo = m.group("num").matches("\\d.*");
            Confianza c = clave || (dosPalabras && arabigo && n != null && n.intValue() <= 30) ? Confianza.ALTA
                    : Confianza.MEDIA;
            Optional<Saga> r = saga(nombre, m.group("num"), clave, c, autores, deDonde);
            if (r.isPresent()) return r;
        }
        m = SUFIJO.matcher(t);
        if (m.matches() && m.group("kw") != null) {
            return saga(m.group("saga"), m.group("num"), true, Confianza.MEDIA, autores, deDonde);
        }
        return Optional.empty();
    }

    /**
     * Sagas que solo se ven juntando libros del mismo autor (primer autor): «Nombre 2» y «Nombre 3» → ALTA con su
     * numero; «Nombre: uno» y «Nombre: otro» → MEDIA sin numero. Devuelve solo los libros que forman grupo.
     */
    public static Map<UUID, Saga> agrupar(List<Libro> libros) {
        Map<String, List<Miembro>> conNumero = new LinkedHashMap<>();
        Map<String, List<Miembro>> conPrefijo = new LinkedHashMap<>();
        for (Libro l : libros) {
            String autor = autorClave(l.autores());
            if (autor == null || l.titulo() == null) continue;
            String t = l.titulo().trim().replaceAll("\\s+", " ");
            Matcher m = SUFIJO.matcher(t);
            if (m.matches()) {
                BigDecimal n = numero(m.group("num"), m.group("kw") != null);
                if (n != null && !noEsSaga(m.group("saga"))) {
                    conNumero.computeIfAbsent(autor + "|" + CoincidenciaDeLibro.normalizar(m.group("saga")),
                            k -> new ArrayList<>()).add(new Miembro(l.id(), m.group("saga").trim(), n));
                    continue;
                }
            }
            int dosPuntos = t.indexOf(':');
            if (dosPuntos > 0) {
                String prefijo = t.substring(0, dosPuntos).trim();
                String norm = CoincidenciaDeLibro.normalizar(prefijo);
                if (norm.split(" ").length >= 2 && norm.length() >= 6 && !noEsSaga(prefijo)) {
                    conPrefijo.computeIfAbsent(autor + "|" + norm, k -> new ArrayList<>())
                            .add(new Miembro(l.id(), prefijo, null));
                }
            }
        }
        Map<UUID, Saga> r = new HashMap<>();
        for (List<Miembro> g : conNumero.values()) {
            long distintos = g.stream().map(x -> x.numero().stripTrailingZeros()).distinct().count();
            if (g.size() < 2 || distintos != g.size()) continue;
            String nombre = g.get(0).nombre();
            for (Miembro x : g) {
                r.put(x.id(), new Saga(recortar(nombre), x.numero(), Confianza.ALTA,
                        "varios libros del mismo autor se llaman «" + nombre + " N»"));
            }
        }
        for (List<Miembro> g : conPrefijo.values()) {
            if (g.size() < 2) continue;
            String nombre = g.get(0).nombre();
            for (Miembro x : g) {
                r.putIfAbsent(x.id(), new Saga(recortar(nombre), null, Confianza.MEDIA,
                        "varios libros del mismo autor empiezan por «" + nombre + ":»"));
            }
        }
        return r;
    }

    // ------------------------------------------------------------------ ayudas

    private static Optional<Saga> saga(String nombre, String num, boolean conClave, Confianza c, List<String> autores,
                                       String deDonde) {
        String limpio = sinAutor(nombre, autores);
        BigDecimal n = numero(num, conClave);
        if (limpio == null || n == null || noEsSaga(limpio)) return Optional.empty();
        return Optional.of(new Saga(recortar(limpio), n, c, "se deduce de " + deDonde));
    }

    /** «Autor - Saga X» → «Saga X» si el trozo es del autor del libro; guiones y comas sobrantes fuera. */
    static String sinAutor(String nombre, List<String> autores) {
        if (nombre == null) return null;
        String[] trozos = nombre.split("\\s[-–—]\\s");
        StringBuilder r = new StringBuilder();
        for (String trozo : trozos) {
            if (autores != null && !autores.isEmpty()
                    && Boolean.TRUE.equals(CoincidenciaDeLibro.mismoAutor(List.of(trozo), autores))
                    && CoincidenciaDeLibro.normalizar(trozo).split(" ").length <= 4) {
                continue;
            }
            if (!r.isEmpty()) r.append(" - ");
            r.append(trozo.trim());
        }
        String s = r.toString().replaceAll("^[\\s,;:#-]+|[\\s,;:#-]+$", "").trim();
        return s.isEmpty() ? null : s;
    }

    private static boolean noEsSaga(String nombre) {
        String n = CoincidenciaDeLibro.normalizar(nombre);
        return n.length() < 3 || NO_SON_SAGA.contains(n) || n.matches("\\d+");
    }

    /** 1 a 99 (y ,5); romanos II-XCIX, y «I» solo con palabra clave. null si no vale. */
    static BigDecimal numero(String s, boolean conClave) {
        if (s == null) return null;
        String t = s.trim().replace(',', '.').toUpperCase(Locale.ROOT);
        BigDecimal n;
        if (t.matches("\\d{1,2}(\\.5)?")) {
            n = new BigDecimal(t);
        } else {
            int r = romano(t);
            if (r <= 0 || (r == 1 && !conClave)) return null;
            n = BigDecimal.valueOf(r);
        }
        if (n.signum() <= 0 || n.compareTo(BigDecimal.valueOf(99)) > 0) return null;
        return n.setScale(2, RoundingMode.DOWN);
    }

    /** Romano bien formado (canonico) a entero; 0 si no lo es. */
    static int romano(String s) {
        if (!s.matches("[IVXLC]+")) return 0;
        Map<Character, Integer> v = Map.of('I', 1, 'V', 5, 'X', 10, 'L', 50, 'C', 100);
        int total = 0;
        for (int i = 0; i < s.length(); i++) {
            int a = v.get(s.charAt(i));
            int b = i + 1 < s.length() ? v.get(s.charAt(i + 1)) : 0;
            total += a < b ? -a : a;
        }
        return aRomano(total).equals(s) ? total : 0;
    }

    private static String aRomano(int n) {
        int[] valores = {100, 90, 50, 40, 10, 9, 5, 4, 1};
        String[] letras = {"C", "XC", "L", "XL", "X", "IX", "V", "IV", "I"};
        StringBuilder r = new StringBuilder();
        int resto = n;
        for (int i = 0; i < valores.length; i++) {
            while (resto >= valores[i]) {
                r.append(letras[i]);
                resto -= valores[i];
            }
        }
        return r.toString();
    }

    /** El primer autor con sus palabras ordenadas: «Sanderson, Brandon» y «Brandon Sanderson» agrupan juntos. */
    private static String autorClave(List<String> autores) {
        if (autores == null || autores.isEmpty()) return null;
        String n = CoincidenciaDeLibro.normalizar(autores.get(0));
        if (n.isEmpty()) return null;
        return java.util.Arrays.stream(n.split(" ")).sorted().reduce((a, b) -> a + " " + b).orElse(n);
    }

    /** «Saga_X 02 - Título.epub» → «Saga X 02 - Título». */
    static String limpiarNombre(String nombre) {
        String sinExt = nombre.replaceFirst("\\.[A-Za-z0-9]{2,5}$", "");
        return sinExt.replace('_', ' ').replaceAll("\\s+", " ").trim();
    }

    private static String recortar(String s) {
        return s.length() <= 300 ? s : s.substring(0, 300);
    }
}
