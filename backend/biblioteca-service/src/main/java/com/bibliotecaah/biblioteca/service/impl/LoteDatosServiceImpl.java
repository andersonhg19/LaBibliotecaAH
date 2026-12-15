package com.bibliotecaah.biblioteca.service.impl;

import com.bibliotecaah.biblioteca.dto.input.AplicarLoteDTO;
import com.bibliotecaah.biblioteca.dto.input.EnsayoDatosDTO;
import com.bibliotecaah.biblioteca.dto.output.LoteDatosDTO;
import com.bibliotecaah.biblioteca.entity.Ejemplar;
import com.bibliotecaah.biblioteca.enums.Message;
import com.bibliotecaah.biblioteca.exception.ValidationException;
import com.bibliotecaah.biblioteca.repository.DatosAutomaticosRepository;
import com.bibliotecaah.biblioteca.service.LoteDatosService;
import com.bibliotecaah.biblioteca.service.impl.CompletadorDeDatos.Plan;
import com.bibliotecaah.biblioteca.util.CodigoError;
import com.bibliotecaah.biblioteca.util.CoincidenciaDeLibro;
import com.bibliotecaah.biblioteca.util.DetectorDeSagas;
import com.bibliotecaah.biblioteca.util.SecurityUtils;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * (0.7.2) Ver {@link LoteDatosService}. El ensayo guarda en el lote los PLANES de cada libro (lo que se rellenaria,
 * portada y sugerencia); aplicar usa esos mismos planes (no vuelve a decidir) y cada cambio queda en
 * bah_lib_cambio_datos con su antes, para deshacer el lote entero.
 *
 * Los usuarios siempre son explicitos (nunca «todos»). Si Open Library deja de responder a mitad del ensayo, ese
 * libro queda con su error en el informe; tras {@value #FALLOS_SEGUIDOS} fallos seguidos el ensayo se corta (ERROR).
 */
@Slf4j
@Service
public class LoteDatosServiceImpl implements LoteDatosService {

    static final int FALLOS_SEGUIDOS = 5;
    static final String ENSAYANDO = "ENSAYANDO";
    static final String ENSAYO = "ENSAYO";
    static final String APLICANDO = "APLICANDO";
    static final String APLICADO = "APLICADO";
    static final String DESHECHO = "DESHECHO";
    static final String ERROR = "ERROR";

    private final DatosAutomaticosRepository repo;
    private final CompletadorDeDatos completador;
    private final ObjectMapper json;
    private final ExecutorService hilo = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "completar-biblioteca");
        t.setDaemon(true);
        return t;
    });
    private final AtomicBoolean enMarcha = new AtomicBoolean(false);

    public LoteDatosServiceImpl(DatosAutomaticosRepository repo, CompletadorDeDatos completador, ObjectMapper json) {
        this.repo = repo;
        this.completador = completador;
        this.json = json;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void alArrancar() {
        int n = repo.cerrarInterrumpidos();
        if (n > 0) log.warn("{} lote(s) de «completar biblioteca» quedaron a medias al reiniciar: pasan a ERROR", n);
    }

    @PreDestroy
    void parar() {
        hilo.shutdownNow();
    }

    // ------------------------------------------------------------------ ensayo

    @Override
    public LoteDatosDTO ensayar(EnsayoDatosDTO dto) {
        Long yo = SecurityUtils.usuarioActual();
        List<Long> usuarios = new ArrayList<>(new LinkedHashSet<>(dto.getUsuarios()));
        Set<UUID> soloEstos = dto.getEjemplares() == null ? Set.of() : new HashSet<>(dto.getEjemplares());
        tomarTurno();
        UUID id = UUID.randomUUID();
        repo.crearLote(id, yo, usuarios, ENSAYANDO);
        log.info("Usuario {} pide el ensayo {} de «completar biblioteca» para los usuarios {}{}", yo, id, usuarios,
                soloEstos.isEmpty() ? "" : " (" + soloEstos.size() + " libros)");
        enSegundoPlano(id, () -> ensayo(id, usuarios, soloEstos));
        return lote(id);
    }

    private void ensayo(UUID id, List<Long> usuarios, Set<UUID> soloEstos) {
        List<UUID> libros = repo.librosDe(usuarios).stream()
                .filter(x -> soloEstos.isEmpty() || soloEstos.contains(x)).toList();
        Map<Long, Map<UUID, DetectorDeSagas.Saga>> grupos = new HashMap<>();
        for (Long u : usuarios) grupos.put(u, DetectorDeSagas.agrupar(completador.librosParaAgrupar(u)));
        List<Plan> planes = new ArrayList<>();
        int fallos = 0;
        for (int i = 0; i < libros.size(); i++) {
            Ejemplar e = completador.cargar(libros.get(i)).orElse(null);
            if (e != null) {
                Plan p = planUno(e, grupos.get(e.getUsuarioId()));
                fallos = p.error() == null ? 0 : fallos + 1;
                planes.add(p);
                if (fallos >= FALLOS_SEGUIDOS) {
                    repo.cerrarLote(id, ERROR, informe(usuarios, planes), "Open Library dejó de responder: "
                            + FALLOS_SEGUIDOS + " libros seguidos sin respuesta. Vuelve a lanzar el ensayo más tarde.");
                    return;
                }
            }
            repo.avanceLote(id, ENSAYANDO, libros.size(), i + 1);
        }
        /* 0.7.3: que ninguna saga quede a medias entre libros del mismo usuario (Wikidata, nunca lanza). */
        planes = completador.coherencia(planes);
        repo.cerrarLote(id, ENSAYO, informe(usuarios, planes), null);
        log.info("Ensayo {} listo: {} libros revisados, {} con algo que hacer", id, planes.size(),
                planes.stream().filter(Plan::tieneAlgo).count());
    }

    private Plan planUno(Ejemplar e, Map<UUID, DetectorDeSagas.Saga> grupo) {
        try {
            return completador.planear(e, grupo);
        } catch (ValidationException ex) {
            return Plan.vacio(e).conError("Open Library no respondió");
        }
    }

    /** El informe: resumen, los libros con algo que contar (cambios, sugerencia, avisos o error) y duplicados. */
    private ObjectNode informe(List<Long> usuarios, List<Plan> planes) {
        ObjectNode r = json.createObjectNode();
        r.set("usuarios", json.valueToTree(usuarios));
        ObjectNode resumen = r.putObject("resumen");
        resumen.put("libros", planes.size());
        resumen.put("conDatos", planes.stream().filter(p -> p.rellenar() != null && !p.rellenar().isEmpty()).count());
        resumen.put("portadas", planes.stream().filter(p -> p.portadaId() != null).count());
        resumen.put("sugerencias", planes.stream().filter(p -> p.sugerencia() != null).count());
        resumen.put("errores", planes.stream().filter(p -> p.error() != null).count());
        resumen.put("sinNada", planes.stream().filter(p -> !p.tieneAlgo() && p.error() == null).count());
        /* 0.7.3: cuantas sagas pondria el lote, por su fuente (WIKIDATA, OPEN_LIBRARY, TITULO). */
        ObjectNode sagas = resumen.putObject("sagas");
        for (Plan p : planes) {
            if (p.rellenar() != null && p.rellenar().containsKey("saga") && p.sagaFuente() != null) {
                sagas.put(p.sagaFuente(), sagas.path(p.sagaFuente()).asInt(0) + 1);
            }
        }
        ArrayNode libros = r.putArray("libros");
        for (Plan p : planes) {
            if (p.tieneAlgo() || p.error() != null || (p.avisos() != null && !p.avisos().isEmpty())) {
                libros.add(json.valueToTree(p));
            }
        }
        r.set("duplicados", duplicados(planes));
        return r;
    }

    /** Mismo titulo (sin subtitulo) y mismo primer autor, del mismo usuario: posibles repetidos (solo aviso). */
    private ArrayNode duplicados(List<Plan> planes) {
        Map<String, List<Plan>> grupos = new LinkedHashMap<>();
        for (Plan p : planes) {
            String autor = p.autores() == null || p.autores().isEmpty() ? "" : CoincidenciaDeLibro.normalizar(p.autores().get(0));
            String clave = p.usuarioId() + "|" + CoincidenciaDeLibro.normalizar(CoincidenciaDeLibro.sinSubtitulo(p.titulo()))
                    + "|" + autor;
            grupos.computeIfAbsent(clave, k -> new ArrayList<>()).add(p);
        }
        ArrayNode r = json.createArrayNode();
        for (List<Plan> g : grupos.values()) {
            if (g.size() < 2) continue;
            ObjectNode d = r.addObject();
            d.put("titulo", g.get(0).titulo());
            d.put("usuarioId", g.get(0).usuarioId());
            ArrayNode ids = d.putArray("ejemplares");
            g.forEach(p -> ids.add(p.ejemplarId().toString()));
        }
        return r;
    }

    // ------------------------------------------------------------------ aplicar

    @Override
    public LoteDatosDTO aplicar(AplicarLoteDTO dto) {
        Long yo = SecurityUtils.usuarioActual();
        DatosAutomaticosRepository.Lote l = existente(dto.getLote());
        exigirEstado(l, ENSAYO, "aplicar");
        Set<UUID> soloEstos = dto.getEjemplares() == null ? Set.of() : new HashSet<>(dto.getEjemplares());
        List<Plan> planes = planesDe(l.informe()).stream()
                .filter(p -> p.error() == null && p.tieneAlgo())
                .filter(p -> soloEstos.isEmpty() || soloEstos.contains(p.ejemplarId()))
                .toList();
        tomarTurno();
        repo.avanceLote(l.id(), APLICANDO, planes.size(), 0);
        log.info("Usuario {} aplica el lote {}: {} libros", yo, l.id(), planes.size());
        enSegundoPlano(l.id(), () -> aplicacion(l, planes));
        return lote(l.id());
    }

    private void aplicacion(DatosAutomaticosRepository.Lote l, List<Plan> planes) {
        int campos = 0;
        int portadas = 0;
        int sugerencias = 0;
        List<String> errores = new ArrayList<>();
        for (int i = 0; i < planes.size(); i++) {
            Plan p = planes.get(i);
            if (!l.usuarios().contains(p.usuarioId())) continue;
            try {
                CompletadorDeDatos.Hecho h = completador.aplicar(p, l.id(), "LOTE");
                campos += h.campos();
                portadas += h.portada() ? 1 : 0;
                sugerencias += h.sugerencia() ? 1 : 0;
            } catch (RuntimeException ex) {
                log.error("Lote {}: no se pudo aplicar el libro {}: {}", l.id(), p.ejemplarId(), ex.getMessage(), ex);
                errores.add(p.ejemplarId() + ": " + ex.getMessage());
            }
            repo.avanceLote(l.id(), APLICANDO, planes.size(), i + 1);
        }
        ObjectNode informe = l.informe() == null ? json.createObjectNode() : l.informe().deepCopy();
        ObjectNode aplicado = informe.putObject("aplicado");
        aplicado.put("libros", planes.size());
        aplicado.put("campos", campos);
        aplicado.put("portadas", portadas);
        aplicado.put("sugerencias", sugerencias);
        aplicado.set("errores", json.valueToTree(errores));
        repo.cerrarLote(l.id(), APLICADO, informe, errores.isEmpty() ? null : errores.size() + " libro(s) con error");
        log.info("Lote {} aplicado: {} datos, {} portadas, {} sugerencias, {} errores", l.id(), campos, portadas,
                sugerencias, errores.size());
    }

    private List<Plan> planesDe(JsonNode informe) {
        List<Plan> r = new ArrayList<>();
        if (informe == null || !informe.has("libros")) return r;
        for (JsonNode n : informe.get("libros")) {
            try {
                r.add(json.treeToValue(n, Plan.class));
            } catch (JsonProcessingException ex) {
                log.error("Plan ilegible en un lote: {}", ex.getOriginalMessage());
            }
        }
        return r;
    }

    // ------------------------------------------------------------------ deshacer

    @Override
    public LoteDatosDTO deshacer(UUID loteId) {
        Long yo = SecurityUtils.usuarioActual();
        DatosAutomaticosRepository.Lote l = existente(loteId);
        /* ERROR tambien: un lote cortado a mitad de aplicar (reinicio) tiene cambios registrados que deshacer. */
        if (!ERROR.equals(l.estado())) exigirEstado(l, APLICADO, "deshacer");
        int devueltos = 0;
        int cambios = 0;
        for (DatosAutomaticosRepository.Cambio c : repo.cambiosDeLote(loteId)) {
            devueltos += completador.deshacer(c);
            cambios++;
        }
        int sugerencias = repo.borrarSugerenciasDeLote(loteId);
        ObjectNode informe = l.informe() == null ? json.createObjectNode() : l.informe().deepCopy();
        ObjectNode deshecho = informe.putObject("deshecho");
        deshecho.put("cambios", cambios);
        deshecho.put("camposDevueltos", devueltos);
        deshecho.put("sugerenciasQuitadas", sugerencias);
        repo.cerrarLote(loteId, DESHECHO, informe, null);
        log.info("Usuario {} deshizo el lote {}: {} cambios, {} campos devueltos, {} sugerencias quitadas", yo, loteId,
                cambios, devueltos, sugerencias);
        return lote(loteId);
    }

    // ------------------------------------------------------------------ consulta y ayudas

    @Override
    public LoteDatosDTO lote(UUID loteId) {
        SecurityUtils.usuarioActual();
        DatosAutomaticosRepository.Lote l = existente(loteId);
        return LoteDatosDTO.builder().id(l.id()).estado(l.estado()).usuarios(l.usuarios()).total(l.total())
                .hechos(l.hechos()).informe(l.informe()).error(l.error()).creado(l.creado())
                .actualizado(l.actualizado()).build();
    }

    private DatosAutomaticosRepository.Lote existente(UUID id) {
        return repo.lote(id).orElseThrow(() ->
                new ValidationException(Message.Msj.loteDeDatosNoEncontrado, CodigoError.NO_ENCONTRADO));
    }

    private static void exigirEstado(DatosAutomaticosRepository.Lote l, String estado, String accion) {
        if (!estado.equals(l.estado())) {
            throw new ValidationException(Message.Msj.loteDeDatosEstado, CodigoError.DATO_INVALIDO, accion, l.estado());
        }
    }

    private void tomarTurno() {
        if (!enMarcha.compareAndSet(false, true)) {
            throw new ValidationException(Message.Msj.loteDeDatosEnCurso, CodigoError.DUPLICADO);
        }
    }

    private void enSegundoPlano(UUID id, Runnable trabajo) {
        hilo.execute(() -> {
            try {
                trabajo.run();
            } catch (RuntimeException ex) {
                log.error("El lote {} fallo: {}", id, ex.getMessage(), ex);
                repo.cerrarLote(id, ERROR, null, ex.getMessage());
            } finally {
                enMarcha.set(false);
            }
        });
    }
}
