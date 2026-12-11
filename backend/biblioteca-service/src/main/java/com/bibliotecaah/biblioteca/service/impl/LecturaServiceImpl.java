package com.bibliotecaah.biblioteca.service.impl;

import com.bibliotecaah.biblioteca.dto.input.LoteLibrosDTO;
import com.bibliotecaah.biblioteca.dto.output.EjemplarDTO;
import com.bibliotecaah.biblioteca.entity.Ejemplar;
import com.bibliotecaah.biblioteca.enums.EstadoLectura;
import com.bibliotecaah.biblioteca.enums.Message;
import com.bibliotecaah.biblioteca.enums.TipoEjemplar;
import com.bibliotecaah.biblioteca.event.EntityChangeEvent;
import com.bibliotecaah.biblioteca.repository.EjemplarCustomRepository;
import com.bibliotecaah.biblioteca.repository.EjemplarRepository;
import com.bibliotecaah.biblioteca.service.EstanteService;
import com.bibliotecaah.biblioteca.service.LecturaService;
import com.bibliotecaah.biblioteca.util.CodigoError;
import com.bibliotecaah.biblioteca.util.SecurityUtils;
import com.bibliotecaah.biblioteca.util.ValidationUtils;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * (0.5.4) Cambios de estado de varios libros a la vez y la red de seguridad de los terminados.
 *
 * LOTE: el mismo cambio para todos (lo que se acaba de subir, o lo elegido en el catalogo). Todo o nada: si un id
 * no es tuyo, 102 y no cambia ninguno. El estado pasa por {@link LibroServiceImpl#cambiarEstado} (las mismas
 * fechas y lecturas que el cambio de uno en uno) y solo a los libros; etiquetas y colecciones se anaden.
 *
 * TERMINADOS: terminar un libro lo marca leido en el momento (la web, por /libros/save), pero esa peticion puede
 * perderse (iOS suspende la pagina oculta justo al acabar, sin red...). Al abrir la app se pide esta revision: un
 * libro con el progreso al final ({@link #UMBRAL_TERMINADO} % o mas) guardado DESPUES del ultimo cambio de
 * estado pasa a LEIDO, con la fecha de fin del progreso (cuando se termino de verdad, no cuando se reviso). Lo que
 * se cambio a mano despues (releer: de LEIDO a LEYENDO) no se toca, y ABANDONADO tampoco.
 */
@Slf4j
@Service
public class LecturaServiceImpl implements LecturaService {

    /**
     * Desde que porcentaje un libro cuenta como terminado. En produccion, libros terminados de verdad quedaron
     * entre 98,98 % y 100 % (el porcentaje de la voz se estima por minutos de cada capitulo y no siempre llega a
     * 100); 98,5 deja margen sin dar por leido un libro a medio capitulo final.
     */
    public static final double UMBRAL_TERMINADO = 98.5;

    /** Las etiquetas de un libro (LibroSaveDTO): lo que pase de aqui al anadir en lote no se guarda. */
    static final int MAXIMO_ETIQUETAS = 50;

    private final EjemplarRepository ejemplares;
    private final EstanteService estantes;
    private final EnsambladorDeEjemplares ensamblador;
    private final ApplicationEventPublisher eventos;

    public LecturaServiceImpl(EjemplarRepository ejemplares, EstanteService estantes,
                              EnsambladorDeEjemplares ensamblador, ApplicationEventPublisher eventos) {
        this.ejemplares = ejemplares;
        this.estantes = estantes;
        this.ensamblador = ensamblador;
        this.eventos = eventos;
    }

    @Override
    @Transactional
    public List<EjemplarDTO> lote(LoteLibrosDTO dto) {
        Long yo = SecurityUtils.usuarioActual();
        List<String> etiquetas = LibroServiceImpl.limpiar(dto.getEtiquetas());
        List<UUID> colecciones = dto.getEstantes() == null ? List.of() : List.copyOf(new LinkedHashSet<>(dto.getEstantes()));
        ValidationUtils.exigir(dto.getEstado() != null || !etiquetas.isEmpty() || !colecciones.isEmpty(),
                Message.Msj.loteSinCambios, CodigoError.DATO_INVALIDO);

        List<UUID> ids = List.copyOf(new LinkedHashSet<>(dto.getIds()));
        Map<UUID, Ejemplar> porId = ejemplares.conObraYArchivo(ids).stream()
                .filter(e -> yo.equals(e.getUsuarioId()))
                .collect(Collectors.toMap(Ejemplar::getId, Function.identity()));
        /* Todo o nada: un id ajeno, retirado o inexistente no deja el lote a medias. */
        ValidationUtils.exigir(porId.size() == ids.size(), Message.Msj.libroNoEncontrado, CodigoError.NO_ENCONTRADO);

        List<Ejemplar> enOrden = ids.stream().map(porId::get).toList();
        for (Ejemplar e : enOrden) {
            if (dto.getEstado() != null && e.getTipo() == TipoEjemplar.LIBRO) {
                LibroServiceImpl.cambiarEstado(e, dto.getEstado());
            }
            if (!etiquetas.isEmpty()) e.setEtiquetas(anadir(e.getEtiquetas(), etiquetas));
        }
        ejemplares.saveAll(enOrden);
        for (UUID estante : colecciones) {
            for (Ejemplar e : enOrden) estantes.agregar(estante, e.getId());
        }
        enOrden.forEach(e -> cambio(e, "Lote: estado=" + dto.getEstado() + ", etiquetas=" + etiquetas.size()
                + ", colecciones=" + colecciones.size()));
        log.info("Usuario {}: lote de {} ejemplares (estado {}, {} etiquetas, {} colecciones)", yo, ids.size(),
                dto.getEstado(), etiquetas.size(), colecciones.size());
        return ensamblador.ensamblar(yo, enOrden);
    }

    /** Las de siempre y luego las nuevas, sin repetir (sin distinguir mayusculas) y con el tope de un libro. */
    static List<String> anadir(List<String> actuales, List<String> nuevas) {
        List<String> todas = new ArrayList<>(actuales == null ? List.of() : actuales);
        todas.addAll(nuevas);
        List<String> limpias = LibroServiceImpl.limpiar(todas);
        return limpias.size() > MAXIMO_ETIQUETAS ? new ArrayList<>(limpias.subList(0, MAXIMO_ETIQUETAS)) : limpias;
    }

    @Override
    @Transactional
    public List<EjemplarDTO> terminados() {
        Long yo = SecurityUtils.usuarioActual();
        List<EjemplarCustomRepository.Terminado> pendientes = ejemplares.terminadosSinMarcar(yo, UMBRAL_TERMINADO);
        if (pendientes.isEmpty()) return List.of();
        Map<UUID, Ejemplar> porId = ejemplares.conObraYArchivo(pendientes.stream()
                        .map(EjemplarCustomRepository.Terminado::id).toList()).stream()
                .collect(Collectors.toMap(Ejemplar::getId, Function.identity()));
        List<Ejemplar> marcados = new ArrayList<>();
        for (EjemplarCustomRepository.Terminado t : pendientes) {
            Ejemplar e = porId.get(t.id());
            if (e == null || e.getEstado() == EstadoLectura.LEIDO) continue;
            LibroServiceImpl.cambiarEstado(e, EstadoLectura.LEIDO);
            e.setFechaFin(t.alcanzado());
            marcados.add(e);
        }
        ejemplares.saveAll(marcados);
        marcados.forEach(e -> {
            cambio(e, "Terminado: el progreso llego al final y no se habia marcado");
            log.info("Usuario {}: libro {} marcado leido por la red de seguridad (terminado el {})", yo, e.getId(),
                    e.getFechaFin());
        });
        return ensamblador.ensamblar(yo, marcados);
    }

    private void cambio(Ejemplar e, String detalle) {
        eventos.publishEvent(new EntityChangeEvent("Ejemplar", e.getId().toString(), EntityChangeEvent.Accion.ACTUALIZAR,
                e.getUsuarioId(), detalle));
    }
}
