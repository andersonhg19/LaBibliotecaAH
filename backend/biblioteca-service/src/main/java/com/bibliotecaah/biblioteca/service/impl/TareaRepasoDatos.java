package com.bibliotecaah.biblioteca.service.impl;

import com.bibliotecaah.biblioteca.client.WikidataClient;
import com.bibliotecaah.biblioteca.entity.Ejemplar;
import com.bibliotecaah.biblioteca.exception.ValidationException;
import com.bibliotecaah.biblioteca.repository.DatosAutomaticosRepository;
import com.bibliotecaah.biblioteca.util.DetectorDeSagas;
import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * (0.7.4) Repaso de datos en horas sin uso: los libros que YA estaban y a los que les falta algo (ISBN, saga, total
 * de la saga, año, sinopsis, editorial, generos, autores o una portada automatica) se completan poco a poco, con el
 * MISMO {@link CompletadorDeDatos} y las mismas reglas que al subir (ALTA rellena solo huecos; MEDIA deja una
 * sugerencia; lo escrito, a mano o del archivo, nunca se pisa).
 *
 * <p>Solo corre si se cumple todo:</p>
 * <ul>
 *   <li>el usuario esta en {@code biblioteca.datos-auto.repaso-usuarios} (DATOS_REPASO_USUARIOS; vacio = apagado) y
 *       tiene encendido «Completar datos solos» (bah_lib_ajuste);</li>
 *   <li>la hora (America/Bogota) esta dentro de la ventana (DATOS_REPASO_VENTANA, 01:00-06:00 por defecto);</li>
 *   <li>nadie uso la app en los ultimos minutos (DATOS_REPASO_SIN_USO_MINUTOS, 30): ni latidos de lectura o escucha,
 *       ni progreso, ni eventos del reproductor ({@link DatosAutomaticosRepository#enUsoReciente}); se vuelve a mirar
 *       antes de cada libro.</li>
 * </ul>
 *
 * <p>Ciclos: pocos libros por vuelta (DATOS_REPASO_POR_VUELTA, 3), una vuelta cada 10 min, y cada obra se repasa
 * como mucho una vez cada DATOS_REPASO_DIAS (30), haya encontrado algo o no (bah_lib_obra.datos_repasados_en, V14).
 * Los turnos de Open Library (~1/s) y Wikidata (una cada 6,5 s sin contacto) son los de siempre. Si Open Library o
 * Wikidata no responden, el libro NO se marca y la vuelta para: se reintenta en la siguiente.</p>
 *
 * <p>Ademas de las reglas de siempre: un campo (o la portada) que un cambio automatico ya puso alguna vez y hoy esta
 * vacio no se vuelve a poner (alguien lo vacio a mano o lo deshizo); y la sugerencia solo se deja en el primer repaso
 * de cada libro (si el usuario la descarto, no vuelve cada mes). Los cambios quedan en bah_lib_cambio_datos con origen
 * REPASO y en un lote APLICADO por noche: {@code ops/completar-biblioteca.sh deshacer <lote>} los devuelve.</p>
 *
 * <p>Corre en su propio hilo: una vuelta puede tardar minutos (Wikidata) y no debe frenar las demas tareas.</p>
 */
@Slf4j
@Component
public class TareaRepasoDatos {

    static final String ORIGEN = "REPASO";
    static final ZoneId ZONA = ZoneId.of("America/Bogota");
    /** Quien «pide» el lote del repaso: nadie (el sistema). */
    static final long SISTEMA = 0L;

    /** Lo que hizo una vuelta: por que paro (o "hecho") y cuantos libros quedaron repasados. */
    public record Vuelta(String motivo, int repasados) { }

    private final DatosAutomaticosRepository repo;
    private final CompletadorDeDatos completador;
    private final WikidataClient wikidata;
    private final boolean habilitada;
    private final List<Long> usuarios;
    private final LocalTime desde;
    private final LocalTime hasta;
    private final int sinUsoMinutos;
    private final int porVuelta;
    private final int dias;
    private final Clock reloj;
    private final AtomicBoolean enMarcha = new AtomicBoolean(false);
    private final ExecutorService hilo = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "repaso-de-datos");
        t.setDaemon(true);
        return t;
    });

    @Autowired
    public TareaRepasoDatos(DatosAutomaticosRepository repo, CompletadorDeDatos completador, WikidataClient wikidata,
                            @Value("${biblioteca.datos-auto.habilitado:true}") boolean habilitada,
                            @Value("${biblioteca.datos-auto.repaso-usuarios:}") String usuarios,
                            @Value("${biblioteca.datos-auto.repaso-ventana:01:00-06:00}") String ventana,
                            @Value("${biblioteca.datos-auto.repaso-sin-uso-minutos:30}") int sinUsoMinutos,
                            @Value("${biblioteca.datos-auto.repaso-por-vuelta:3}") int porVuelta,
                            @Value("${biblioteca.datos-auto.repaso-dias:30}") int dias) {
        this(repo, completador, wikidata, habilitada, usuarios, ventana, sinUsoMinutos, porVuelta, dias, Clock.system(ZONA));
    }

    /** Con un reloj fijo (pruebas). */
    public TareaRepasoDatos(DatosAutomaticosRepository repo, CompletadorDeDatos completador, WikidataClient wikidata,
                            boolean habilitada, String usuarios, String ventana, int sinUsoMinutos, int porVuelta,
                            int dias, Clock reloj) {
        this.repo = repo;
        this.completador = completador;
        this.wikidata = wikidata;
        this.habilitada = habilitada;
        this.usuarios = usuarios(usuarios);
        LocalTime[] v = ventana(ventana);
        this.desde = v[0];
        this.hasta = v[1];
        this.sinUsoMinutos = Math.max(0, sinUsoMinutos);
        this.porVuelta = Math.max(0, porVuelta);
        this.dias = Math.max(1, dias);
        this.reloj = reloj;
        if (habilitada && !this.usuarios.isEmpty()) {
            log.info("Repaso de datos encendido para los usuarios {}: de {} a {} ({}), tras {} min sin uso, {} libros por "
                    + "vuelta, cada libro como mucho una vez cada {} dias", this.usuarios, desde, hasta, ZONA,
                    this.sinUsoMinutos, this.porVuelta, this.dias);
        }
    }

    @PreDestroy
    void parar() {
        hilo.shutdownNow();
    }

    @Scheduled(fixedDelayString = "${biblioteca.tareas.repaso-datos-ms:600000}", initialDelay = 120000)
    public void revisar() {
        if (!habilitada || usuarios.isEmpty() || !enMarcha.compareAndSet(false, true)) return;
        hilo.execute(() -> {
            try {
                vuelta();
            } catch (RuntimeException ex) {
                log.error("El repaso de datos fallo: {}", ex.getMessage(), ex);
            } finally {
                enMarcha.set(false);
            }
        });
    }

    /** Una vuelta, en el hilo que llama (las pruebas la llaman directamente). */
    public Vuelta vuelta() {
        if (!habilitada || usuarios.isEmpty()) return new Vuelta("apagado", 0);
        if (!enVentana()) return new Vuelta("fuera de la ventana", 0);
        List<Long> activos = usuarios.stream().filter(repo::completarDatos).toList();
        if (activos.isEmpty()) return new Vuelta("ajuste apagado", 0);
        if (repo.enUsoReciente(sinUsoMinutos)) return new Vuelta("en uso", 0);
        List<UUID> libros = repo.paraRepasar(activos, dias, porVuelta);
        if (libros.isEmpty()) return new Vuelta("nada pendiente", 0);

        Map<Long, Map<UUID, DetectorDeSagas.Saga>> grupos = new HashMap<>();
        int repasados = 0;
        for (int i = 0; i < libros.size(); i++) {
            /* Entre libro y libro: si alguien empezo a leer o se acabo la ventana, se deja para despues. */
            if (i > 0 && !enVentana()) return new Vuelta("fuera de la ventana", repasados);
            if (i > 0 && repo.enUsoReciente(sinUsoMinutos)) return new Vuelta("en uso", repasados);
            Boolean r = uno(libros.get(i), grupos, activos);
            if (r == null) return new Vuelta("una fuente no responde", repasados);
            if (r) repasados++;
        }
        return new Vuelta("hecho", repasados);
    }

    /** true = repasado; false = ya no estaba; null = una fuente no responde (parar la vuelta, sin marcar). */
    private Boolean uno(UUID ejemplarId, Map<Long, Map<UUID, DetectorDeSagas.Saga>> grupos, List<Long> activos) {
        Ejemplar e = completador.cargar(ejemplarId).orElse(null);
        if (e == null) return false;
        UUID obra = e.getObra().getId();
        long fallosAntes = wikidata.fallos();
        try {
            Map<UUID, DetectorDeSagas.Saga> grupo = grupos.computeIfAbsent(e.getUsuarioId(),
                    u -> DetectorDeSagas.agrupar(completador.librosParaAgrupar(u)));
            CompletadorDeDatos.Plan plan = completador.coherencia(List.of(completador.planear(e, grupo))).get(0);
            if (wikidata.fallos() > fallosAntes) {
                log.warn("Wikidata no responde; el libro {} se repasara en otra vuelta", ejemplarId);
                return null;
            }
            plan = plan.sin(repo.camposYaCompletados(obra), repo.yaRepasada(obra));
            CompletadorDeDatos.Hecho h = new CompletadorDeDatos.Hecho(0, false, false);
            if (plan.tieneAlgo()) {
                UUID lote = loteDeEstaNoche(activos);
                h = completador.aplicar(plan, lote, ORIGEN);
                apuntar(lote, h);
            }
            repo.marcarRepasada(obra);
            log.info("Repaso: libro {} del usuario {}: {} dato(s){}{}", ejemplarId, e.getUsuarioId(), h.campos(),
                    h.portada() ? " y portada" : "", h.sugerencia() ? "; queda una sugerencia" : "");
            return true;
        } catch (ValidationException ex) {
            log.warn("Open Library no responde; el libro {} se repasara en otra vuelta: {}", ejemplarId, ex.getMessage());
            return null;
        } catch (RuntimeException ex) {
            log.error("No se pudo repasar el libro {}: {}", ejemplarId, ex.getMessage(), ex);
            repo.marcarRepasada(obra);
            return true;
        }
    }

    // ------------------------------------------------------------------ lote de la noche

    /** Un lote APLICADO por noche (la fecha en que empezo la ventana), para ver y deshacer lo del repaso. */
    private UUID loteDeEstaNoche(List<Long> activos) {
        String noche = noche();
        return repo.loteDeRepaso(noche).orElseGet(() -> {
            UUID id = UUID.randomUUID();
            repo.crearLote(id, SISTEMA, activos, "APLICADO");
            Map<String, Object> informe = new LinkedHashMap<>();
            informe.put("origen", ORIGEN);
            informe.put("noche", noche);
            informe.put("ventana", desde + "-" + hasta);
            repo.cerrarLote(id, "APLICADO", informe, null);
            log.info("Repaso de datos: lote {} para la noche del {}", id, noche);
            return id;
        });
    }

    /** total = libros del lote con algo que hacer; hechos = a los que se les cambio algo. */
    private void apuntar(UUID lote, CompletadorDeDatos.Hecho h) {
        repo.lote(lote).ifPresent(l -> repo.avanceLote(lote, l.estado(), l.total() + 1,
                l.hechos() + (h.campos() > 0 || h.portada() || h.sugerencia() ? 1 : 0)));
    }

    String noche() {
        return LocalDateTime.now(reloj.withZone(ZONA)).minusHours(desde.getHour()).minusMinutes(desde.getMinute())
                .toLocalDate().toString();
    }

    // ------------------------------------------------------------------ configuracion

    boolean enVentana() {
        LocalTime t = LocalTime.now(reloj.withZone(ZONA));
        if (desde.equals(hasta)) return true;
        if (desde.isBefore(hasta)) return !t.isBefore(desde) && t.isBefore(hasta);
        return !t.isBefore(desde) || t.isBefore(hasta);
    }

    /** "1, 5" → [1, 5]. Lo que no es un numero se ignora (con aviso): nunca se repasa a quien no se nombro. */
    static List<Long> usuarios(String lista) {
        LinkedHashSet<Long> r = new LinkedHashSet<>();
        if (lista == null) return List.of();
        for (String s : lista.split(",")) {
            String t = s.trim();
            if (t.isEmpty()) continue;
            try {
                r.add(Long.parseLong(t));
            } catch (NumberFormatException ex) {
                log.warn("DATOS_REPASO_USUARIOS: «{}» no es un id de usuario; se ignora", t);
            }
        }
        return List.copyOf(new ArrayList<>(r));
    }

    /** "01:00-06:00" → [01:00, 06:00]. Si cruza la medianoche («22:00-06:00») tambien vale; iguales = todo el dia. */
    static LocalTime[] ventana(String v) {
        String[] p = v == null ? new String[0] : v.trim().split("\\s*-\\s*");
        if (p.length != 2) throw new IllegalArgumentException("DATOS_REPASO_VENTANA debe ser «HH:mm-HH:mm»: " + v);
        return new LocalTime[]{LocalTime.parse(p[0].length() == 4 ? "0" + p[0] : p[0]),
                LocalTime.parse(p[1].length() == 4 ? "0" + p[1] : p[1])};
    }
}
