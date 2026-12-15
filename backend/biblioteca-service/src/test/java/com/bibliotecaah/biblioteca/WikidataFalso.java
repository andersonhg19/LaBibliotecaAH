package com.bibliotecaah.biblioteca;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * (0.7.3) Un Wikidata de mentira: nunca sale a internet. Sirve lo que usa {@code WikidataClient}: la API de entidades
 * ({@code /w/api.php}: wbsearchentities, wbgetentities, query&list=search con haswbstatement:P50) y el SPARQL por
 * objeto ({@code GET /sparql}). Entidades ficticias:
 * <ul>
 *   <li>«Las torres de ceniza» (Q900001, con P527) de Lucía Marín: 1 «La torre del alba», 2 «La torre del ocaso»
 *       (alias en «The Dusk Tower»), 3 «The Nightfall» (solo en ingles: se encuentra por el autor) y la precuela
 *       0,5. Total 3. Y una PELICULA «La torre del ocaso» (P31 pelicula) de otra serie, que no cuenta.</li>
 *   <li>«Colección Austral» (Q900002): una coleccion editorial con «Un libro de colección» de Rosa Gil.</li>
 *   <li>«Lecturas de verano» (Q900003): obras de autores distintos SIN numero (no es una saga).</li>
 *   <li>«Saga del mar» (Q900004, SIN P527: sus obras salen del SPARQL) de Tomás Ruiz: 1 «El mar quieto», 2 «El mar
 *       bravo» (que la busqueda no encuentra, como pasa cuando hay muchas homonimas), 3 «El mar lejano».</li>
 * </ul>
 */
public final class WikidataFalso {

    public enum Modo { BIEN, ERROR_500 }

    private static final String OBRA = "Q7725634";
    private static final String PELICULA = "Q11424";
    private static final String HUMANO = "Q5";
    private static final String SERIE = "Q277759";

    /** Una entidad de mentira. series/partes: «Q…» o «Q…#n». */
    private record E(String id, Map<String, String> etiquetas, List<String> alias, String tipo, List<String> autores,
                     List<String> series, List<String> partes) { }

    private static final Map<String, E> ENTIDADES = new LinkedHashMap<>();
    /** No salen en la busqueda (en el Wikidata de verdad, por estar mas alla del limite de resultados). */
    private static final Set<String> NO_BUSCABLES = Set.of("Q940002");

    static {
        persona("Q800001", "Lucía Marín");
        persona("Q800002", "Rosa Gil");
        persona("Q800003", "Pablo Sanz");
        persona("Q800004", "Marta Vidal");
        persona("Q800005", "Tomás Ruiz");
        obra("Q910001", Map.of("es", "La torre del alba"), "Q800001", "Q900001#1");
        add(new E("Q910002", Map.of("es", "La torre del ocaso", "en", "The Dusk Tower"), List.of(), OBRA,
                List.of("Q800001"), List.of("Q900001#2"), List.of()));
        obra("Q910003", Map.of("en", "The Nightfall"), "Q800001", "Q900001#3");
        obra("Q910004", Map.of("es", "Antes de las torres"), "Q800001", "Q900001#0.5");
        add(new E("Q910005", Map.of("es", "La torre del ocaso"), List.of(), PELICULA, List.of("Q800001"),
                List.of("Q900099#1"), List.of()));
        add(new E("Q900001", Map.of("es", "Las torres de ceniza", "en", "Towers of Ash series"), List.of(), SERIE,
                List.of(), List.of(), List.of("Q910001", "Q910002", "Q910003", "Q910004")));
        add(new E("Q900099", Map.of("es", "Películas del ocaso"), List.of(), SERIE, List.of(), List.of(),
                List.of("Q910005")));
        obra("Q920001", Map.of("es", "Un libro de colección"), "Q800002", "Q900002");
        add(new E("Q900002", Map.of("es", "Colección Austral"), List.of(), SERIE, List.of(), List.of(),
                List.of("Q920001#12")));
        obra("Q930001", Map.of("es", "Relato de agosto"), "Q800003", "Q900003");
        obra("Q930002", Map.of("es", "Relato de julio"), "Q800004", "Q900003");
        add(new E("Q900003", Map.of("es", "Lecturas de verano"), List.of(), SERIE, List.of(), List.of(),
                List.of("Q930001", "Q930002")));
        obra("Q940001", Map.of("es", "El mar quieto"), "Q800005", "Q900004#1");
        obra("Q940002", Map.of("es", "El mar bravo"), "Q800005", "Q900004#2");
        obra("Q940003", Map.of("es", "El mar lejano"), "Q800005", "Q900004#3");
        add(new E("Q900004", Map.of("es", "Saga del mar", "en", "Sea saga"), List.of(), SERIE, List.of(), List.of(),
                List.of()));
    }

