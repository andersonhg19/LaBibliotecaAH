package com.bibliotecaah.biblioteca.service.impl;

import com.bibliotecaah.biblioteca.entity.Ejemplar;
import com.bibliotecaah.biblioteca.exception.ValidationException;
import com.bibliotecaah.biblioteca.repository.DatosAutomaticosRepository;
import com.bibliotecaah.biblioteca.util.DetectorDeSagas;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * (0.7.2) Completa SOLO los libros recien subidos (obra con datos_pendientes): cuando el taller ya los convirtio y
 * sus metadatos del archivo estan aplicados, busca lo que falta (saga del titulo, Open Library) y rellena huecos con
 * confianza ALTA; con MEDIA deja una sugerencia en la ficha. Los libros de antes de la 0.7.2 no tienen la marca: a
 * esos solo los toca el lote del admin, con ensayo.
 *
 * Si el usuario apago «Completar datos de los libros nuevos» (bah_lib_ajuste), se quita la marca sin buscar nada.
 * Open Library caido: se para la vuelta y el libro sigue pendiente (se reintenta en la siguiente, como mucho una
 * consulta por minuto mientras siga caido). Unos pocos libros por vuelta: subir 50 libros no dispara 50 busquedas
 * de golpe (el turno de OpenLibraryAutomatico, ademas, deja ~1 peticion por segundo).
 */
@Slf4j
@Component
public class TareaCompletarDatos {

    private final DatosAutomaticosRepository repo;
    private final CompletadorDeDatos completador;
    private final boolean habilitada;
    private final int porVuelta;

    public TareaCompletarDatos(DatosAutomaticosRepository repo, CompletadorDeDatos completador,
                               @Value("${biblioteca.datos-auto.habilitado:true}") boolean habilitada,
                               @Value("${biblioteca.datos-auto.por-vuelta:5}") int porVuelta) {
        this.repo = repo;
        this.completador = completador;
        this.habilitada = habilitada;
        this.porVuelta = porVuelta;
    }

    @Scheduled(fixedDelayString = "${biblioteca.tareas.completar-datos-ms:60000}", initialDelay = 30000)
    public void revisar() {
        if (!habilitada) return;
        for (UUID id : repo.pendientes(porVuelta)) {
            if (!uno(id)) return;
        }
    }

    /** false = Open Library no responde: parar la vuelta. */
    boolean uno(UUID ejemplarId) {
        Ejemplar e = completador.cargar(ejemplarId).orElse(null);
        if (e == null) return true;
        UUID obra = e.getObra().getId();
        if (!repo.completarDatos(e.getUsuarioId())) {
            repo.marcarRevisada(obra);
            return true;
        }
        try {
            Map<UUID, DetectorDeSagas.Saga> grupo = DetectorDeSagas.agrupar(completador.librosParaAgrupar(e.getUsuarioId()));
            /* 0.7.3: con la coherencia, una saga del titulo o de Open Library tambien recibe su total de Wikidata. */
            CompletadorDeDatos.Plan plan = completador.coherencia(List.of(completador.planear(e, grupo))).get(0);
            CompletadorDeDatos.Hecho h = completador.aplicar(plan, null, "SUBIDA");
            repo.marcarRevisada(obra);
            log.info("Libro {} del usuario {} completado al subir: {} dato(s){}{}", ejemplarId, e.getUsuarioId(),
                    h.campos(), h.portada() ? " y portada" : "", h.sugerencia() ? "; queda una sugerencia" : "");
            return true;
        } catch (ValidationException ex) {
            log.warn("Open Library no responde; el libro {} se completara en la siguiente vuelta: {}", ejemplarId,
                    ex.getMessage());
            return false;
        } catch (RuntimeException ex) {
            log.error("No se pudo completar el libro {}: {}", ejemplarId, ex.getMessage(), ex);
            repo.marcarRevisada(obra);
            return true;
        }
    }
}
