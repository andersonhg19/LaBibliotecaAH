package com.bibliotecaah.biblioteca.service.impl;

import com.bibliotecaah.biblioteca.client.OpenLibraryAutomatico;
import com.bibliotecaah.biblioteca.client.OpenLibraryClient.Candidato;
import com.bibliotecaah.biblioteca.client.WikidataClient;
import com.bibliotecaah.biblioteca.client.WikidataClient.SagaWikidata;
import com.bibliotecaah.biblioteca.client.WikidataClient.Serie;
import com.bibliotecaah.biblioteca.dto.output.CandidatoDatosDTO;
import com.bibliotecaah.biblioteca.entity.Archivo;
import com.bibliotecaah.biblioteca.entity.Ejemplar;
import com.bibliotecaah.biblioteca.entity.Obra;
import com.bibliotecaah.biblioteca.enums.Formato;
import com.bibliotecaah.biblioteca.enums.FuenteMetadatos;
import com.bibliotecaah.biblioteca.enums.TipoEjemplar;
import com.bibliotecaah.biblioteca.event.EntityChangeEvent;
import com.bibliotecaah.biblioteca.repository.DatosAutomaticosRepository;
import com.bibliotecaah.biblioteca.repository.EjemplarRepository;
import com.bibliotecaah.biblioteca.repository.ObraRepository;
import com.bibliotecaah.biblioteca.util.AlmacenDeArchivos;
import com.bibliotecaah.biblioteca.util.ClasificadorDeMaterias;
import com.bibliotecaah.biblioteca.util.CoincidenciaDeLibro;
import com.bibliotecaah.biblioteca.util.CoincidenciaDeLibro.Confianza;
import com.bibliotecaah.biblioteca.util.DetectorDeSagas;
import com.bibliotecaah.biblioteca.util.DetectorDeSagas.Saga;
import com.bibliotecaah.biblioteca.util.Idiomas;
import com.bibliotecaah.biblioteca.util.ValidationUtils;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.io.IOException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/**
 * (0.7.2) El corazon del completado automatico: PLANEAR que le falta a un libro (sin tocar nada) y APLICAR un plan
 * (solo en huecos, con el antes guardado para deshacer).
 *
 * <p>Planear mira, en este orden: la saga deducida del titulo o del archivo (o de su grupo de libros del mismo
 * autor), y Open Library si falta algo (por ISBN; si no, por titulo sin subtitulo y primer autor). Con confianza
 * ALTA el plan rellena los HUECOS (año, editorial, ISBN, sinopsis, generos, autores, subtitulo, saga y numero) y,
 * si la portada del libro es automatica (la pagina 1 de un PDF, o la tapa generica de un libro sin portada), la
 * cambia por la de Open Library. Con confianza MEDIA no aplica nada: deja una SUGERENCIA que la ficha ofrece.</p>
 *
 * <p>(0.7.3) La saga sale primero de Wikidata (con su numero y el total de la saga); si no, del titulo o de Open
 * Library (nunca una coleccion editorial). El ISBN de Open Library solo se pone si su edicion esta en el idioma del
 * libro (en español si el libro no lo dice). En el lote, {@link #coherencia} lleva la saga a los hermanos.</p>
 *
 * <p>Aplicar vuelve a mirar cada campo (si alguien lo relleno entretanto, no se pisa), guarda en bah_lib_cambio_datos
 * el antes y el despues y, si hay portada, la escribe despues de confirmar la base. Deshacer devuelve cada campo SOLO
 * si sigue con el valor que puso el cambio.</p>
 */
@Slf4j
@Component
public class CompletadorDeDatos {

    /** Revision 0.7.2: la obra se relee con SELECT ... FOR UPDATE antes de tocarla (ver {@link #bloquear}). */
    @jakarta.persistence.PersistenceContext
    private jakarta.persistence.EntityManager em;

