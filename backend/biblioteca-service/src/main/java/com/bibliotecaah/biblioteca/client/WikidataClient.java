package com.bibliotecaah.biblioteca.client;

import com.bibliotecaah.biblioteca.util.CoincidenciaDeLibro;
import com.bibliotecaah.biblioteca.util.ColeccionesEditoriales;
import com.fasterxml.jackson.databind.JsonNode;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Supplier;
import java.util.regex.Pattern;

/**
 * (0.7.3) Sagas desde Wikidata (SPARQL en query.wikidata.org, sin clave). Open Library casi nunca dice la serie de
 * un libro (el ensayo de la 0.7.2 en produccion encontro 3 de 78, y una era una coleccion editorial); Wikidata si:
 * «parte de la serie» (P179) con su «numero en la serie» (P1545).
 *
 * <ul>
 *   <li>{@link #sagaDe}: busca la obra por titulo (etiqueta o alias en español o ingles, con la busqueda de
 *       entidades de Wikidata) y se queda con la que tiene el MISMO autor (P50) y un titulo casi igual (≥ 0,9).</li>
 *   <li>{@link #serie}: todas las obras de esa serie con su numero y sus titulos, para poner la saga a los hermanos
 *       y saber el TOTAL («Libro 2 de 5»).</li>
 * </ul>
 * Solo sale el titulo del libro (y el identificador Q de la serie); nada del usuario. Una peticion por segundo como
 * mucho, cache de 24 h y User-Agent generico. Si Wikidata no responde, no hay saga (nunca rompe el completado).
 */
@Slf4j
@Component
public class WikidataClient {

    /** Una obra de una serie: sus titulos (es/en, etiquetas y alias), sus autores y su numero (null si no tiene). */
    public record Miembro(String qid, List<String> titulos, List<String> autores, BigDecimal numero) { }

    /** Una serie: nombre (español si hay), sus obras y el total de numeradas (null si ninguna lo esta). */
    public record Serie(String qid, String nombre, List<Miembro> miembros, Integer total) { }

    /** Lo encontrado para un libro: su serie y su numero en ella. */
    public record SagaWikidata(Serie serie, BigDecimal numero) { }

    static final double TITULO_MINIMO = 0.9;
    static final int MAXIMO_EN_CACHE = 2000;
    static final long VIGENCIA_MS = 24L * 60 * 60 * 1000;
    private static final Pattern QID = Pattern.compile("^Q\\d{1,12}$");
    private static final Pattern NUMERO = Pattern.compile("^\\d{1,3}(?:[.,]\\d{1,2})?$");

    private record Guardado(Object valor, long hasta) { }

