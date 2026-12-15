package com.bibliotecaah.biblioteca.service.impl;

import com.bibliotecaah.biblioteca.client.OpenLibraryClient;
import com.bibliotecaah.biblioteca.dto.input.AplicarDatosDTO;
import com.bibliotecaah.biblioteca.dto.output.CandidatoDatosDTO;
import com.bibliotecaah.biblioteca.dto.output.EjemplarDTO;
import com.bibliotecaah.biblioteca.entity.Ejemplar;
import com.bibliotecaah.biblioteca.entity.Obra;
import com.bibliotecaah.biblioteca.enums.FuenteMetadatos;
import com.bibliotecaah.biblioteca.enums.Message;
import com.bibliotecaah.biblioteca.event.EntityChangeEvent;
import com.bibliotecaah.biblioteca.exception.ValidationException;
import com.bibliotecaah.biblioteca.repository.EjemplarRepository;
import com.bibliotecaah.biblioteca.repository.ObraRepository;
import com.bibliotecaah.biblioteca.service.DatosLibroService;
import com.bibliotecaah.biblioteca.util.AlmacenDeArchivos;
import com.bibliotecaah.biblioteca.util.ClasificadorDeMaterias;
import com.bibliotecaah.biblioteca.util.CodigoError;
import com.bibliotecaah.biblioteca.util.LimitadorPorUsuario;
import com.bibliotecaah.biblioteca.util.SecurityUtils;
import com.bibliotecaah.biblioteca.util.ValidationUtils;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.io.IOException;
import java.time.Clock;
import java.time.Duration;
import java.util.Base64;
import java.util.List;
import java.util.UUID;

/**
 * (0.7.0) «Completar datos» con Open Library.
 *
 * Buscar no guarda nada: devuelve hasta 3 candidatos (por ISBN si la obra lo tiene; si no da nada, o no hay ISBN,
 * por titulo y primer autor) con su miniatura en base64. Aplicar escribe SOLO lo que el usuario eligio (mismas
 * reglas que /libros/save) y, si eligio la portada, la descarga aqui (por su id, nunca una URL del cliente) y la
 * guarda como portada propia de la obra. Hay UNA obra por ejemplar (V1): lo que aplica un usuario no cambia el
 * libro de nadie mas, aunque tengan el mismo archivo. Freno por usuario en las busquedas.
 */
@Slf4j
@Service
public class DatosLibroServiceImpl implements DatosLibroService {

    static final int CANDIDATOS = 3;

    private final OpenLibraryClient openLibrary;
    private final EjemplarRepository ejemplares;
    private final ObraRepository obras;
    private final EnsambladorDeEjemplares ensamblador;
    private final AlmacenDeArchivos almacen;
    private final ApplicationEventPublisher eventos;
    private final TransactionTemplate tx;
    private final LimitadorPorUsuario freno;

    @Autowired
    public DatosLibroServiceImpl(OpenLibraryClient openLibrary, EjemplarRepository ejemplares, ObraRepository obras,
                                 EnsambladorDeEjemplares ensamblador, AlmacenDeArchivos almacen,
                                 ApplicationEventPublisher eventos, TransactionTemplate tx,
                                 @Value("${biblioteca.open-library.busquedas-por-hora:60}") long porHora) {
        this(openLibrary, ejemplares, obras, ensamblador, almacen, eventos, tx,
                new LimitadorPorUsuario(porHora, Duration.ofHours(1), Clock.systemUTC()));
    }

    DatosLibroServiceImpl(OpenLibraryClient openLibrary, EjemplarRepository ejemplares, ObraRepository obras,
                          EnsambladorDeEjemplares ensamblador, AlmacenDeArchivos almacen,
                          ApplicationEventPublisher eventos, TransactionTemplate tx, LimitadorPorUsuario freno) {
        this.openLibrary = openLibrary;
        this.ejemplares = ejemplares;
        this.obras = obras;
        this.ensamblador = ensamblador;
        this.almacen = almacen;
        this.eventos = eventos;
        this.tx = tx;
        this.freno = freno;
    }

    // ------------------------------------------------------------------ buscar