    /** Lo que se haria con un libro. Va tal cual en el informe del ensayo y es lo que aplica el lote. */
    public record Plan(UUID ejemplarId, UUID obraId, Long usuarioId, String titulo, List<String> autores,
                       String confianza, String fuente, Map<String, Object> rellenar, Long portadaId,
                       String portadaMotivo, CandidatoDatosDTO sugerencia, String motivoSugerencia,
                       String sagaFuente, String sagaNombre, Integer totalSaga, String sagaId,
                       List<String> avisos, String error) {

        public boolean tieneAlgo() {
            return (rellenar != null && !rellenar.isEmpty()) || portadaId != null || sugerencia != null;
        }

        Plan conError(String e) {
            return new Plan(ejemplarId, obraId, usuarioId, titulo, autores, confianza, fuente, rellenar, portadaId,
                    portadaMotivo, sugerencia, motivoSugerencia, sagaFuente, sagaNombre, totalSaga, sagaId, avisos, e);
        }

        /** (0.7.3) El mismo plan con otra saga (de la coherencia entre hermanos). */
        Plan conSaga(Map<String, Object> nuevo, String fuenteSaga, String nombre, Integer total, String id, String motivo) {
            String f = fuente == null || fuente.isBlank() ? motivo : fuente + " · " + motivo;
            String c = confianza == null && !nuevo.isEmpty() ? Confianza.ALTA.name() : confianza;
            return new Plan(ejemplarId, obraId, usuarioId, titulo, autores, c, f, nuevo, portadaId, portadaMotivo,
                    sugerencia, motivoSugerencia, fuenteSaga, nombre, total, id, avisos, error);
        }

        /**
         * (0.7.4, repaso) El mismo plan sin los campos que un cambio automatico ya puso alguna vez (si hoy estan
         * vacios, alguien los vacio: no se vuelven a poner; sin la saga tampoco van su numero ni su total), sin la
         * portada si ya se puso una vez y, si {@code sinSugerencia}, sin sugerencia.
         */
        Plan sin(java.util.Set<String> yaPuestos, boolean sinSugerencia) {
            Map<String, Object> r = new LinkedHashMap<>(rellenar == null ? Map.of() : rellenar);
            r.keySet().removeIf(yaPuestos::contains);
            if (yaPuestos.contains(SAGA)) {
                r.remove(NUMERO_SAGA);
                r.remove(TOTAL_SAGA);
            }
            boolean sinPortada = yaPuestos.contains(DatosAutomaticosRepository.PORTADA);
            return new Plan(ejemplarId, obraId, usuarioId, titulo, autores, confianza, fuente, r,
                    sinPortada ? null : portadaId, sinPortada ? null : portadaMotivo,
                    sinSugerencia ? null : sugerencia, sinSugerencia ? null : motivoSugerencia, sagaFuente, sagaNombre,
                    totalSaga, sagaId, avisos, error);
        }

        /** Para un libro que Open Library no pudo revisar. */
        static Plan vacio(Ejemplar e) {
            return new Plan(e.getId(), e.getObra().getId(), e.getUsuarioId(), e.getObra().getTitulo(),
                    e.getObra().getAutores(), null, null, Map.of(), null, null, null, null, null, null, null, null,
                    List.of(), null);
        }
    }

    /** Lo que hizo aplicar un plan. */
    public record Hecho(int campos, boolean portada, boolean sugerencia) { }

    /** Lo que dejo la transaccion: el cambio (null si no hubo) y cuantos campos. */
    private record Guardado(UUID cambio, int campos) { }

    static final String ANIO = "anio";
    static final String EDITORIAL = "editorial";
    static final String ISBN = "isbn";
    static final String SINOPSIS = "sinopsis";
    static final String GENEROS = "generos";
    static final String AUTORES = "autores";
    static final String SUBTITULO = "subtitulo";
    static final String SAGA = "saga";
    static final String NUMERO_SAGA = "numeroSaga";
    static final String TOTAL_SAGA = "totalSaga";
    /** (0.7.3) De donde salio la saga, para el informe del ensayo. */
    static final String WIKIDATA = "WIKIDATA";
    static final String OPEN_LIBRARY = "OPEN_LIBRARY";
    static final String TITULO = "TITULO";
    static final String FUENTE = "fuenteMetadatos";

    private final OpenLibraryAutomatico openLibrary;
    private final WikidataClient wikidata;
    private final EjemplarRepository ejemplares;
    private final ObraRepository obras;
    private final DatosAutomaticosRepository repo;
    private final AlmacenDeArchivos almacen;
    private final ApplicationEventPublisher eventos;
    private final TransactionTemplate tx;
    private final ObjectMapper json;

    public CompletadorDeDatos(OpenLibraryAutomatico openLibrary, WikidataClient wikidata, EjemplarRepository ejemplares,
                              ObraRepository obras, DatosAutomaticosRepository repo, AlmacenDeArchivos almacen,
                              ApplicationEventPublisher eventos, TransactionTemplate tx, ObjectMapper json) {
        this.openLibrary = openLibrary;
        this.wikidata = wikidata;
        this.ejemplares = ejemplares;
        this.obras = obras;
        this.repo = repo;
        this.almacen = almacen;
        this.eventos = eventos;
        this.tx = tx;
        this.json = json;
    }

    // ------------------------------------------------------------------ planear

