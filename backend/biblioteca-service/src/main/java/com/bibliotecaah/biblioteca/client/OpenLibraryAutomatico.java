package com.bibliotecaah.biblioteca.client;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Supplier;

/**
 * (0.7.2) Open Library para lo AUTOMATICO (al subir un libro y el lote de admin), con respeto por su servicio:
 *
 * <ul>
 *   <li>Turno global: como mucho una peticion cada {@code pausaMs} (1 s por defecto) entre todos los hilos; una
 *       llamada que hace N peticiones reserva N turnos.</li>
 *   <li>Cache en memoria de 24 h (hasta 1000 consultas): un ensayo seguido de su aplicacion no vuelve a preguntar
 *       lo mismo, y dos libros iguales tampoco.</li>
 * </ul>
 * Las busquedas a mano («Buscar datos») van directas por {@link OpenLibraryClient}: ya tienen su freno por usuario.
 */
@Component
public class OpenLibraryAutomatico {

    static final int MAXIMO_EN_CACHE = 1000;
    static final Duration VIGENCIA = Duration.ofHours(24);
    static final int CANDIDATOS = 3;

    private record Guardado(Object valor, long hasta) { }

    private final OpenLibraryClient cliente;
    private final long pausaMs;
    private final Map<String, Guardado> cache = new LinkedHashMap<>(64, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, Guardado> e) {
            return size() > MAXIMO_EN_CACHE;
        }
    };
    private long siguienteTurno;

    public OpenLibraryAutomatico(OpenLibraryClient cliente,
                                 @Value("${biblioteca.open-library.pausa-automatica-ms:1000}") long pausaMs) {
        this.cliente = cliente;
        this.pausaMs = pausaMs;
    }

    /** Candidatos resumidos (una peticion) por ISBN, o por titulo y autor. */
    public List<OpenLibraryClient.Candidato> buscar(String isbn, String titulo, String autor) {
        String clave = isbn != null ? "isbn:" + isbn : "t:" + titulo + "|a:" + autor;
        return enCache(clave, 1, () -> cliente.buscarResumido(isbn, titulo, autor, CANDIDATOS));
    }

    /** El candidato con su obra y su edicion (dos peticiones). */
    public OpenLibraryClient.Candidato detalles(OpenLibraryClient.Candidato c, String isbnBuscado) {
        return enCache("d:" + c.clave() + "|" + c.edicionClave() + "|" + isbnBuscado, 2,
                () -> cliente.conDetalles(c, isbnBuscado));
    }

    /** La portada grande (o la mediana si no hay grande); null si no llega. No se guarda en cache (pesa). */
    public byte[] portada(long id) {
        turno(1);
        byte[] l = cliente.portada(id, 'L');
        if (l != null) return l;
        turno(1);
        return cliente.portada(id, 'M');
    }

    /** La portada mediana (para la miniatura de una sugerencia); null si no llega. */
    public byte[] miniatura(long id) {
        turno(1);
        return cliente.portada(id, 'M');
    }

    @SuppressWarnings("unchecked")
    private <T> T enCache(String clave, int peticiones, Supplier<T> pedir) {
        synchronized (cache) {
            Guardado g = cache.get(clave);
            if (g != null && g.hasta() > System.currentTimeMillis()) return (T) g.valor();
        }
        turno(peticiones);
        T valor = pedir.get();
        synchronized (cache) {
            cache.put(clave, new Guardado(valor, System.currentTimeMillis() + VIGENCIA.toMillis()));
        }
        return valor;
    }

    /** Espera su turno y reserva {@code peticiones} turnos para despues. */
    void turno(int peticiones) {
        long espera;
        synchronized (this) {
            long ahora = System.currentTimeMillis();
            long empieza = Math.max(ahora, siguienteTurno);
            siguienteTurno = empieza + pausaMs * peticiones;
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
