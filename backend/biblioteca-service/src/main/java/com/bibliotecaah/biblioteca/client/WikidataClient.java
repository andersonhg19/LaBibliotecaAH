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
import org.springframework.web.util.UriBuilder;

import java.math.BigDecimal;
import java.net.URI;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import java.util.function.Supplier;
import java.util.regex.Pattern;

/**
 * (0.7.3) Sagas desde Wikidata, sin clave. Open Library casi nunca dice la serie de un libro (el ensayo de la 0.7.2 en
 * produccion encontro 3 de 78, y una era una coleccion editorial); Wikidata si: «parte de la serie» (P179) con su
 * «numero en la serie» (P1545), en la entidad de la OBRA.
 *
 * <p>Revision 0.7.3 (QA de casa): la busqueda por etiqueta en SPARQL tardaba mas que el tiempo de espera y se cortaba
 * siempre. Ahora va por la API de entidades, que responde en menos de medio segundo:</p>
 * <ol>
 *   <li>{@code wbsearchentities} del titulo (es y en); si no sale, busca al autor y luego sus obras con ese titulo
 *       ({@code list=search} con {@code haswbstatement:P50=Q…}: encuentra «La Élite» por su etiqueta «The Elite»).</li>
 *   <li>{@code wbgetentities} de los candidatos: tiene que ser una obra escrita (P31: obra literaria, novela, libro…;
 *       nunca una pelicula, un album o una edicion), del MISMO autor (P50, por su etiqueta), con titulo casi igual
 *       (≥ 0,9, etiquetas y alias es/en) y con serie (P179).</li>
 *   <li>La serie: su nombre (es; si no, en, sin «series») y sus partes (P527 o, si no las dice, un SPARQL rapido por
 *       objeto con su propio tiempo), con el numero de cada una para el TOTAL.</li>
 * </ol>
 * Solo sale el titulo del libro, el nombre del autor o de la saga e identificadores Q; nada del usuario. Una peticion
 * por segundo como mucho, cache de 24 h (los fallos no se guardan) y User-Agent generico. Si Wikidata no responde, no
 * hay saga (nunca rompe el completado).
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
    static final int MAXIMO_EN_CACHE = 5000;
    static final int MAXIMO_PARTES = 60;
    static final long VIGENCIA_MS = 24L * 60 * 60 * 1000;
    private static final Pattern QID = Pattern.compile("^Q\\d{1,12}$");
    private static final Pattern NUMERO = Pattern.compile("^\\d{1,3}(?:[.,]\\d{1,2})?$");
    private static final String IDIOMAS = "es|en|mul";
    /**
     * Lo que cuenta como obra escrita (P31): obra literaria, novela, libro, obra escrita, novela corta, cuento,
     * coleccion de cuentos, novela grafica, novela ligera, poemario, ensayo, obra de teatro, manga, historieta.
     */
    static final Set<String> OBRAS = Set.of("Q7725634", "Q8261", "Q571", "Q47461344", "Q149537", "Q49084", "Q1279564",
            "Q725377", "Q747381", "Q5185279", "Q35760", "Q25379", "Q21198342", "Q1004", "Q838795", "Q12308638",
            "Q17518461", "Q3238337");

    /** Lo minimo de una entidad, para la cache (nunca la entidad entera: algunas pesan cientos de KB). */
    record Ficha(String qid, List<String> titulos, String nombreEs, String nombreEn, String nombreMul,
                 Set<String> tipos, List<String> autores, List<Parte> series, List<Parte> partes, BigDecimal numero) { }

    /** Un valor Q con su «numero en la serie» (P1545) si lo trae. */
    record Parte(String qid, BigDecimal numero) { }

    private record Guardado(Object valor, long hasta) { }

    private final RestClient api;
    private final RestClient sparql;
    private final boolean habilitado;
    private final long pausaMs;
    private final String userAgent;
    private final Map<String, Guardado> cache = new LinkedHashMap<>(64, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, Guardado> e) {
            return size() > MAXIMO_EN_CACHE;
        }
    };
    private long siguienteTurno;
    private final java.util.concurrent.atomic.AtomicLong fallos = new java.util.concurrent.atomic.AtomicLong();

    public WikidataClient(@Qualifier("clienteDeWikidata") RestClient api,
                          @Qualifier("clienteDeWikidataSparql") RestClient sparql,
                          @Value("${biblioteca.wikidata.habilitado:true}") boolean habilitado,
                          @Value("${biblioteca.wikidata.pausa-ms:-1}") long pausaMs,
                          @Value("${biblioteca.wikidata.contacto:}") String contacto) {
        this.api = api;
        this.sparql = sparql;
        this.habilitado = habilitado;
        boolean conContacto = contacto != null && !contacto.isBlank();
        /* Wikimedia (2026): sin contacto en el User-Agent, 10 peticiones por minuto; con contacto, 200. */
        this.pausaMs = pausaMs >= 0 ? pausaMs : conContacto ? PAUSA_CON_CONTACTO_MS : PAUSA_SIN_CONTACTO_MS;
        this.userAgent = "BibliotecaAH/0.7 (biblioteca personal autoalojada" + (conContacto ? "; " + contacto.trim() : "")
                + ")";
        if (habilitado) {
            log.info("Wikidata para las sagas: una peticion cada {} ms{}", this.pausaMs,
                    conContacto ? "" : " (sin WIKIDATA_CONTACTO: limite de 10 por minuto)");
        }
    }

    /** Sin contacto en el User-Agent Wikimedia deja 10 peticiones por minuto: una cada 6,5 s, con margen. */
    static final long PAUSA_SIN_CONTACTO_MS = 6500;
    static final long PAUSA_CON_CONTACTO_MS = 1000;
    /** Si Wikidata pide esperar (429/503 con Retry-After) mas que esto, se deja para otra vuelta. */
    static final long ESPERA_MAXIMA_MS = 60_000;

    // ------------------------------------------------------------------ lo publico

    /** La saga de un libro segun Wikidata (obra escrita, titulo casi igual y mismo autor), o vacio. Nunca lanza. */
    public Optional<SagaWikidata> sagaDe(String titulo, List<String> autores) {
        if (!habilitado || titulo == null || titulo.isBlank() || autores == null || autores.isEmpty()) {
            return Optional.empty();
        }
        try {
            String buscado = nfc(CoincidenciaDeLibro.sinSubtitulo(titulo).trim());
            /* Lo justo, en orden (cada peticion cuenta): en español; si no, en ingles; si no, por el autor. */
            Elegida e = elegir(titulo, autores, buscarEntidades(buscado, "es"));
            if (e == null) e = elegir(titulo, autores, buscarEntidades(buscado, "en"));
            if (e == null) e = elegir(titulo, autores, porAutor(buscado, autores.get(0)));
            final Elegida elegida = e;
            if (elegida == null) return Optional.empty();
            Serie s = serie(elegida.serie().qid()).orElse(null);
            if (s == null) return Optional.empty();
            BigDecimal numero = elegida.serie().numero() != null ? elegida.serie().numero() : elegida.ficha().numero();
            if (numero == null) {
                numero = s.miembros().stream().filter(m -> m.qid().equals(elegida.ficha().qid())).map(Miembro::numero)
                        .filter(java.util.Objects::nonNull).findFirst().orElse(null);
            }
            return Optional.of(new SagaWikidata(s, numero));
        } catch (SinRespuesta ex) {
            return Optional.empty();
        }
    }

    /** La serie con sus obras; vacio si no responde, si es una coleccion editorial o si no parece una saga. */
    public Optional<Serie> serie(String qid) {
        if (!habilitado || qid == null || !QID.matcher(qid).matches()) return Optional.empty();
        try {
            return Optional.ofNullable(enCache("serie:" + qid, () -> armarSerie(qid)));
        } catch (SinRespuesta ex) {
            return Optional.empty();
        }
    }

    /**
     * (0.7.3, coherencia) La serie de Wikidata con ese nombre (etiqueta o alias casi igual) y alguna obra del mismo
     * autor; vacio si no. Para que una saga que salio de Open Library o del titulo llegue tambien a sus hermanos.
     */
    public Optional<Serie> seriePorNombre(String nombre, List<String> autores) {
        if (!habilitado || nombre == null || nombre.isBlank() || autores == null || autores.isEmpty()) {
            return Optional.empty();
        }
        try {
            String buscado = nfc(nombre.trim());
            Set<String> ids = new LinkedHashSet<>(buscarEntidades(buscado, "es"));
            if (ids.isEmpty()) ids.addAll(buscarEntidades(buscado, "en"));
            for (Ficha f : fichas(ids).values()) {
                if (similitud(nombre, nombresDeSerie(f)) < TITULO_MINIMO) continue;
                Serie s = serie(f.qid()).orElse(null);
                if (s != null && s.miembros().stream()
                        .anyMatch(m -> Boolean.TRUE.equals(CoincidenciaDeLibro.mismoAutor(autores, m.autores())))) {
                    return Optional.of(s);
                }
            }
            return Optional.empty();
        } catch (SinRespuesta ex) {
            return Optional.empty();
        }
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

    // ------------------------------------------------------------------ la obra

    private record Elegida(Ficha ficha, Parte serie, double similitud) { }

    /** De esos candidatos, la obra escrita con serie, mismo autor y titulo casi igual (la mas parecida). */
    private Elegida elegir(String titulo, List<String> autores, Collection<String> ids) {
        if (ids.isEmpty()) return null;
        List<Elegida> buenas = new ArrayList<>();
        Map<String, Ficha> f = fichas(ids);
        Set<String> autoresIds = new LinkedHashSet<>();
        for (Ficha x : f.values()) {
            if (esObra(x) && !x.series().isEmpty() && similitud(titulo, x.titulos()) >= TITULO_MINIMO) {
                autoresIds.addAll(x.autores());
            }
        }
        if (autoresIds.isEmpty()) return null;
        Map<String, List<String>> nombres = nombres(autoresIds);
        for (Ficha x : f.values()) {
            if (!esObra(x) || x.series().isEmpty()) continue;
            double sim = similitud(titulo, x.titulos());
            if (sim < TITULO_MINIMO) continue;
            List<String> suyos = new ArrayList<>();
            x.autores().forEach(a -> suyos.addAll(nombres.getOrDefault(a, List.of())));
            if (!Boolean.TRUE.equals(CoincidenciaDeLibro.mismoAutor(autores, suyos))) continue;
            Parte serie = x.series().stream().filter(p -> p.numero() != null).findFirst().orElse(x.series().get(0));
            buenas.add(new Elegida(x, serie, sim));
        }
        return buenas.stream().max(Comparator.comparingDouble(Elegida::similitud)).orElse(null);
    }

    private static boolean esObra(Ficha f) {
        return f.tipos().stream().anyMatch(OBRAS::contains);
    }

    /**
     * Cuando el titulo no sale tal cual (p. ej. el libro en español y Wikidata solo con la etiqueta inglesa): el autor
     * por su nombre y, de sus obras, las que encajan con el titulo (busqueda de texto de Wikidata).
     */
    private List<String> porAutor(String titulo, String autor) {
        List<String> r = new ArrayList<>();
        if (autor == null || autor.isBlank()) return r;
        List<String> candidatos = enCache("autor:" + clave(autor), () -> {
            List<String> ids = new ArrayList<>();
            JsonNode res = get(u -> u.path("/w/api.php").queryParam("action", "wbsearchentities")
                    .queryParam("search", "{s}").queryParam("language", "es").queryParam("type", "item")
                    .queryParam("limit", "5").queryParam("format", "json").build(nfc(autor.trim())));
            for (JsonNode x : res.path("search")) {
                String etiqueta = x.path("label").asText("");
                if (Boolean.TRUE.equals(CoincidenciaDeLibro.mismoAutor(List.of(autor), List.of(etiqueta)))
                        && QID.matcher(x.path("id").asText("")).matches() && ids.size() < 2) {
                    ids.add(x.path("id").asText());
                }
            }
            return ids;
        });
        String palabras = sinArticulo(titulo);
        for (String a : candidatos) {
            r.addAll(enCache("obras:" + a + ":" + clave(palabras), () -> {
                List<String> ids = new ArrayList<>();
                JsonNode res = get(u -> u.path("/w/api.php").queryParam("action", "query").queryParam("list", "search")
                        .queryParam("srsearch", "{s}").queryParam("srlimit", "10").queryParam("srprop", "")
                        .queryParam("format", "json").build(palabras + " haswbstatement:P50=" + a));
                for (JsonNode x : res.path("query").path("search")) {
                    String q = x.path("title").asText("");
                    if (QID.matcher(q).matches()) ids.add(q);
                }
                return ids;
            }));
        }
        return r;
    }

    // ------------------------------------------------------------------ la serie

    private Serie armarSerie(String qid) {
        Ficha s = fichas(List.of(qid)).get(qid);
        if (s == null) return null;
        String nombre = s.nombreEs() != null ? s.nombreEs() : s.nombreEn() != null ? sinSeries(s.nombreEn()) : s.nombreMul();
        Map<String, BigDecimal> partes = new LinkedHashMap<>();
        for (Parte p : s.partes()) partes.putIfAbsent(p.qid(), p.numero());
        if (partes.isEmpty()) {
            for (String q : obrasDeLaSerie(qid)) partes.putIfAbsent(q, null);
        }
        if (partes.isEmpty()) return null;
        List<String> ids = partes.keySet().stream().limit(MAXIMO_PARTES).toList();
        Map<String, Ficha> obras = fichas(ids);
        Set<String> autoresIds = new LinkedHashSet<>();
        obras.values().forEach(o -> autoresIds.addAll(o.autores()));
        Map<String, List<String>> nombres = nombres(autoresIds);
        List<Miembro> miembros = new ArrayList<>();
        for (String q : ids) {
            Ficha o = obras.get(q);
            if (o == null) continue;
            BigDecimal numero = o.series().stream().filter(p -> p.qid().equals(qid) && p.numero() != null)
                    .map(Parte::numero).findFirst().orElse(partes.get(q));
            List<String> autores = new ArrayList<>();
            o.autores().forEach(a -> autores.addAll(nombres.getOrDefault(a, List.of())));
            miembros.add(new Miembro(q, o.titulos(), autores, numero));
        }
        return evaluar(qid, nombre, miembros);
    }

    /** «Robert Langdon series» → «Robert Langdon». */
    static String sinSeries(String s) {
        return s.replaceAll("(?i)\\s+(book |novel |novels |)series$", "").replaceAll("(?i)\\s*\\((book |)series\\)$", "")
                .trim();
    }

    private static List<String> nombresDeSerie(Ficha f) {
        List<String> r = new ArrayList<>(f.titulos());
        if (f.nombreEn() != null) r.add(sinSeries(f.nombreEn()));
        return r;
    }

    /** SPARQL rapido por objeto (las obras que dicen ser de esta serie), solo si la serie no lista sus partes. */
    private List<String> obrasDeLaSerie(String qid) {
        String consulta = "SELECT ?w WHERE { ?w wdt:P179 wd:" + qid + " } LIMIT " + MAXIMO_PARTES;
        turno();
        try {
            JsonNode r = sparql.get().uri(u -> u.path("/sparql").queryParam("query", "{q}").queryParam("format", "json")
                            .build(consulta))
                    .header("Accept", "application/sparql-results+json").header("User-Agent", userAgent)
                    .retrieve().body(JsonNode.class);
            List<String> ids = new ArrayList<>();
            if (r == null) throw fallo("SPARQL sin cuerpo");
            for (JsonNode f : r.path("results").path("bindings")) {
                String uri = f.path("w").path("value").asText("");
                String q = uri.substring(uri.lastIndexOf('/') + 1);
                if (QID.matcher(q).matches()) ids.add(q);
            }
            return ids;
        } catch (RestClientException ex) {
            log.warn("Wikidata (SPARQL) no respondio: {}", ex.getMessage());
            throw fallo(ex.getMessage());
        }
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

    // ------------------------------------------------------------------ la API de entidades

    private List<String> buscarEntidades(String texto, String idioma) {
        return enCache("buscar:" + idioma + ":" + clave(texto), () -> {
            JsonNode res = get(u -> u.path("/w/api.php").queryParam("action", "wbsearchentities")
                    .queryParam("search", "{s}").queryParam("language", idioma).queryParam("uselang", idioma)
                    .queryParam("type", "item").queryParam("limit", "10").queryParam("format", "json").build(texto));
            /* Solo las que casi coinciden (etiqueta, o el alias por el que salio): asi no se piden las fichas de
               peliculas, albumes y demas con otro nombre, que pesan. */
            List<String> ids = new ArrayList<>();
            for (JsonNode x : res.path("search")) {
                String q = x.path("id").asText("");
                List<String> nombres = new ArrayList<>();
                nombres.add(x.path("label").asText(""));
                nombres.add(x.path("match").path("text").asText(""));
                x.path("aliases").forEach(a -> nombres.add(a.asText("")));
                if (QID.matcher(q).matches() && similitud(texto, nombres) >= TITULO_MINIMO) ids.add(q);
            }
            return ids;
        });
    }

    /** Las fichas de esas entidades (de la cache o en tandas de 50 con wbgetentities). */
    private Map<String, Ficha> fichas(Collection<String> ids) {
        return porTandas(ids, "ficha:", "labels|aliases|claims", WikidataClient::ficha);
    }

    /** Las etiquetas (es/en/mul) de esas entidades: para comparar autores por su nombre. */
    private Map<String, List<String>> nombres(Collection<String> ids) {
        return porTandas(ids, "nombre:", "labels|aliases", e -> textos(e));
    }

    @SuppressWarnings("unchecked")
    private <T> Map<String, T> porTandas(Collection<String> ids, String prefijo, String props, Function<JsonNode, T> leer) {
        Map<String, T> r = new LinkedHashMap<>();
        List<String> faltan = new ArrayList<>();
        synchronized (cache) {
            for (String q : ids) {
                Guardado g = cache.get(prefijo + q);
                if (g != null && g.hasta() > System.currentTimeMillis()) {
                    if (g.valor() != null) r.put(q, (T) g.valor());
                } else if (QID.matcher(q).matches() && !faltan.contains(q)) {
                    faltan.add(q);
                }
            }
        }
        for (int i = 0; i < faltan.size(); i += 50) {
            List<String> tanda = faltan.subList(i, Math.min(faltan.size(), i + 50));
            JsonNode res = get(u -> u.path("/w/api.php").queryParam("action", "wbgetentities")
                    .queryParam("ids", String.join("|", tanda)).queryParam("props", "{p}")
                    .queryParam("languages", "{l}").queryParam("format", "json").build(props, IDIOMAS));
            JsonNode entidades = res.path("entities");
            for (String q : tanda) {
                JsonNode e = entidades.get(q);
                T valor = e == null || e.has("missing") ? null : leer.apply(e);
                synchronized (cache) {
                    cache.put(prefijo + q, new Guardado(valor, System.currentTimeMillis() + VIGENCIA_MS));
                }
                if (valor != null) r.put(q, valor);
            }
        }
        return r;
    }

    static Ficha ficha(JsonNode e) {
        JsonNode c = e.path("claims");
        Set<String> tipos = new HashSet<>();
        for (Parte p : partes(c.path("P31"))) tipos.add(p.qid());
        List<String> autores = partes(c.path("P50")).stream().map(Parte::qid).toList();
        BigDecimal numero = null;
        for (JsonNode x : c.path("P1545")) {
            numero = numero(x.path("mainsnak").path("datavalue").path("value").asText(null));
            if (numero != null) break;
        }
        return new Ficha(e.path("id").asText(), textos(e), etiqueta(e, "es"), etiqueta(e, "en"), etiqueta(e, "mul"),
                tipos, autores, partes(c.path("P179")), partes(c.path("P527")), numero);
    }

    /** Los valores Q de una propiedad, con su calificador P1545 (numero en la serie) si lo hay. */
    private static List<Parte> partes(JsonNode declaraciones) {
        List<Parte> r = new ArrayList<>();
        for (JsonNode x : declaraciones) {
            if ("deprecated".equals(x.path("rank").asText())) continue;
            String q = x.path("mainsnak").path("datavalue").path("value").path("id").asText("");
            if (!QID.matcher(q).matches()) continue;
            BigDecimal n = null;
            for (JsonNode cal : x.path("qualifiers").path("P1545")) {
                n = numero(cal.path("datavalue").path("value").asText(null));
                if (n != null) break;
            }
            r.add(new Parte(q, n));
        }
        return r;
    }

    private static String etiqueta(JsonNode e, String idioma) {
        String s = e.path("labels").path(idioma).path("value").asText(null);
        return s == null || s.isBlank() ? null : s;
    }

    /** Etiquetas y alias en es/en/mul. */
    private static List<String> textos(JsonNode e) {
        Set<String> r = new LinkedHashSet<>();
        for (String idioma : IDIOMAS.split("\\|")) {
            String l = etiqueta(e, idioma);
            if (l != null) r.add(l);
            for (JsonNode a : e.path("aliases").path(idioma)) {
                String s = a.path("value").asText("");
                if (!s.isBlank()) r.add(s);
            }
        }
        return List.copyOf(r);
    }

    // ------------------------------------------------------------------ piezas

    /**
     * (0.7.4) Cuantas veces Wikidata no respondio desde que arranco el servicio. Como lo publico nunca lanza (sin
     * respuesta = sin saga), el repaso de datos compara este numero antes y despues de un libro: si subio, el libro
     * queda para otra vuelta en vez de darse por repasado.
     */
    public long fallos() {
        return fallos.get();
    }

    private SinRespuesta fallo(String mensaje) {
        fallos.incrementAndGet();
        return new SinRespuesta(mensaje);
    }

    /** Wikidata no respondio: no se guarda en la cache (se vuelve a intentar la proxima vez). */
    private static final class SinRespuesta extends RuntimeException {
        SinRespuesta(String m) {
            super(m, null, false, false);
        }
    }

    private JsonNode get(Function<UriBuilder, URI> uri) {
        for (int intento = 0; ; intento++) {
            turno();
            try {
                JsonNode r = api.get().uri(uri).header("Accept", "application/json").header("User-Agent", userAgent)
                        .retrieve().body(JsonNode.class);
                if (r == null || r.has("error")) {
                    throw fallo(r == null ? "sin cuerpo" : r.path("error").path("info").asText("error"));
                }
                return r;
            } catch (org.springframework.web.client.RestClientResponseException ex) {
                int codigo = ex.getStatusCode().value();
                long espera = (codigo == 429 || codigo == 503) ? esperaPedida(ex.getResponseHeaders()) : -1;
                if (espera >= 0 && espera <= ESPERA_MAXIMA_MS && intento == 0) {
                    log.info("Wikidata pide esperar {} ms ({}): se respeta y se reintenta una vez", espera, codigo);
                    esperarAlMenos(espera);
                    continue;
                }
                if (espera >= 0) esperarAlMenos(Math.min(espera, ESPERA_MAXIMA_MS));
                log.warn("Wikidata no respondio: {} {}", codigo, ex.getStatusText());
                throw fallo(ex.getMessage());
            } catch (RestClientException ex) {
                log.warn("Wikidata no respondio: {}", ex.getMessage());
                throw fallo(ex.getMessage());
            }
        }
    }

    /** Retry-After en segundos (si no lo dice, 30 s). */
    static long esperaPedida(org.springframework.http.HttpHeaders h) {
        String v = h == null ? null : h.getFirst("Retry-After");
        try {
            return v == null ? 30_000 : Math.max(0, Long.parseLong(v.trim())) * 1000;
        } catch (NumberFormatException e) {
            return 30_000;
        }
    }

    /** Nadie (ningun hilo) vuelve a preguntar antes de {@code ms}. */
    private void esperarAlMenos(long ms) {
        synchronized (this) {
            siguienteTurno = Math.max(siguienteTurno, System.currentTimeMillis() + ms);
        }
    }

    /** El texto en NFC (Wikidata rechaza lo que no lo esta) y sin caracteres de control; como mucho 200. */
    static String nfc(String s) {
        String limpio = Normalizer.normalize(s, Normalizer.Form.NFC).replaceAll("\\p{Cntrl}", " ")
                .replaceAll("\\s+", " ").trim();
        return limpio.length() <= 200 ? limpio : limpio.substring(0, 200);
    }

    /** Para la busqueda de texto: sin el articulo inicial ni comillas u operadores. */
    static String sinArticulo(String titulo) {
        String t = nfc(titulo).replaceAll("[\"~*?:\\\\()\\[\\]{}]", " ").replaceAll("\\s+", " ").trim();
        String[] p = t.split(" ", 2);
        if (p.length == 2 && Set.of("el", "la", "los", "las", "un", "una", "the", "a", "an", "lo")
                .contains(p[0].toLowerCase(Locale.ROOT))) {
            return p[1];
        }
        return t;
    }

    private static String clave(String s) {
        return nfc(s).toLowerCase(Locale.ROOT);
    }

    /** El numero en la serie; solo «2», «2.5», «2,5». */
    static BigDecimal numero(String... candidatos) {
        for (String c : candidatos) {
            if (c != null && NUMERO.matcher(c.trim()).matches()) return new BigDecimal(c.trim().replace(',', '.'));
        }
        return null;
    }

    /** Lo guardado (24 h) o lo pide; un fallo ({@link SinRespuesta}) sube y no se guarda. */
    @SuppressWarnings("unchecked")
    private <T> T enCache(String clave, Supplier<T> pedir) {
        synchronized (cache) {
            Guardado g = cache.get(clave);
            if (g != null && g.hasta() > System.currentTimeMillis()) return (T) g.valor();
        }
        T valor = pedir.get();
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