    /**
     * Que le falta a este libro y de donde sacarlo. No toca nada. Open Library caido lanza la ValidationException
     * del cliente (503): quien llama decide (la tarea reintenta despues; el lote lo apunta y sigue).
     *
     * @param grupo sagas que salen de juntar los libros del mismo usuario ({@link DetectorDeSagas#agrupar})
     */
    public Plan planear(Ejemplar e, Map<UUID, Saga> grupo) {
        Obra o = e.getObra();
        Map<String, Object> rellenar = new LinkedHashMap<>();
        List<String> avisos = new ArrayList<>();
        List<String> fuentes = new ArrayList<>();
        Saga sagaMedia = null;
        String sagaFuente = null;
        String sagaId = null;

        if (o.getSaga() == null) {
            /* 0.7.3: primero Wikidata (serie, numero y total); si no sabe, lo de 0.7.2 (titulo, archivo, grupo). */
            SagaWikidata w = wikidata.sagaDe(o.getTitulo(), o.getAutores()).orElse(null);
            Saga local = DetectorDeSagas.detectar(o.getTitulo(),
                    e.getArchivo() == null ? null : e.getArchivo().getNombreOriginal(), o.getAutores()).orElse(null);
            Saga deGrupo = grupo == null ? null : grupo.get(e.getId());
            Saga s = mejor(local, deGrupo);
            if (w != null) {
                ponerSaga(rellenar, w.serie(), w.numero());
                sagaFuente = WIKIDATA;
                sagaId = w.serie().qid();
                fuentes.add("saga: Wikidata");
            } else if (s != null && s.confianza() == Confianza.ALTA) {
                rellenar.put(SAGA, s.nombre());
                if (s.numero() != null) rellenar.put(NUMERO_SAGA, s.numero());
                sagaFuente = TITULO;
                fuentes.add("saga: " + s.motivo());
            } else if (s != null && s.confianza() == Confianza.MEDIA) {
                sagaMedia = s;
            }
        } else if (o.getTotalSaga() == null) {
            /* 0.7.3: ya tiene saga (del archivo o puesta a mano): Wikidata solo aporta el total, si es la misma. */
            SagaWikidata w = wikidata.sagaDe(o.getTitulo(), o.getAutores()).orElse(null);
            if (w != null && w.serie().total() != null && mismaSaga(o.getSaga(), w.serie().nombre())) {
                rellenar.put(TOTAL_SAGA, w.serie().total());
                sagaId = w.serie().qid();
                fuentes.add("total de la saga: Wikidata");
            }
        }
        avisos.addAll(avisosDeAutores(o.getAutores()));

        boolean portadaFea = portadaAutomatica(e);
        String confianza = null;
        CandidatoDatosDTO sugerencia = null;
        String motivoSugerencia = null;
        Long portadaId = null;
        String portadaMotivo = null;
        if (faltaAlgo(o, rellenar) || portadaFea) {
            Elegido el = buscarFuera(o);
            if (el != null) {
                confianza = el.confianza().name();
                Candidato c = openLibrary.detalles(el.candidato(), el.porIsbn() ? ValidationUtils.isbnNormal(o.getIsbn()) : null);
                if (el.confianza() == Confianza.ALTA) {
                    boolean teniaSaga = rellenar.containsKey(SAGA);
                    rellenarDesde(o, c, rellenar, avisos);
                    if (!teniaSaga && rellenar.containsKey(SAGA)) sagaFuente = OPEN_LIBRARY;
                    fuentes.add("Open Library (" + (el.porIsbn() ? "por ISBN" : "por título y autor") + ")");
                    if (portadaFea && c.portadaId() != null) {
                        portadaId = c.portadaId();
                        portadaMotivo = e.getArchivo() != null && Boolean.TRUE.equals(e.getArchivo().getTienePortada())
                                ? "la portada actual es la primera página del " + e.getArchivo().getFormatoOriginal()
                                : "el libro no tiene portada (se ve la tapa genérica)";
                    }
                } else {
                    sugerencia = aCandidato(c);
                    motivoSugerencia = el.porIsbn() ? "Open Library tiene ese ISBN, pero con otro título"
                            : "Open Library tiene un libro parecido del mismo autor";
                }
            }
        }
        if (sagaMedia != null && !rellenar.containsKey(SAGA)) {
            if (sugerencia == null) {
                sugerencia = CandidatoDatosDTO.builder().saga(sagaMedia.nombre()).numeroSaga(sagaMedia.numero()).build();
                motivoSugerencia = "Posible saga: " + sagaMedia.motivo();
                if (confianza == null) confianza = Confianza.MEDIA.name();
            } else if (sugerencia.getSaga() == null) {
                sugerencia.setSaga(sagaMedia.nombre());
                sugerencia.setNumeroSaga(sagaMedia.numero());
            }
        }
        if (confianza == null && !rellenar.isEmpty()) confianza = Confianza.ALTA.name();
        String sagaNombre = rellenar.containsKey(SAGA) ? (String) rellenar.get(SAGA) : o.getSaga();
        if (sagaFuente == null && o.getSaga() != null) sagaFuente = fuenteDeLaSaga(o);
        Integer total = rellenar.containsKey(TOTAL_SAGA) ? (Integer) rellenar.get(TOTAL_SAGA) : o.getTotalSaga();
        return new Plan(e.getId(), o.getId(), e.getUsuarioId(), o.getTitulo(), o.getAutores(), confianza,
                String.join(" · ", fuentes), rellenar, portadaId, portadaMotivo, sugerencia, motivoSugerencia,
                sagaFuente, sagaNombre, total, sagaId, avisos, null);
    }

