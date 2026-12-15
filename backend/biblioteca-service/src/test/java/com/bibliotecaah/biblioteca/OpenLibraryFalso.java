package com.bibliotecaah.biblioteca;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;

/**
 * (0.7.0) Un Open Library de mentira para las pruebas: servidor HTTP de verdad (el RestClient hace la llamada
 * completa) con un libro ficticio de dominio publico. Sirve la API (/search.json, /works, /books, /isbn) y las
 * portadas (/b/id/...). Se puede romper (500) y apunta cada peticion para comprobar que solo sale lo justo.
 */
public final class OpenLibraryFalso {

    public enum Modo { BIEN, ERROR_500, VACIO, PORTADA_ROTA }

    /** JPEG minimo (cabecera FF D8 FF ... FF D9): basta para el control de "es un JPEG". */
    public static final byte[] JPEG = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0, 0, 16, 'J', 'F', 'I', 'F',
            0, 1, (byte) 0xFF, (byte) 0xD9};

    static final String BUSQUEDA = """
            {"numFound":1,"docs":[{"key":"/works/OL1W","title":"La casa del faro","subtitle":"una historia de mareas",
             "author_name":["Ana Pérez"],"first_publish_year":1901,"publisher":["Editorial del Puerto"],
             "isbn":["0306406152","9780306406157"],"cover_i":42,"subject":["Fiction","Novela","Mar"],
             "cover_edition_key":"OL1M"}]}""";
    static final String OBRA = """
            {"description":{"type":"/type/text","value":"Una farera cuenta las mareas.\\n----------\\n([fuente][1])"}}""";
    /** La edicion: en español (0.7.3: el ISBN solo se pone si la edicion es del idioma del libro). */
    static final String EDICION = """
            {"publishers":["Editorial del Puerto"],"isbn_13":["9780306406157"],"series":[%s],%s"x":0}""";

    private final HttpServer servidor;
    private final List<String> peticiones = new CopyOnWriteArrayList<>();
    private volatile Modo modo = Modo.BIEN;
    private volatile String idiomaEdicion = "spa";
    private volatile String serieEdicion = "Saga del faro #2";

    private OpenLibraryFalso() {
        try {
            servidor = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        servidor.createContext("/", this::atender);
        servidor.setExecutor(Executors.newCachedThreadPool());
        servidor.start();
    }

    public static OpenLibraryFalso arrancar() {
        return new OpenLibraryFalso();
    }

    public String url() {
        return "http://127.0.0.1:" + servidor.getAddress().getPort();
    }

    public void reiniciar() {
        modo = Modo.BIEN;
        idiomaEdicion = "spa";
        serieEdicion = "Saga del faro #2";
        peticiones.clear();
    }

    public void modo(Modo nuevo) {
        modo = nuevo;
    }

    /** (0.7.3) Idioma de la edicion («spa», «fre»…; null = la edicion no lo dice). */
    public void idiomaEdicion(String codigo) {
        idiomaEdicion = codigo;
    }

    /** (0.7.3) La «serie» de la edicion (null = ninguna), p. ej. una coleccion editorial. */
    public void serieEdicion(String serie) {
        serieEdicion = serie;
    }

    String edicion() {
        String serie = serieEdicion == null ? "" : "\"" + serieEdicion + "\"";
        String idioma = idiomaEdicion == null ? "" : "\"languages\":[{\"key\":\"/languages/" + idiomaEdicion + "\"}],";
        return EDICION.formatted(serie, idioma);
    }

    /** Rutas pedidas, con su consulta ya decodificada ("/search.json?limit=3&...&title=La casa del faro"). */
    public List<String> peticiones() {
        return peticiones;
    }

    private void atender(HttpExchange x) throws IOException {
        String ruta = x.getRequestURI().getPath();
        String consulta = x.getRequestURI().getRawQuery();
        peticiones.add(ruta + (consulta == null ? "" : "?" + URLDecoder.decode(consulta, StandardCharsets.UTF_8)));
        if (modo == Modo.ERROR_500 && !ruta.startsWith("/b/")) {
            responder(x, 500, "text/plain", "roto".getBytes(StandardCharsets.UTF_8));
        } else if (ruta.startsWith("/b/id/44-")) {
            redirigir(x, "/b/id/42-L.jpg?default=false");
        } else if (ruta.startsWith("/b/id/43-")) {
            redirigir(x, "http://portadas.invalid/robada.jpg");
        } else if (ruta.startsWith("/b/id/45-") || ruta.startsWith("/b/id/46-")) {
            /* Revision 0.7.1: una portada de mas de 5 MB, con su tamano (45) o sin decirlo, por trozos (46). */
            byte[] grande = new byte[5 * 1024 * 1024 + 10];
            System.arraycopy(JPEG, 0, grande, 0, 4);
            x.getResponseHeaders().add("Content-Type", "image/jpeg");
            x.sendResponseHeaders(200, ruta.startsWith("/b/id/45-") ? grande.length : 0);
            try (OutputStream o = x.getResponseBody()) {
                o.write(grande);
            } catch (IOException cortada) {
                /* el cliente deja de leer al pasar el tope: esperado */
            }
        } else if (ruta.startsWith("/b/id/")) {
            if (modo == Modo.PORTADA_ROTA || !ruta.startsWith("/b/id/42-")) {
                responder(x, 404, "text/plain", "no".getBytes(StandardCharsets.UTF_8));
            } else {
                responder(x, 200, "image/jpeg", JPEG);
            }
        } else if (ruta.equals("/search.json")) {
            String cuerpo = modo == Modo.VACIO || (consulta != null && consulta.contains("isbn=0000000000"))
                    ? "{\"numFound\":0,\"docs\":[]}" : BUSQUEDA;
            json(x, cuerpo);
        } else if (ruta.equals("/works/OL1W.json")) {
            json(x, OBRA);
        } else if (ruta.equals("/books/OL1M.json") || ruta.startsWith("/isbn/")) {
            json(x, edicion());
        } else {
            responder(x, 404, "text/plain", "no".getBytes(StandardCharsets.UTF_8));
        }
    }

    private static void redirigir(HttpExchange x, String destino) throws IOException {
        x.getResponseHeaders().add("Location", destino);
        x.sendResponseHeaders(302, -1);
        x.close();
    }

    private static void json(HttpExchange x, String cuerpo) throws IOException {
        responder(x, 200, "application/json", cuerpo.getBytes(StandardCharsets.UTF_8));
    }

    private static void responder(HttpExchange x, int codigo, String tipo, byte[] cuerpo) throws IOException {
        x.getResponseHeaders().add("Content-Type", tipo);
        x.sendResponseHeaders(codigo, cuerpo.length);
        try (OutputStream o = x.getResponseBody()) {
            o.write(cuerpo);
        }
    }
}