    private static void add(E e) {
        ENTIDADES.put(e.id(), e);
    }

    private static void persona(String id, String nombre) {
        add(new E(id, Map.of("es", nombre, "mul", nombre), List.of(), HUMANO, List.of(), List.of(), List.of()));
    }

    private static void obra(String id, Map<String, String> etiquetas, String autor, String serie) {
        add(new E(id, etiquetas, List.of(), OBRA, List.of(autor), List.of(serie), List.of()));
    }

    private final HttpServer servidor;
    private final List<String> consultas = new CopyOnWriteArrayList<>();
    private volatile Modo modo = Modo.BIEN;

    private WikidataFalso() {
        try {
            servidor = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        servidor.createContext("/", this::atender);
        servidor.setExecutor(Executors.newCachedThreadPool());
        servidor.start();
    }

    public static WikidataFalso arrancar() {
        return new WikidataFalso();
    }

    public String url() {
        return "http://127.0.0.1:" + servidor.getAddress().getPort();
    }

    public void reiniciar() {
        modo = Modo.BIEN;
        consultas.clear();
    }

    public void modo(Modo nuevo) {
        modo = nuevo;
    }

    /** Las peticiones recibidas (ruta y consulta ya decodificadas). */
    public List<String> consultas() {
        return consultas;
    }

    private void atender(HttpExchange x) throws IOException {
        String crudo = x.getRequestURI().getRawQuery();
        Map<String, String> p = new HashMap<>();
        if (crudo != null) {
            for (String par : crudo.split("&")) {
                int i = par.indexOf('=');
                if (i > 0) p.put(par.substring(0, i), URLDecoder.decode(par.substring(i + 1), StandardCharsets.UTF_8));
            }
        }
        String ruta = x.getRequestURI().getPath();
        consultas.add(ruta + " " + p);
        if (!x.getRequestMethod().equals("GET") || x.getRequestHeaders().getFirst("User-Agent") == null) {
            responder(x, 404, "no");
            return;
        }
        if (modo == Modo.ERROR_500) {
            responder(x, 500, "roto");
            return;
        }
        if (ruta.equals("/sparql")) {
            responder(x, 200, sparql(p.getOrDefault("query", "")));
        } else if (ruta.equals("/w/api.php") && "wbsearchentities".equals(p.get("action"))) {
            responder(x, 200, buscar(p.getOrDefault("search", "")));
        } else if (ruta.equals("/w/api.php") && "wbgetentities".equals(p.get("action"))) {
            responder(x, 200, entidades(p.getOrDefault("ids", "")));
        } else if (ruta.equals("/w/api.php") && "search".equals(p.get("list"))) {
            responder(x, 200, textoConAutor(p.getOrDefault("srsearch", "")));
        } else {
            responder(x, 404, "no");
        }
    }

    private static String normal(String s) {
        return Normalizer.normalize(s, Normalizer.Form.NFD).replaceAll("\\p{M}+", "").toLowerCase(Locale.ROOT).trim();
    }

    /** wbsearchentities: etiqueta o alias que empieza por lo buscado. */
    private static String buscar(String texto) {
        List<String> r = new ArrayList<>();
        String t = normal(texto);
        for (E e : ENTIDADES.values()) {
            if (NO_BUSCABLES.contains(e.id()) || t.isEmpty()) continue;
            for (String n : nombres(e)) {
                if (normal(n).startsWith(t)) {
                    r.add("{\"id\":\"" + e.id() + "\",\"label\":" + q(n) + ",\"match\":{\"text\":" + q(n) + "}}");
                    break;
                }
            }
        }
        return "{\"search\":[" + String.join(",", r) + "]}";
    }

    /** list=search con «palabras haswbstatement:P50=Q…»: obras de ese autor con todas las palabras. */
    private static String textoConAutor(String consulta) {
        Matcher m = Pattern.compile("haswbstatement:P50=(Q\\d+)").matcher(consulta);
        List<String> r = new ArrayList<>();
        if (m.find()) {
            String autor = m.group(1);
            String[] palabras = normal(consulta.replace(m.group(), "")).split("\\s+");
            for (E e : ENTIDADES.values()) {
                if (NO_BUSCABLES.contains(e.id()) || !e.autores().contains(autor)) continue;
                String todo = normal(String.join(" ", nombres(e)));
                boolean todas = true;
                for (String w : palabras) todas &= w.isEmpty() || todo.contains(w);
                if (todas) r.add("{\"ns\":0,\"title\":\"" + e.id() + "\"}");
            }
        }
        return "{\"query\":{\"search\":[" + String.join(",", r) + "]}}";
    }

    private static String entidades(String ids) {
        List<String> r = new ArrayList<>();
        for (String id : ids.split("\\|")) {
            E e = ENTIDADES.get(id);
            if (e == null) {
                r.add(q(id) + ":{\"id\":" + q(id) + ",\"missing\":\"\"}");
                continue;
            }
            List<String> etiquetas = new ArrayList<>();
            e.etiquetas().forEach((k, v) -> etiquetas.add(q(k) + ":{\"language\":" + q(k) + ",\"value\":" + q(v) + "}"));
            String claims = "\"P31\":[" + declaracion(e.tipo()) + "]"
                    + ",\"P50\":[" + String.join(",", e.autores().stream().map(WikidataFalso::declaracion).toList()) + "]"
                    + ",\"P179\":[" + String.join(",", e.series().stream().map(WikidataFalso::declaracion).toList()) + "]"
                    + ",\"P527\":[" + String.join(",", e.partes().stream().map(WikidataFalso::declaracion).toList()) + "]";
            r.add(q(id) + ":{\"id\":" + q(id) + ",\"labels\":{" + String.join(",", etiquetas) + "},\"aliases\":{},"
                    + "\"claims\":{" + claims + "}}");
        }
        return "{\"entities\":{" + String.join(",", r) + "}}";
    }

    /** «Q…» o «Q…#n» → una declaracion con su calificador P1545. */
    private static String declaracion(String v) {
        String[] p = v.split("#");
        String cal = p.length > 1 ? ",\"qualifiers\":{\"P1545\":[{\"datavalue\":{\"value\":" + q(p[1])
                + ",\"type\":\"string\"}}]}" : "";
        return "{\"rank\":\"normal\",\"mainsnak\":{\"datavalue\":{\"value\":{\"entity-type\":\"item\",\"id\":" + q(p[0])
                + "},\"type\":\"wikibase-entityid\"}}" + cal + "}";
    }

    private static String sparql(String consulta) {
        Matcher m = Pattern.compile("wdt:P179 wd:(Q\\d+)").matcher(consulta);
        List<String> r = new ArrayList<>();
        if (m.find()) {
            for (E e : ENTIDADES.values()) {
                if (e.series().stream().anyMatch(s -> s.split("#")[0].equals(m.group(1)))) {
                    r.add("{\"w\":{\"type\":\"uri\",\"value\":\"http://www.wikidata.org/entity/" + e.id() + "\"}}");
                }
            }
        }
        return "{\"head\":{\"vars\":[\"w\"]},\"results\":{\"bindings\":[" + String.join(",", r) + "]}}";
    }

    private static List<String> nombres(E e) {
        List<String> r = new ArrayList<>(e.etiquetas().values());
        r.addAll(e.alias());
        return r;
    }

    private static String q(String s) {
        return "\"" + s.replace("\\", "\\\\").replace("\"", "\\\"") + "\"";
    }

    private static void responder(HttpExchange x, int codigo, String cuerpo) throws IOException {
        byte[] b = cuerpo.getBytes(StandardCharsets.UTF_8);
        x.getResponseHeaders().add("Content-Type", "application/json");
        x.sendResponseHeaders(codigo, b.length);
        try (OutputStream o = x.getResponseBody()) {
            o.write(b);
        }
    }
}