    /** La saga que ya tenia: del archivo (OPF de un EPUB, o el taller) o puesta a mano. */
    private static String fuenteDeLaSaga(Obra o) {
        return o.getFuenteMetadatos() == FuenteMetadatos.MANUAL ? "MANUAL" : "OPF";
    }

    private static void ponerSaga(Map<String, Object> r, Serie s, BigDecimal numero) {
        r.put(SAGA, s.nombre());
        if (numero != null) r.put(NUMERO_SAGA, numero);
        else r.remove(NUMERO_SAGA);
        if (s.total() != null) r.put(TOTAL_SAGA, s.total());
        else r.remove(TOTAL_SAGA);
    }

    /** Mismo nombre de saga, sin tildes ni mayusculas (o casi: «Empíreo» = «Empireo»). */
    static boolean mismaSaga(String a, String b) {
        return a != null && b != null && CoincidenciaDeLibro.similitudTitulo(a, b) >= 0.9;
    }

    // ------------------------------------------------------------------ coherencia (0.7.3)

    /**
     * (0.7.3) Que ninguna saga quede a medias: con las series de Wikidata que salen de los planes (por su
     * identificador, o buscando por nombre la saga que vino de Open Library, del titulo o del archivo), cada libro del
     * MISMO usuario que sea una obra de esa serie (titulo casi igual y mismo autor) y aun no tenga saga recibe la de
     * Wikidata con su numero y el total; y los que ya son de esa saga, el total. Solo cambia planes (no toca nada).
     */
    public List<Plan> coherencia(List<Plan> planes) {
        Map<Long, List<Integer>> porUsuario = new LinkedHashMap<>();
        for (int i = 0; i < planes.size(); i++) {
            if (planes.get(i).error() == null) porUsuario.computeIfAbsent(planes.get(i).usuarioId(), k -> new ArrayList<>()).add(i);
        }
        List<Plan> r = new ArrayList<>(planes);
        for (List<Integer> indices : porUsuario.values()) {
            Map<UUID, Obra> obrasDe = new HashMap<>();
            ejemplares.conObraYArchivo(indices.stream().map(i -> planes.get(i).ejemplarId()).toList())
                    .forEach(x -> obrasDe.put(x.getId(), x.getObra()));
            Map<String, Serie> series = new LinkedHashMap<>();
            for (int i : indices) {
                Plan p = planes.get(i);
                Serie s = p.sagaId() != null ? wikidata.serie(p.sagaId()).orElse(null)
                        : p.sagaNombre() != null ? wikidata.seriePorNombre(p.sagaNombre(), p.autores()).orElse(null)
                        : null;
                if (s != null) series.putIfAbsent(s.qid(), s);
            }
            if (series.isEmpty()) continue;
            for (int i : indices) {
                Obra o = obrasDe.get(planes.get(i).ejemplarId());
                if (o != null) r.set(i, hermano(planes.get(i), o, series.values()));
            }
        }
        return r;
    }

    private static Plan hermano(Plan p, Obra o, Iterable<Serie> series) {
        Map<String, Object> rellenar = new LinkedHashMap<>(p.rellenar() == null ? Map.of() : p.rellenar());
        for (Serie s : series) {
            WikidataClient.Miembro m = null;
            for (WikidataClient.Miembro x : s.miembros()) {
                if (WikidataClient.esMiembro(x, p.titulo(), p.autores())) m = x;
            }
            boolean deLaSaga = mismaSaga(p.sagaNombre(), s.nombre())
                    && s.miembros().stream().anyMatch(x -> Boolean.TRUE.equals(
                            CoincidenciaDeLibro.mismoAutor(p.autores(), x.autores())));
            if (o.getSaga() == null && m != null && !WIKIDATA.equals(p.sagaFuente())) {
                ponerSaga(rellenar, s, m.numero());
                return p.conSaga(rellenar, WIKIDATA, s.nombre(), s.total(), s.qid(), "saga: Wikidata (por sus hermanos)");
            }
            if ((m != null || deLaSaga) && s.total() != null && o.getTotalSaga() == null
                    && !s.total().equals(rellenar.get(TOTAL_SAGA))) {
                rellenar.put(TOTAL_SAGA, s.total());
                if (o.getSaga() == null && !rellenar.containsKey(NUMERO_SAGA) && m != null && m.numero() != null) {
                    rellenar.put(NUMERO_SAGA, m.numero());
                }
                return p.conSaga(rellenar, p.sagaFuente(), p.sagaNombre(), s.total(), s.qid(), "total de la saga: Wikidata");
            }
        }
        return p;
    }

    private record Elegido(Candidato candidato, Confianza confianza, boolean porIsbn, double similitud) { }

    /** Por ISBN; si no da nada (o no hay), por titulo sin subtitulo y primer autor. El mejor que no sea BAJA. */
    private Elegido buscarFuera(Obra o) {
        String isbn = ValidationUtils.isbnNormal(o.getIsbn());
        String autor = o.getAutores() == null || o.getAutores().isEmpty() ? null : o.getAutores().get(0);
        Elegido el = null;
        if (isbn != null) el = elegir(o, openLibrary.buscar(isbn, null, null), true);
        if (el == null && o.getTitulo() != null && !o.getTitulo().isBlank()) {
            el = elegir(o, openLibrary.buscar(null, CoincidenciaDeLibro.sinSubtitulo(o.getTitulo()).trim(), autor), false);
        }
        return el;
    }

