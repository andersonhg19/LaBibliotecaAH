package com.bibliotecaah.biblioteca.client;

import com.bibliotecaah.biblioteca.enums.Message;
import com.bibliotecaah.biblioteca.exception.ValidationException;
import com.bibliotecaah.biblioteca.util.CodigoError;
import com.bibliotecaah.biblioteca.util.ColeccionesEditoriales;
import com.bibliotecaah.biblioteca.util.Idiomas;
import com.fasterxml.jackson.databind.JsonNode;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.util.UriBuilder;

import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.net.URI;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.function.Function;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * (0.7.0) Open Library (https://openlibrary.org, sin clave) para «Buscar datos» de un libro.
 *
 * Solo sale de la casa lo imprescindible: el ISBN, o el titulo y el primer autor. Nada del usuario (ni token, ni
 * nombre, ni correo) y un User-Agent generico. Un fallo de la busqueda (no responde, timeout, 4xx/5xx, respuesta
 * rara) es {@code datosExternosNoDisponibles} (503) y queda en el log; un fallo al completar un candidato (su obra
 * o su edicion) solo deja ese dato sin rellenar.
 *
 * Las portadas se piden por su id numerico a covers.openlibrary.org (nunca una URL que llegue del cliente: sin
 * SSRF) y solo se aceptan si son JPEG de verdad y de 5 MB como mucho. Revision 0.7.1: se leen con tope (nunca mas
 * de 5 MB en memoria) y las redirecciones se siguen a mano, solo hacia Open Library o archive.org (donde guarda las
 * portadas), como mucho 3.
 */
@Slf4j
@Component
public class OpenLibraryClient {

    /** Un libro tal como lo cuenta Open Library. Lo que no se sabe, null (o lista vacia). */
    public record Candidato(String clave, String titulo, String subtitulo, List<String> autores, Integer anio,
                            String editorial, String isbn, String sinopsis, List<String> materias, String saga,
                            BigDecimal numeroSaga, Long portadaId, String edicionClave, String idioma) {

        /** (0.7.3) Idioma de la edicion elegida (ISO 639-1: «es», «en»…); null si Open Library no lo dice. */
        public Candidato {
            idioma = idioma == null || idioma.isBlank() ? null : idioma;
        }
    }

    static final int PORTADA_MAXIMA_BYTES = 5 * 1024 * 1024;
    static final int REDIRECCIONES = 3;
    static final int SINOPSIS_MAXIMA = 10_000;
    private static final String CAMPOS = "key,title,subtitle,author_name,first_publish_year,publisher,isbn,cover_i,"
            + "subject,cover_edition_key";
    /** "Saga del faro #2", "Saga del faro, 2", "Saga del faro ; vol. 2", "Saga del faro (2)", "Book 2". */
    private static final Pattern SERIE_CON_NUMERO = Pattern.compile(
            "^(.*?)(?:[\\s,;:(#-]+(?:(?:n[oº°]\\.?|no\\.|vol\\.?|volumen|tomo|libro|book)\\s*)?)"
                    + "(\\d{1,4}(?:[.,]\\d{1,2})?)\\)?\\s*$", Pattern.CASE_INSENSITIVE);

    private final RestClient api;
    private final RestClient portadas;
    private final URI basePortadas;

    public OpenLibraryClient(@Qualifier("clienteDeOpenLibrary") RestClient api,
                             @Qualifier("clienteDePortadas") RestClient portadas,
                             @Value("${biblioteca.open-library.portadas-url:https://covers.openlibrary.org}")
                             String portadasUrl) {
        this.api = api;
        this.portadas = portadas;
        this.basePortadas = URI.create(portadasUrl);
    }

    /**
     * Hasta {@code maximo} candidatos: por ISBN si lo hay; si no, por titulo y autor. Pasado {@code limite}
     * ({@link System#nanoTime()}), los candidatos van sin los datos extra de su obra y su edicion.
     */
    public List<Candidato> buscar(String isbn, String titulo, String autor, int maximo, long limite) {
        return buscarCon(isbn, titulo, autor, maximo, () -> System.nanoTime() < limite);
    }

    private List<Candidato> buscarCon(String isbn, String titulo, String autor, int maximo,
                                      java.util.function.BooleanSupplier aTiempo) {
        JsonNode respuesta = pedir(u -> {
            UriBuilder b = u.path("/search.json").queryParam("limit", maximo).queryParam("fields", CAMPOS);
            if (isbn != null) return b.queryParam("isbn", isbn).build();
            b.queryParam("title", titulo);
            if (autor != null) b.queryParam("author", autor);
            return b.build();
        });
        JsonNode docs = respuesta == null ? null : respuesta.get("docs");
        if (docs == null || !docs.isArray()) {
            log.error("Respuesta inesperada de Open Library: {}", respuesta);
            throw noDisponible();
        }
        List<Candidato> salida = new ArrayList<>();
        for (JsonNode d : docs) {
            if (salida.size() >= maximo) break;
            salida.add(completar(d, isbn, aTiempo.getAsBoolean()));
        }
        return salida;
    }

    /** Lo que dio un salto: los bytes (null si no valen) o adonde redirige. */
    private record Salto(byte[] datos, URI siguiente) { }

    /** La portada {@code id} en tamano M (miniatura) o L (para guardar); null si no hay o no es un JPEG valido. */
    public byte[] portada(long id, char tamano) {
        URI uri = basePortadas.resolve("/b/id/" + id + "-" + tamano + ".jpg?default=false");
        try {
            for (int salto = 0; salto <= REDIRECCIONES; salto++) {
                if (!hostDePortadas(uri)) {
                    log.warn("La portada {} de Open Library redirige fuera de Open Library: {}", id, uri.getHost());
                    return null;
                }
                URI actual = uri;
                Salto r = portadas.get().uri(actual).exchange((pet, res) -> {
                    if (res.getStatusCode().is3xxRedirection()) {
                        String destino = res.getHeaders().getFirst(HttpHeaders.LOCATION);
                        return new Salto(null, destino == null ? null : actual.resolve(destino));
                    }
                    if (!res.getStatusCode().is2xxSuccessful()) return new Salto(null, null);
                    if (res.getHeaders().getContentLength() > PORTADA_MAXIMA_BYTES) return new Salto(null, null);
                    return new Salto(conTope(res.getBody()), null);
                });
                if (r == null || r.siguiente() == null) return valida(id, r == null ? null : r.datos());
                uri = r.siguiente();
            }
            log.warn("La portada {} de Open Library da demasiadas redirecciones", id);
        } catch (RestClientException | IllegalArgumentException e) {
            log.warn("Open Library no dio la portada {} ({}): {}", id, tamano, e.getMessage());
        }
        return null;
    }

    /** Lee como mucho 5 MB: si hay mas, null (no se guarda entera en memoria para despues tirarla). */
    static byte[] conTope(InputStream cuerpo) throws IOException {
        byte[] datos = cuerpo.readNBytes(PORTADA_MAXIMA_BYTES + 1);
        return datos.length > PORTADA_MAXIMA_BYTES ? null : datos;
    }

    private static byte[] valida(long id, byte[] datos) {
        if (!esJpeg(datos)) {
            log.warn("La portada {} de Open Library no es un JPEG valido de hasta 5 MB", id);
            return null;
        }
        return datos;
    }

    /** Solo el servidor de portadas configurado, Open Library y archive.org (http o https). */
    boolean hostDePortadas(URI uri) {
        String host = uri.getHost();
        String esquema = uri.getScheme();
        if (host == null || esquema == null || !(esquema.equals("https") || esquema.equals("http"))) return false;
        host = host.toLowerCase(Locale.ROOT);
        return host.equalsIgnoreCase(basePortadas.getHost()) || host.equals("openlibrary.org")
                || host.endsWith(".openlibrary.org") || host.equals("archive.org") || host.endsWith(".archive.org");
    }

    static boolean esJpeg(byte[] d) {
        return d != null && d.length > 3 && (d[0] & 0xFF) == 0xFF && (d[1] & 0xFF) == 0xD8 && (d[2] & 0xFF) == 0xFF;
    }

    // ------------------------------------------------------------------ candidato

    private Candidato completar(JsonNode d, String isbnBuscado, boolean aTiempo) {
        Candidato base = resumen(d, isbnBuscado);
        return aTiempo ? conDetalles(base, isbnBuscado) : base;
    }

    /** (0.7.2) Solo lo que trae la busqueda (una peticion): para puntuar antes de pedir mas. */
    private Candidato resumen(JsonNode d, String isbnBuscado) {
        String isbn = isbnBuscado != null ? isbnBuscado : isbnDe(null, d);
        Long portada = d.hasNonNull("cover_i") && d.get("cover_i").asLong() > 0 ? d.get("cover_i").asLong() : null;
        Integer anio = d.hasNonNull("first_publish_year") ? d.get("first_publish_year").asInt() : null;
        return new Candidato(texto(d, "key"), texto(d, "title"), texto(d, "subtitle"), lista(d.get("author_name"), 20),
                anio, recortar(primero(d.get("publisher")), 300), isbn, null, lista(d.get("subject"), 40), null, null,
                portada, texto(d, "cover_edition_key"), null);
    }

    /**
     * (0.7.2) Hasta {@code maximo} candidatos SIN los datos extra de su obra y su edicion (una sola peticion): lo
     * usa el completado automatico, que puntua primero y pide los detalles solo del elegido.
     */
    public List<Candidato> buscarResumido(String isbn, String titulo, String autor, int maximo) {
        return buscarCon(isbn, titulo, autor, maximo, () -> false);
    }

    /** (0.7.2) Completa un candidato con su obra (sinopsis, materias) y su edicion (editorial, ISBN, serie). */
    public Candidato conDetalles(Candidato c, String isbnBuscado) {
        String clave = c.clave();
        JsonNode obra = clave != null && clave.startsWith("/works/") ? opcional(clave + ".json") : null;
        JsonNode edicion = isbnBuscado != null ? opcional("/isbn/" + isbnBuscado + ".json")
                : c.edicionClave() != null ? opcional("/books/" + c.edicionClave() + ".json") : null;
        String[] serie = serie(edicion);
        String editorial = primero(edicion == null ? null : edicion.get("publishers"));
        /* 0.7.3: con edicion, su ISBN (o ninguno): el de la busqueda es de una edicion cualquiera, a veces de otro
           idioma. Sin edicion se queda el de la busqueda, pero sin idioma (el completado automatico no lo usa). */
        String isbn = isbnBuscado != null ? isbnBuscado : edicion != null ? isbnDeEdicion(edicion) : c.isbn();
        if (serie != null && ColeccionesEditoriales.esColeccion(serie[0])) serie = null;
        List<String> materias = c.materias().isEmpty() && obra != null ? lista(obra.get("subjects"), 40) : c.materias();
        return new Candidato(clave, c.titulo(), c.subtitulo(), c.autores(), c.anio(),
                editorial != null ? recortar(editorial, 300) : c.editorial(), isbn,
                sinopsis(obra), materias, serie == null ? null : serie[0],
                serie == null || serie[1] == null ? null : new BigDecimal(serie[1]), c.portadaId(), c.edicionClave(),
                idiomaDe(edicion));
    }

    /**
     * (0.7.3) El idioma de la edicion en ISO 639-1 a partir de {@code languages: [{key: "/languages/spa"}]}; null si
     * no lo dice o dice varios distintos.
     */
    static String idiomaDe(JsonNode edicion) {
        JsonNode l = edicion == null ? null : edicion.get("languages");
        if (l == null || !l.isArray() || l.isEmpty()) return null;
        String unico = null;
        for (JsonNode x : l) {
            String clave = x.path("key").asText("");
            String codigo = Idiomas.iso1(clave.substring(clave.lastIndexOf('/') + 1));
            if (codigo == null) return null;
            if (unico != null && !unico.equals(codigo)) return null;
            unico = codigo;
        }
        return unico;
    }

    /** "series" de la edicion ("Saga del faro #2") partida en nombre y numero; null si no hay. */
    static String[] serie(JsonNode edicion) {
        String s = edicion == null ? null : primero(edicion.get("series"));
        return partirSerie(s);
    }

    public static String[] partirSerie(String s) {
        if (s == null || s.isBlank()) return null;
        String limpio = s.trim().replaceAll("\\s+", " ");
        Matcher m = SERIE_CON_NUMERO.matcher(limpio);
        if (m.matches() && !m.group(1).isBlank()) {
            return new String[]{recortar(m.group(1).trim(), 300), m.group(2).replace(',', '.')};
        }
        return new String[]{recortar(limpio, 300), null};
    }

    private static String sinopsis(JsonNode obra) {
        if (obra == null) return null;
        JsonNode desc = obra.get("description");
        String s = desc == null ? null : desc.isTextual() ? desc.asText() : desc.path("value").asText(null);
        if (s == null || s.isBlank()) return null;
        /* Open Library suele cerrar con enlaces en Markdown ("([source][1])", "----------"): fuera. */
        String limpio = s.replaceAll("(?s)\\n-{3,}.*$", "").replaceAll("\\(\\[[^]]*]\\[\\d+]\\)", "").trim();
        return recortar(limpio.isEmpty() ? s.trim() : limpio, SINOPSIS_MAXIMA);
    }

    private static String isbnDe(JsonNode edicion, JsonNode doc) {
        String isbn = isbnDeEdicion(edicion);
        if (isbn == null && doc.get("isbn") != null) {
            for (JsonNode i : doc.get("isbn")) {
                if (i.asText().length() == 13) return i.asText();
            }
            isbn = primero(doc.get("isbn"));
        }
        return isbn == null ? null : isbn.replaceAll("[^0-9Xx]", "").toUpperCase(Locale.ROOT);
    }

    private static String isbnDeEdicion(JsonNode edicion) {
        if (edicion == null) return null;
        String isbn = primero(edicion.get("isbn_13"));
        if (isbn == null) isbn = primero(edicion.get("isbn_10"));
        return isbn == null ? null : isbn.replaceAll("[^0-9Xx]", "").toUpperCase(Locale.ROOT);
    }

    // ------------------------------------------------------------------ http

    private JsonNode pedir(Function<UriBuilder, URI> uri) {
        try {
            return api.get().uri(uri).retrieve().body(JsonNode.class);
        } catch (RestClientException e) {
            log.error("Open Library no respondio a la busqueda: {}", e.getMessage());
            throw noDisponible();
        }
    }

    /** Un dato extra (obra o edicion): si falla, se sigue sin el. */
    private JsonNode opcional(String ruta) {
        try {
            return api.get().uri(ruta).retrieve().body(JsonNode.class);
        } catch (RestClientException e) {
            log.warn("Open Library no dio {}: {}", ruta, e.getMessage());
            return null;
        }
    }

    private static ValidationException noDisponible() {
        return new ValidationException(Message.Msj.datosExternosNoDisponibles, CodigoError.SERVICIO_NO_DISPONIBLE);
    }

    // ------------------------------------------------------------------ json

    private static String texto(JsonNode n, String campo) {
        JsonNode v = n.get(campo);
        String s = v == null || v.isNull() ? null : v.asText().trim();
        return s == null || s.isEmpty() ? null : s;
    }

    private static String primero(JsonNode lista) {
        if (lista == null || !lista.isArray() || lista.isEmpty()) return null;
        String s = lista.get(0).asText().trim();
        return s.isEmpty() ? null : s;
    }

    private static List<String> lista(JsonNode v, int maximo) {
        List<String> r = new ArrayList<>();
        if (v != null && v.isArray()) {
            for (JsonNode x : v) {
                String s = x.asText().trim();
                if (!s.isEmpty() && !r.contains(s)) r.add(s);
                if (r.size() >= maximo) break;
            }
        }
        return r;
    }

    private static String recortar(String s, int max) {
        return s == null || s.length() <= max ? s : s.substring(0, max);
    }
}
