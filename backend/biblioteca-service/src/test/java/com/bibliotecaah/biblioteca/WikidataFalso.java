package com.bibliotecaah.biblioteca;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * (0.7.3) Un Wikidata de mentira (POST /sparql): nunca sale a internet. Contesta segun la forma de la consulta, con
 * sagas ficticias:
 * <ul>
 *   <li>«Las torres de ceniza» (Q900001, de Lucía Marín): 1 «La torre del alba», 2 «La torre del ocaso» (alias en
 *       «The Dusk Tower»), 3 «La torre de la noche» y una precuela 0,5. Total 3. La busqueda por titulo solo
 *       encuentra «La torre del ocaso» (las otras no tienen la etiqueta buscable, como pasa con muchos titulos en
 *       español).</li>
 *   <li>«Colección Austral» (Q900002): una coleccion editorial con «Un libro de colección» de Rosa Gil.</li>
 *   <li>«Lecturas de verano» (Q900003): obras de autores distintos SIN numero (no es una saga): «Relato de agosto».</li>
 *   <li>«Saga del mar» (Q900004, de Tomás Ruiz): 1 «El mar quieto», 2 «El mar bravo», 3 «El mar lejano»; solo se
 *       encuentra buscando la serie por su nombre.</li>
 * </ul>
 */
public final class WikidataFalso {

    public enum Modo { BIEN, ERROR_500 }

    private static final String E = "http://www.wikidata.org/entity/";
    private static final Pattern BUSCA = Pattern.compile("mwapi:search \"([^\"]*)\"");
    private static final Pattern SERIE = Pattern.compile("ps:P179 wd:(Q\\d+)");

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

    /** Las consultas SPARQL recibidas (ya decodificadas). */
    public List<String> consultas() {
        return consultas;
    }

    private void atender(HttpExchange x) throws IOException {
        String cuerpo = new String(x.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
        String consulta = cuerpo.startsWith("query=") ? URLDecoder.decode(cuerpo.substring(6), StandardCharsets.UTF_8) : "";
        consultas.add(consulta);
        String ua = x.getRequestHeaders().getFirst("User-Agent");
        if (!x.getRequestMethod().equals("POST") || !x.getRequestURI().getPath().equals("/sparql") || ua == null) {
            responder(x, 404, "no");
            return;
        }
        if (modo == Modo.ERROR_500) {
            responder(x, 500, "roto");
            return;
        }
        Matcher serie = SERIE.matcher(consulta);
        Matcher busca = BUSCA.matcher(consulta);
        List<String> filas = new ArrayList<>();
        if (serie.find()) {
            filas = miembros(serie.group(1));
        } else if (busca.find() && consulta.contains("FILTER EXISTS")) {
            if (busca.group(1).equalsIgnoreCase("Saga del mar")) {
                filas.add(fila("serie", E + "Q900004", "nombres", "Saga del mar|Sea saga"));
            }
        } else if (busca.find(0)) {
            String t = busca.group(1).toLowerCase();
            if (t.equals("la torre del ocaso") || t.equals("the dusk tower")) {
                filas.add(fila("item", E + "Q910002", "serie", E + "Q900001", "ord", "2",
                        "titulos", "La torre del ocaso|The Dusk Tower", "autores", "Lucía Marín"));
            } else if (t.equals("un libro de colección")) {
                filas.add(fila("item", E + "Q920001", "serie", E + "Q900002", "titulos", "Un libro de colección",
                        "autores", "Rosa Gil"));
            } else if (t.equals("relato de agosto")) {
                filas.add(fila("item", E + "Q930001", "serie", E + "Q900003", "titulos", "Relato de agosto",
                        "autores", "Pablo Sanz"));
            }
        }
        responder(x, 200, "{\"head\":{\"vars\":[]},\"results\":{\"bindings\":[" + String.join(",", filas) + "]}}");
    }

    private static List<String> miembros(String qid) {
        List<String> r = new ArrayList<>();
        switch (qid) {
            case "Q900001" -> {
                r.add(miembro("Q910001", "1", "La torre del alba", "Lucía Marín", "Las torres de ceniza", "Towers of Ash"));
                r.add(miembro("Q910002", "2", "La torre del ocaso|The Dusk Tower", "Lucía Marín", "Las torres de ceniza",
                        "Towers of Ash"));
                r.add(miembro("Q910003", "3", "La torre de la noche", "Lucía Marín", "Las torres de ceniza", "Towers of Ash"));
                r.add(miembro("Q910004", "0.5", "Antes de las torres", "Lucía Marín", "Las torres de ceniza",
                        "Towers of Ash"));
            }
            case "Q900002" -> r.add(miembro("Q920001", null, "Un libro de colección", "Rosa Gil", "Colección Austral", null));
            case "Q900003" -> {
                r.add(miembro("Q930001", null, "Relato de agosto", "Pablo Sanz", "Lecturas de verano", null));
                r.add(miembro("Q930002", null, "Relato de julio", "Marta Vidal", "Lecturas de verano", null));
            }
            case "Q900004" -> {
                r.add(miembro("Q940001", "1", "El mar quieto", "Tomás Ruiz", null, "Sea saga"));
                r.add(miembro("Q940002", "2", "El mar bravo", "Tomás Ruiz", null, "Sea saga"));
                r.add(miembro("Q940003", "3", "El mar lejano", "Tomás Ruiz", null, "Sea saga"));
                /* El nombre en español de la serie llega en otra fila (asi lo devuelve a veces Wikidata). */
                r.add(miembro("Q940001", "1", "El mar quieto", "Tomás Ruiz", "Saga del mar", "Sea saga"));
            }
            default -> { }
        }
        return r;
    }

    private static String miembro(String qid, String ord, String titulos, String autores, String nombreEs,
                                  String nombreEn) {
        List<String> kv = new ArrayList<>(List.of("item", E + qid, "titulos", titulos, "autores", autores));
        if (ord != null) kv.addAll(List.of("ord", ord));
        if (nombreEs != null) kv.addAll(List.of("nombreEs", nombreEs));
        if (nombreEn != null) kv.addAll(List.of("nombreEn", nombreEn));
        return fila(kv.toArray(String[]::new));
    }

    private static String fila(String... kv) {
        StringBuilder b = new StringBuilder("{");
        for (int i = 0; i < kv.length; i += 2) {
            if (i > 0) b.append(',');
            b.append('"').append(kv[i]).append("\":{\"type\":\"literal\",\"value\":\"")
                    .append(kv[i + 1].replace("\"", "\\\"")).append("\"}");
        }
        return b.append('}').toString();
    }

    private static void responder(HttpExchange x, int codigo, String cuerpo) throws IOException {
        byte[] b = cuerpo.getBytes(StandardCharsets.UTF_8);
        x.getResponseHeaders().add("Content-Type", "application/sparql-results+json");
        x.sendResponseHeaders(codigo, b.length);
        try (OutputStream o = x.getResponseBody()) {
            o.write(b);
        }
    }
}