    private static Elegido elegir(Obra o, List<Candidato> candidatos, boolean porIsbn) {
        return candidatos.stream()
                .map(c -> new Elegido(c, CoincidenciaDeLibro.confianza(o.getTitulo(), o.getAutores(), c.titulo(),
                        c.autores(), porIsbn), porIsbn, CoincidenciaDeLibro.similitudTitulo(o.getTitulo(), c.titulo())))
                .filter(x -> x.confianza() != Confianza.BAJA)
                .min(Comparator.comparing((Elegido x) -> x.confianza().ordinal())
                        .thenComparing(Elegido::similitud, Comparator.reverseOrder()))
                .orElse(null);
    }

    private static Saga mejor(Saga a, Saga b) {
        if (a == null) return b;
        if (b == null) return a;
        return b.confianza().ordinal() < a.confianza().ordinal() ? b : a;
    }

    /** ¿Hay algun hueco que Open Library podria rellenar? */
    private static boolean faltaAlgo(Obra o, Map<String, Object> yaPlaneado) {
        return o.getAnio() == null || vacio(o.getEditorial()) || vacio(o.getIsbn()) || vacio(o.getSinopsis())
                || vacia(o.getGeneros()) || vacia(o.getAutores()) || (o.getSaga() == null && !yaPlaneado.containsKey(SAGA));
    }

    /** La portada es automatica: la pagina 1 de un PDF, o ninguna (tapa generica). Una propia nunca lo es. */
    static boolean portadaAutomatica(Ejemplar e) {
        Archivo a = e.getArchivo();
        if (e.getTipo() != TipoEjemplar.LIBRO || a == null || e.getObra().isPortadaPropia()) return false;
        return !(a.getFormatoOriginal() == Formato.EPUB && Boolean.TRUE.equals(a.getTienePortada()));
    }

    private static void rellenarDesde(Obra o, Candidato c, Map<String, Object> r, List<String> avisos) {
        if (o.getAnio() == null && c.anio() != null) r.put(ANIO, c.anio());
        if (vacio(o.getEditorial()) && !vacio(c.editorial())) r.put(EDITORIAL, c.editorial());
        String isbn = ValidationUtils.isbnNormal(c.isbn());
        /* 0.7.3: el ISBN es de UNA edicion: solo si esta en el idioma del libro (en español si no lo dice). */
        if (vacio(o.getIsbn()) && isbn != null) {
            if (Idiomas.isbnSirve(o.getIdioma(), c.idioma())) r.put(ISBN, isbn);
            else avisos.add("ISBN de Open Library no puesto: la edición está en "
                    + (c.idioma() == null ? "un idioma que no dice" : "«" + c.idioma() + "»"));
        }
        if (vacio(o.getSinopsis()) && !vacio(c.sinopsis())) r.put(SINOPSIS, c.sinopsis());
        List<String> generos = ClasificadorDeMaterias.clasificar(c.materias()).generos();
        if (vacia(o.getGeneros()) && !generos.isEmpty()) r.put(GENEROS, generos);
        if (vacia(o.getAutores()) && !vacia(c.autores())) r.put(AUTORES, c.autores());
        if (vacio(o.getSubtitulo()) && !vacio(c.subtitulo())) r.put(SUBTITULO, c.subtitulo());
        if (o.getSaga() == null && !r.containsKey(SAGA) && !vacio(c.saga())
                && !com.bibliotecaah.biblioteca.util.ColeccionesEditoriales.esColeccion(c.saga())) {
            r.put(SAGA, c.saga());
            if (c.numeroSaga() != null) r.put(NUMERO_SAGA, c.numeroSaga());
        }
    }

    private static CandidatoDatosDTO aCandidato(Candidato c) {
        return CandidatoDatosDTO.builder().clave(c.clave()).titulo(c.titulo()).subtitulo(c.subtitulo())
                .autores(c.autores()).anio(c.anio()).editorial(c.editorial()).isbn(ValidationUtils.isbnNormal(c.isbn()))
                .sinopsis(c.sinopsis()).generos(ClasificadorDeMaterias.clasificar(c.materias()).generos())
                .saga(com.bibliotecaah.biblioteca.util.ColeccionesEditoriales.esColeccion(c.saga()) ? null : c.saga())
                .numeroSaga(com.bibliotecaah.biblioteca.util.ColeccionesEditoriales.esColeccion(c.saga()) ? null : c.numeroSaga()).portadaId(c.portadaId()).build();
    }