    @Override
    public List<CandidatoDatosDTO> buscar(UUID ejemplarId) {
        Long yo = SecurityUtils.usuarioActual();
        Obra obra = propio(yo, ejemplarId).getObra();
        String isbn = ValidationUtils.isbnNormal(obra.getIsbn());
        String titulo = obra.getTitulo() == null || obra.getTitulo().isBlank() ? null : obra.getTitulo().trim();
        ValidationUtils.exigir(isbn != null || titulo != null, Message.Msj.busquedaSinDatos, CodigoError.DATO_INVALIDO);
        if (!freno.consumir(yo, 1)) {
            throw new ValidationException(Message.Msj.demasiadasBusquedasDeDatos, CodigoError.DEMASIADAS_PETICIONES,
                    freno.capacidad());
        }
        String autor = obra.getAutores() == null || obra.getAutores().isEmpty() ? null : obra.getAutores().get(0);
        List<OpenLibraryClient.Candidato> encontrados = isbn == null ? List.of()
                : openLibrary.buscar(isbn, null, null, CANDIDATOS);
        if (encontrados.isEmpty() && titulo != null) {
            encontrados = openLibrary.buscar(null, titulo, autor, CANDIDATOS);
        }
        log.info("Usuario {}: «Buscar datos» de {} dio {} candidato(s) (por {})", yo, ejemplarId, encontrados.size(),
                isbn != null ? "ISBN" : "titulo");
        return encontrados.stream().map(this::aDto).toList();
    }

    private CandidatoDatosDTO aDto(OpenLibraryClient.Candidato c) {
        byte[] mini = c.portadaId() == null ? null : openLibrary.portada(c.portadaId(), 'M');
        return CandidatoDatosDTO.builder()
                .clave(c.clave())
                .titulo(c.titulo())
                .subtitulo(c.subtitulo())
                .autores(c.autores())
                .anio(c.anio())
                .editorial(c.editorial())
                .isbn(ValidationUtils.isbnNormal(c.isbn()))
                .sinopsis(c.sinopsis())
                .generos(ClasificadorDeMaterias.clasificar(c.materias()).generos())
                .saga(c.saga())
                .numeroSaga(c.numeroSaga())
                .portadaId(mini == null ? null : c.portadaId())
                .portadaMiniatura(mini == null ? null : "data:image/jpeg;base64," + Base64.getEncoder().encodeToString(mini))
                .build();
    }

    // ------------------------------------------------------------------ aplicar

    @Override
    public EjemplarDTO aplicar(AplicarDatosDTO dto) {
        Long yo = SecurityUtils.usuarioActual();
        UUID ejemplarId = dto.getDatos().getId();
        propio(yo, ejemplarId);
        /* La portada se trae ANTES de tocar nada: si falla, no se guarda nada (todo o nada). */
        byte[] portada = null;
        if (dto.getPortadaId() != null) {
            almacen.exigirDisponible();
            portada = openLibrary.portada(dto.getPortadaId(), 'L');
            if (portada == null) portada = openLibrary.portada(dto.getPortadaId(), 'M');
            if (portada == null) {
                throw new ValidationException(Message.Msj.portadaNoDisponible, CodigoError.SERVICIO_NO_DISPONIBLE);
            }
        }
        byte[] jpeg = portada;
        Ejemplar e = tx.execute(s -> {
            Ejemplar ej = propio(yo, ejemplarId);
            Obra o = ej.getObra();
            boolean datos = LibroServiceImpl.datosDeObra(o, dto.getDatos());
            ValidationUtils.exigir(datos || jpeg != null, Message.Msj.aplicarSinCambios, CodigoError.DATO_INVALIDO);
            if (jpeg != null) {
                guardarPortada(o, jpeg);
                o.setPortadaPropia(true);
            }
            o.setFuenteMetadatos(FuenteMetadatos.OPEN_LIBRARY);
            obras.save(o);
            eventos.publishEvent(new EntityChangeEvent("Ejemplar", ej.getId().toString(),
                    EntityChangeEvent.Accion.ACTUALIZAR, yo, "Datos de Open Library" + (jpeg != null ? " y portada" : "")));
            return ej;
        });
        log.info("Usuario {}: datos de Open Library aplicados a {}{}", yo, ejemplarId, jpeg != null ? " (con portada)" : "");
        return ensamblador.uno(yo, e);
    }

    private void guardarPortada(Obra o, byte[] jpeg) {
        try {
            almacen.guardarPortadaDeObra(o.getId(), jpeg);
        } catch (IOException ex) {
            log.error("No se pudo guardar la portada propia de la obra {}: {}", o.getId(), ex.getMessage(), ex);
            throw new ValidationException(Message.Msj.portadaNoDisponible, CodigoError.SERVICIO_NO_DISPONIBLE);
        }
    }

    // ------------------------------------------------------------------ ayudas

    private Ejemplar propio(Long yo, UUID ejemplarId) {
        return ValidationUtils.encontrado(ejemplares.delUsuario(ejemplarId, yo), Message.Msj.libroNoEncontrado);
    }
}