    private final RestClient api;
    private final boolean habilitado;
    private final long pausaMs;
    private final Map<String, Guardado> cache = new LinkedHashMap<>(64, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, Guardado> e) {
            return size() > MAXIMO_EN_CACHE;
        }
    };
    private long siguienteTurno;

    public WikidataClient(@Qualifier("clienteDeWikidata") RestClient api,
                          @Value("${biblioteca.wikidata.habilitado:true}") boolean habilitado,
                          @Value("${biblioteca.wikidata.pausa-ms:1000}") long pausaMs) {
        this.api = api;
        this.habilitado = habilitado;
        this.pausaMs = pausaMs;
    }

    /** La saga de un libro segun Wikidata (titulo casi igual y mismo autor), o vacio. Nunca lanza. */
    public Optional<SagaWikidata> sagaDe(String titulo, List<String> autores) {
        if (!habilitado || titulo == null || titulo.isBlank() || autores == null || autores.isEmpty()) {
            return Optional.empty();
        }
        String buscado = CoincidenciaDeLibro.sinSubtitulo(titulo).trim();
        List<Encontrada> encontradas = enCache("buscar:" + buscado.toLowerCase(java.util.Locale.ROOT),
                () -> buscar(buscado));
        if (encontradas == null) return Optional.empty();
        Encontrada mejor = encontradas.stream()
                .filter(x -> Boolean.TRUE.equals(CoincidenciaDeLibro.mismoAutor(autores, x.autores())))
                .filter(x -> similitud(titulo, x.titulos()) >= TITULO_MINIMO)
                .max(Comparator.comparingDouble(x -> similitud(titulo, x.titulos())))
                .orElse(null);
        if (mejor == null) return Optional.empty();
        Serie s = serie(mejor.serieQid()).orElse(null);
        if (s == null) return Optional.empty();
        return Optional.of(new SagaWikidata(s, mejor.numero()));
    }

    /** La serie con sus obras; vacio si no responde, si es una coleccion editorial o si no parece una saga. */
    public Optional<Serie> serie(String qid) {
        if (!habilitado || qid == null || !QID.matcher(qid).matches()) return Optional.empty();
        Serie s = enCache("serie:" + qid, () -> pedirSerie(qid));
        return Optional.ofNullable(s);
    }

    /**
     * (0.7.3, coherencia) La serie de Wikidata con ese nombre (etiqueta o alias casi igual) y alguna obra del mismo
     * autor; vacio si no. Para que una saga que salio de Open Library o del titulo llegue tambien a sus hermanos.
     */
    public Optional<Serie> seriePorNombre(String nombre, List<String> autores) {
        if (!habilitado || nombre == null || nombre.isBlank() || autores == null || autores.isEmpty()) {
            return Optional.empty();
        }
        String buscado = nombre.trim();
        List<String[]> candidatas = enCache("nombre:" + buscado.toLowerCase(java.util.Locale.ROOT),
                () -> buscarSeries(buscado));
        if (candidatas == null) return Optional.empty();
        for (String[] c : candidatas) {
            if (similitud(nombre, partir(c[1])) < TITULO_MINIMO) continue;
            Serie s = serie(c[0]).orElse(null);
            if (s != null && s.miembros().stream()
                    .anyMatch(m -> Boolean.TRUE.equals(CoincidenciaDeLibro.mismoAutor(autores, m.autores())))) {
                return Optional.of(s);
            }
        }
        return Optional.empty();
    }

    /** Las series (algo es «parte de» ellas) con ese nombre: [qid, nombres separados por «|»]. */
    private List<String[]> buscarSeries(String nombre) {
        String consulta = """
                SELECT ?serie (GROUP_CONCAT(DISTINCT ?n; separator="|") AS ?nombres) WHERE {
                  { SERVICE wikibase:mwapi { bd:serviceParam wikibase:endpoint "www.wikidata.org";
                      wikibase:api "EntitySearch"; mwapi:search "%1$s"; mwapi:language "es".
                      ?serie wikibase:apiOutputItem mwapi:item. } }
                  UNION
                  { SERVICE wikibase:mwapi { bd:serviceParam wikibase:endpoint "www.wikidata.org";
                      wikibase:api "EntitySearch"; mwapi:search "%1$s"; mwapi:language "en".
                      ?serie wikibase:apiOutputItem mwapi:item. } }
                  FILTER EXISTS { ?obra wdt:P179 ?serie }
                  OPTIONAL { ?serie rdfs:label|skos:altLabel ?n . FILTER(LANG(?n) IN ("es", "en", "mul")) }
                } GROUP BY ?serie LIMIT 10""".formatted(literal(nombre));
        JsonNode filas = pedir(consulta);
        List<String[]> r = new ArrayList<>();
        for (JsonNode f : filas) {
            String q = qidDe(valor(f, "serie"));
            if (q != null) r.add(new String[] {q, valor(f, "nombres")});
        }
        return r;
    }

    /** ¿Este libro (titulo y autores) es la obra {@code m} de la serie? */
    public static boolean esMiembro(Miembro m, String titulo, List<String> autores) {
        return Boolean.TRUE.equals(CoincidenciaDeLibro.mismoAutor(autores, m.autores()))
                && similitud(titulo, m.titulos()) >= TITULO_MINIMO;
    }

    static double similitud(String titulo, List<String> titulos) {
        double mejor = 0;
        for (String t : titulos) mejor = Math.max(mejor, CoincidenciaDeLibro.similitudTitulo(titulo, t));
        return mejor;
    }

    // ------------------------------------------------------------------ consultas

    private record Encontrada(String qid, List<String> titulos, List<String> autores, String serieQid,
                              BigDecimal numero) { }

    private List<Encontrada> buscar(String titulo) {
        String t = literal(titulo);
        String consulta = """
                SELECT ?item ?serie ?ord ?ord2
                  (GROUP_CONCAT(DISTINCT ?t; separator="|") AS ?titulos)
                  (GROUP_CONCAT(DISTINCT ?a; separator="|") AS ?autores) WHERE {
                  { SERVICE wikibase:mwapi { bd:serviceParam wikibase:endpoint "www.wikidata.org";
                      wikibase:api "EntitySearch"; mwapi:search "%1$s"; mwapi:language "es".
                      ?item wikibase:apiOutputItem mwapi:item. } }
                  UNION
                  { SERVICE wikibase:mwapi { bd:serviceParam wikibase:endpoint "www.wikidata.org";
                      wikibase:api "EntitySearch"; mwapi:search "%1$s"; mwapi:language "en".
                      ?item wikibase:apiOutputItem mwapi:item. } }
                  ?item p:P179 ?st . ?st ps:P179 ?serie .
                  OPTIONAL { ?st pq:P1545 ?ord }
                  OPTIONAL { ?item wdt:P1545 ?ord2 }
                  ?item wdt:P50 ?autor .
                  OPTIONAL { ?autor rdfs:label ?a . FILTER(LANG(?a) IN ("es", "en", "mul")) }
                  OPTIONAL { ?item rdfs:label|skos:altLabel ?t . FILTER(LANG(?t) IN ("es", "en", "mul")) }
                } GROUP BY ?item ?serie ?ord ?ord2 LIMIT 60""".formatted(t);
        JsonNode filas = pedir(consulta);
        List<Encontrada> r = new ArrayList<>();
        for (JsonNode f : filas) {
            String item = qidDe(valor(f, "item"));
            String serie = qidDe(valor(f, "serie"));
            if (item == null || serie == null) continue;
            r.add(new Encontrada(item, partir(valor(f, "titulos")), partir(valor(f, "autores")), serie,
                    numero(valor(f, "ord"), valor(f, "ord2"))));
        }
        return r;
    }

    private Serie pedirSerie(String qid) {
        String consulta = """
                SELECT ?item ?ord ?ord2 ?nombreEs ?nombreEn
                  (GROUP_CONCAT(DISTINCT ?t; separator="|") AS ?titulos)
                  (GROUP_CONCAT(DISTINCT ?a; separator="|") AS ?autores) WHERE {
                  ?item p:P179 ?st . ?st ps:P179 wd:%1$s .
                  OPTIONAL { ?st pq:P1545 ?ord }
                  OPTIONAL { ?item wdt:P1545 ?ord2 }
                  ?item wdt:P50 ?autor .
                  OPTIONAL { ?autor rdfs:label ?a . FILTER(LANG(?a) IN ("es", "en", "mul")) }
                  OPTIONAL { ?item rdfs:label|skos:altLabel ?t . FILTER(LANG(?t) IN ("es", "en", "mul")) }
                  OPTIONAL { wd:%1$s rdfs:label ?nombreEs . FILTER(LANG(?nombreEs) = "es") }
                  OPTIONAL { wd:%1$s rdfs:label ?nombreEn . FILTER(LANG(?nombreEn) IN ("en", "mul")) }
                } GROUP BY ?item ?ord ?ord2 ?nombreEs ?nombreEn LIMIT 300""".formatted(qid);
        JsonNode filas = pedir(consulta);
        if (filas.isEmpty()) return null;
        String nombreEs = null;
        String nombreEn = null;
        Map<String, Miembro> miembros = new LinkedHashMap<>();
        for (JsonNode f : filas) {
            if (nombreEs == null) nombreEs = valor(f, "nombreEs");
            if (nombreEn == null) nombreEn = valor(f, "nombreEn");
            String item = qidDe(valor(f, "item"));
            if (item == null) continue;
            Miembro nuevo = new Miembro(item, partir(valor(f, "titulos")), partir(valor(f, "autores")),
                    numero(valor(f, "ord"), valor(f, "ord2")));
            /* La misma obra puede salir con varias filas (dos numeros, dos nombres): la primera con numero. */
            miembros.merge(item, nuevo, (viejo, otro) -> viejo.numero() != null ? viejo : otro);
        }
        return evaluar(qid, nombreEs != null ? nombreEs : nombreEn, new ArrayList<>(miembros.values()));
    }

    /**
     * (0.7.3) ¿Es una saga? No si el nombre es de una coleccion editorial, ni si agrupa obras de autores distintos
     * sin numerar (eso es una coleccion). El total son los numeros enteros distintos (las precuelas «0,5» no cuentan).
     */
    static Serie evaluar(String qid, String nombre, List<Miembro> miembros) {
        if (nombre == null || nombre.isBlank() || ColeccionesEditoriales.esColeccion(nombre) || miembros.isEmpty()) {
            return null;
        }
        boolean numerada = miembros.stream().anyMatch(m -> m.numero() != null);
        if (!numerada && variosAutores(miembros)) return null;
        Set<Integer> enteros = new HashSet<>();
        for (Miembro m : miembros) {
            if (m.numero() != null && m.numero().stripTrailingZeros().scale() <= 0 && m.numero().signum() > 0) {
                enteros.add(m.numero().intValue());
            }
        }
        Integer total = enteros.isEmpty() ? null : enteros.size();
        return new Serie(qid, nombre.trim(), List.copyOf(miembros), total);
    }

    private static boolean variosAutores(List<Miembro> miembros) {
        List<String> primero = miembros.get(0).autores();
        for (Miembro m : miembros) {
            if (!Boolean.TRUE.equals(CoincidenciaDeLibro.mismoAutor(primero, m.autores()))) return true;
        }
        return false;
    }

    /** Wikidata no respondio: no se guarda en la cache (se vuelve a intentar la proxima vez). */
    private static final class SinRespuesta extends RuntimeException {
        SinRespuesta(String m) {
            super(m, null, false, false);
        }
    }

    /** POST de la consulta (form) y las filas; {@link SinRespuesta} si no responde o responde raro. */
    private JsonNode pedir(String consulta) {
        turno();
        try {
            JsonNode r = api.post().uri("/sparql")
                    .header("Accept", "application/sparql-results+json")
                    .contentType(org.springframework.http.MediaType.APPLICATION_FORM_URLENCODED)
                    .body("query=" + java.net.URLEncoder.encode(consulta, java.nio.charset.StandardCharsets.UTF_8))
                    .retrieve().body(JsonNode.class);
            JsonNode filas = r == null ? null : r.path("results").path("bindings");
            if (filas == null || !filas.isArray()) throw new SinRespuesta("respuesta sin resultados");
            return filas;
        } catch (RestClientException ex) {
            log.warn("Wikidata no respondio: {}", ex.getMessage());
            throw new SinRespuesta(ex.getMessage());
        }
    }

    // ------------------------------------------------------------------ piezas

    /** El titulo dentro de una cadena SPARQL: sin comillas ni barras ni saltos (nada que cierre la cadena). */
    static String literal(String s) {
        String limpio = s.replaceAll("[\\p{Cntrl}\"\\\\]", " ").replaceAll("\\s+", " ").trim();
        return limpio.length() <= 200 ? limpio : limpio.substring(0, 200);
    }

    private static String valor(JsonNode fila, String var) {
        JsonNode v = fila.get(var);
        if (v == null) return null;
        String s = v.path("value").asText(null);
        return s == null || s.isBlank() ? null : s;
    }

    private static String qidDe(String uri) {
        if (uri == null) return null;
        String q = uri.substring(uri.lastIndexOf('/') + 1);
        return QID.matcher(q).matches() ? q : null;
    }

    private static List<String> partir(String s) {
        if (s == null) return List.of();
        return Arrays.stream(s.split("\\|")).map(String::trim).filter(x -> !x.isEmpty()).distinct().toList();
    }

    /** El numero del calificador (o de la obra); solo «2», «2.5», «2,5». */
    static BigDecimal numero(String... candidatos) {
        for (String c : candidatos) {
            if (c != null && NUMERO.matcher(c.trim()).matches()) return new BigDecimal(c.trim().replace(',', '.'));
        }
        return null;
    }

    /** Lo guardado (24 h) o lo pide; si Wikidata no responde, null y no se guarda nada. */
    @SuppressWarnings("unchecked")
    private <T> T enCache(String clave, Supplier<T> pedir) {
        synchronized (cache) {
            Guardado g = cache.get(clave);
            if (g != null && g.hasta() > System.currentTimeMillis()) return (T) g.valor();
        }
        T valor;
        try {
            valor = pedir.get();
        } catch (SinRespuesta ex) {
            return null;
        }
        synchronized (cache) {
            cache.put(clave, new Guardado(valor, System.currentTimeMillis() + VIGENCIA_MS));
        }
        return valor;
    }

    private void turno() {
        long espera;
        synchronized (this) {
            long ahora = System.currentTimeMillis();
            long empieza = Math.max(ahora, siguienteTurno);
            siguienteTurno = empieza + pausaMs;
            espera = empieza - ahora;
        }
        if (espera <= 0) return;
        try {
            Thread.sleep(espera);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    /** Para las pruebas. */
    public void olvidar() {
        synchronized (cache) {
            cache.clear();
        }
    }
}