    /** «Pérez, Ana» → aviso: en la biblioteca se escriben «Ana Pérez» (solo informe, nunca se cambia solo). */
    static List<String> avisosDeAutores(List<String> autores) {
        List<String> r = new ArrayList<>();
        if (autores == null) return r;
        for (String a : autores) {
            String[] p = a.split("\\s*,\\s*");
            if (p.length == 2 && !p[0].isBlank() && !p[1].isBlank() && !p[1].matches("(?i)jr\\.?|sr\\.?")) {
                r.add("Autor escrito «" + a + "»: ¿«" + p[1].trim() + " " + p[0].trim() + "»?");
            }
        }
        return r;
    }

    // ------------------------------------------------------------------ aplicar

    /**
     * Aplica un plan: los campos que SIGAN vacios, la portada (si la hay) y la sugerencia. Idempotente: aplicar dos
     * veces el mismo plan no cambia nada la segunda (ya no hay huecos).
     *
     * @param origen SUBIDA (tarea al subir), LOTE (completar biblioteca) o REPASO (0.7.4, horas sin uso)
     */
    public Hecho aplicar(Plan p, UUID loteId, String origen) {
        byte[] portada = p.portadaId() == null ? null : openLibrary.portada(p.portadaId());
        if (p.portadaId() != null && portada == null) {
            log.warn("La portada {} de Open Library no llego para {}: se aplica sin portada", p.portadaId(), p.ejemplarId());
        }
        Path preparada = preparar(p.obraId(), portada);
        try {
            Guardado r = tx.execute(s -> guardar(p, loteId, origen, preparada != null));
            if (r == null) return new Hecho(0, false, false);
            UUID cambioId = r.cambio();
            int campos = r.campos();
            boolean conPortada = false;
            if (preparada != null && cambioId != null) conPortada = colocar(preparada, p.obraId(), cambioId);
            boolean sugerencia = false;
            if (p.sugerencia() != null && ejemplares.findById(p.ejemplarId()).isPresent()) {
                repo.guardarSugerencia(p.ejemplarId(), p.usuarioId(), Confianza.MEDIA.name(),
                        p.motivoSugerencia() == null ? "Posibles datos" : p.motivoSugerencia(),
                        conMiniatura(p.sugerencia()), loteId);
                sugerencia = true;
            }
            return new Hecho(campos, conPortada, sugerencia);
        } finally {
            almacen.descartar(preparada);
        }
    }

    /** La sugerencia se guarda con su miniatura (la ficha la ensena sin volver a Open Library). */
    private CandidatoDatosDTO conMiniatura(CandidatoDatosDTO c) {
        if (c.getPortadaId() == null) return c;
        byte[] mini = openLibrary.miniatura(c.getPortadaId());
        CandidatoDatosDTO r = json.convertValue(c, CandidatoDatosDTO.class);
        if (mini == null) r.setPortadaId(null);
        else r.setPortadaMiniatura("data:image/jpeg;base64," + java.util.Base64.getEncoder().encodeToString(mini));
        return r;
    }

    /** En una transaccion: los huecos que quedan, el cambio con su antes. null si el libro ya no esta. */
    private Guardado guardar(Plan p, UUID loteId, String origen, boolean conPortada) {
        Ejemplar e = ejemplares.conObraYArchivo(List.of(p.ejemplarId())).stream().findFirst().orElse(null);
        if (e == null || !Objects.equals(e.getUsuarioId(), p.usuarioId())) return null;
        Obra o = bloquear(e.getObra());
        boolean portada = conPortada && portadaAutomatica(e);
        Map<String, Object> antes = new LinkedHashMap<>();
        Map<String, Object> despues = new LinkedHashMap<>();
        Map<String, Object> rellenar = p.rellenar() == null ? Map.of() : p.rellenar();
        /* Los huecos se miran ANTES de escribir nada (si no, poner la saga taparia el hueco de su numero). */
        List<String> huecos = rellenar.keySet().stream().filter(k -> esHueco(o, k)).toList();
        /* 0.7.3: el total es de UNA saga: solo si el libro queda en esa (nadie le cambio la saga entretanto). */
        String sagaFinal = huecos.contains(SAGA) && rellenar.get(SAGA) != null ? rellenar.get(SAGA).toString() : o.getSaga();
        boolean totalSirve = p.sagaNombre() == null || mismaSaga(sagaFinal, p.sagaNombre());
        for (Map.Entry<String, Object> c : rellenar.entrySet()) {
            if (c.getKey().equals(TOTAL_SAGA) && (!totalSirve || sagaFinal == null)) continue;
            if (huecos.contains(c.getKey()) && c.getValue() != null) {
                antes.put(c.getKey(), valor(o, c.getKey()));
                poner(o, c.getKey(), json.valueToTree(c.getValue()));
                despues.put(c.getKey(), valor(o, c.getKey()));
            }
        }
        if (despues.isEmpty() && !portada) {
            repo.marcarRevisada(o.getId());
            return new Guardado(null, 0);
        }
        boolean deFuera = despues.keySet().stream()
                .anyMatch(k -> !k.equals(SAGA) && !k.equals(NUMERO_SAGA) && !k.equals(TOTAL_SAGA)) || portada;
        antes.put(FUENTE, o.getFuenteMetadatos().name());
        if (deFuera && o.getFuenteMetadatos() != FuenteMetadatos.MANUAL) o.setFuenteMetadatos(FuenteMetadatos.OPEN_LIBRARY);
        despues.put(FUENTE, o.getFuenteMetadatos().name());
        if (portada) o.setPortadaPropia(true);
        o.setDatosPendientes(false);
        obras.save(o);
        UUID cambio = repo.guardarCambio(loteId, origen, e.getUsuarioId(), e.getId(), o.getId(), antes, despues, portada);
        eventos.publishEvent(new EntityChangeEvent("Ejemplar", e.getId().toString(), EntityChangeEvent.Accion.ACTUALIZAR,
                e.getUsuarioId(), "Datos completados solos (" + origen.toLowerCase() + "): "
                + String.join(", ", despues.keySet().stream().filter(k -> !k.equals(FUENTE)).toList())
                + (portada ? " y portada" : "")));
        return new Guardado(cambio, despues.size() - 1);
    }

    private Path preparar(UUID obraId, byte[] jpeg) {
        if (jpeg == null) return null;
        try {
            almacen.exigirDisponible();
            return almacen.prepararPortadaDeObra(obraId, jpeg);
        } catch (IOException | RuntimeException ex) {
            log.warn("No se pudo preparar la portada de la obra {}: {}", obraId, ex.getMessage());
            return null;
        }
    }

    /** Con la base ya confirmada. Si el disco falla, la portada propia se deshace (los datos quedan). */
    private boolean colocar(Path preparada, UUID obraId, UUID cambioId) {
        try {
            almacen.colocarPortadaDeObra(preparada, obraId);
            repo.marcaDePortada(cambioId, Files.getLastModifiedTime(almacen.portadaDeObra(obraId)).toMillis());
            return true;
        } catch (IOException ex) {
            log.error("No se pudo poner la portada de la obra {}: {}", obraId, ex.getMessage(), ex);
            tx.executeWithoutResult(s -> obras.findById(obraId).ifPresent(o -> {
                o.setPortadaPropia(false);
                obras.save(o);
            }));
            return false;
        }
    }

    /**
     * Revision 0.7.2: relee la obra con bloqueo de fila (SELECT ... FOR UPDATE) dentro de la transaccion. Asi un
     * guardado de la ficha a la vez no se pierde: o termina antes (y aqui se lee ya con su cambio) o espera a que
     * esta transaccion acabe. Sin EntityManager (pruebas unitarias sin JPA) se usa tal cual.
     */
    Obra bloquear(Obra o) {
        if (em != null && o != null && em.contains(o)) em.refresh(o, jakarta.persistence.LockModeType.PESSIMISTIC_WRITE);
        return o;
    }

    // ------------------------------------------------------------------ deshacer

    /**
     * Devuelve cada campo a su antes SI sigue con el valor que puso el cambio (lo que el usuario cambio despues se
     * queda). La portada se quita solo si sigue siendo la que se puso (misma marca de tiempo del fichero).
     *
     * @return campos devueltos (y 1 mas si se quito la portada)
     */
    public int deshacer(DatosAutomaticosRepository.Cambio c) {
        if (c.deshecho()) return 0;
        Integer n = tx.execute(s -> {
            Obra o = obras.findById(c.obraId()).map(this::bloquear).orElse(null);
            if (o == null) return 0;
            int devueltos = 0;
            boolean todos = true;
            for (Iterator<Map.Entry<String, JsonNode>> it = c.despues().fields(); it.hasNext(); ) {
                Map.Entry<String, JsonNode> campo = it.next();
                if (campo.getKey().equals(FUENTE)) continue;
                if (igual(json.valueToTree(valor(o, campo.getKey())), campo.getValue())) {
                    poner(o, campo.getKey(), c.antes().get(campo.getKey()));
                    devueltos++;
                } else {
                    todos = false;
                }
            }
            /* Revision 0.7.2: la fuente vuelve a su antes solo si sigue siendo la que puso el cambio. Si el usuario
               edito despues (MANUAL), se queda: si no, la tarea de metadatos podria volver a pisar su titulo. */
            if (todos && c.antes().hasNonNull(FUENTE) && c.despues().hasNonNull(FUENTE)
                    && o.getFuenteMetadatos() != null
                    && o.getFuenteMetadatos().name().equals(c.despues().get(FUENTE).asText())) {
                o.setFuenteMetadatos(FuenteMetadatos.valueOf(c.antes().get(FUENTE).asText()));
            }
            if (c.portada() && o.isPortadaPropia() && portadaSigue(o.getId(), c.portadaMarca())) {
                o.setPortadaPropia(false);
                devueltos++;
                UUID obra = o.getId();
                LibroServiceImpl.despuesDelCommit(() -> almacen.borrarPortadaDeObra(obra));
            }
            obras.save(o);
            repo.marcarDeshecho(c.id());
            return devueltos;
        });
        return n == null ? 0 : n;
    }

    private boolean portadaSigue(UUID obraId, Long marca) {
        try {
            Path f = almacen.portadaDeObra(obraId);
            return marca != null && Files.exists(f) && Files.getLastModifiedTime(f).toMillis() == marca;
        } catch (IOException e) {
            return false;
        }
    }

    // ------------------------------------------------------------------ campos

    private static boolean esHueco(Obra o, String campo) {
        return switch (campo) {
            case ANIO -> o.getAnio() == null;
            case EDITORIAL -> vacio(o.getEditorial());
            case ISBN -> vacio(o.getIsbn());
            case SINOPSIS -> vacio(o.getSinopsis());
            case GENEROS -> vacia(o.getGeneros());
            case AUTORES -> vacia(o.getAutores());
            case SUBTITULO -> vacio(o.getSubtitulo());
            case SAGA -> o.getSaga() == null;
            case NUMERO_SAGA -> o.getNumeroSaga() == null && o.getSaga() == null;
            case TOTAL_SAGA -> o.getTotalSaga() == null;
            default -> false;
        };
    }

    private static Object valor(Obra o, String campo) {
        return switch (campo) {
            case ANIO -> o.getAnio();
            case EDITORIAL -> o.getEditorial();
            case ISBN -> o.getIsbn();
            case SINOPSIS -> o.getSinopsis();
            case GENEROS -> new ArrayList<>(o.getGeneros());
            case AUTORES -> new ArrayList<>(o.getAutores());
            case SUBTITULO -> o.getSubtitulo();
            case SAGA -> o.getSaga();
            case NUMERO_SAGA -> o.getNumeroSaga();
            case TOTAL_SAGA -> o.getTotalSaga();
            default -> null;
        };
    }

    /** Pone un valor que llega en JSON (del plan o del «antes» al deshacer). null o ausente = vacio. */
    private static void poner(Obra o, String campo, JsonNode v) {
        boolean nulo = v == null || v.isNull();
        switch (campo) {
            case ANIO -> o.setAnio(nulo ? null : v.asInt());
            case EDITORIAL -> o.setEditorial(nulo ? null : recortar(v.asText(), 300));
            case ISBN -> o.setIsbn(nulo ? null : recortar(v.asText(), 20));
            case SINOPSIS -> o.setSinopsis(nulo ? null : v.asText());
            case GENEROS -> o.setGeneros(nulo ? new ArrayList<>() : ClasificadorDeMaterias.normalizarGeneros(lista(v)));
            case AUTORES -> o.setAutores(nulo ? new ArrayList<>() : lista(v));
            case SUBTITULO -> o.setSubtitulo(nulo ? null : recortar(v.asText(), 500));
            case SAGA -> o.setSaga(nulo ? null : recortar(v.asText(), 300));
            case NUMERO_SAGA -> o.setNumeroSaga(nulo ? null : new BigDecimal(v.asText()).setScale(2, RoundingMode.DOWN));
            case TOTAL_SAGA -> o.setTotalSaga(nulo ? null : v.asInt());
            default -> log.warn("Campo desconocido en un plan de datos: {}", campo);
        }
    }

    private static List<String> lista(JsonNode v) {
        List<String> r = new ArrayList<>();
        if (v != null && v.isArray()) v.forEach(x -> r.add(x.asText()));
        return r;
    }

    /** Igualdad de JSON con los numeros por valor (2 == 2.00). */
    static boolean igual(JsonNode a, JsonNode b) {
        boolean an = a == null || a.isNull();
        boolean bn = b == null || b.isNull();
        if (an || bn) return an == bn;
        if (a.isNumber() && b.isNumber()) return a.decimalValue().compareTo(b.decimalValue()) == 0;
        return a.equals(b);
    }

    private static boolean vacio(String s) {
        return s == null || s.isBlank();
    }

    private static boolean vacia(List<String> l) {
        return l == null || l.isEmpty();
    }

    private static String recortar(String s, int max) {
        return s.length() <= max ? s : s.substring(0, max);
    }

    /** Los libros de un usuario, para deducir sagas por grupos ({@link DetectorDeSagas#agrupar}). */
    public List<DetectorDeSagas.Libro> librosParaAgrupar(Long usuarioId) {
        List<UUID> ids = repo.librosDe(List.of(usuarioId));
        if (ids.isEmpty()) return List.of();
        return ejemplares.conObraYArchivo(ids).stream()
                .map(x -> new DetectorDeSagas.Libro(x.getId(), x.getObra().getTitulo(), x.getObra().getAutores()))
                .toList();
    }

    /** Para el lote: el ejemplar con su obra y archivo, si sigue siendo de ese usuario. */
    public Optional<Ejemplar> cargar(UUID ejemplarId) {
        return ejemplares.conObraYArchivo(List.of(ejemplarId)).stream().findFirst();
    }
}
