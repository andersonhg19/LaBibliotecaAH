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
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.util.Base64;
import com.bibliotecaah.biblioteca.dto.input.AjusteDatosDTO;
import com.bibliotecaah.biblioteca.dto.output.SugerenciaDatosDTO;
import com.bibliotecaah.biblioteca.repository.DatosAutomaticosRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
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
    /** Revision 0.7.1: tope de toda una busqueda (lejos de los 2 min del gateway); pasado, lo que ya haya. */
    static final long PLAZO_BUSQUEDA_MS = 20_000;

    private final OpenLibraryClient openLibrary;
    private final EjemplarRepository ejemplares;
    private final ObraRepository obras;
    private final EnsambladorDeEjemplares ensamblador;
    private final AlmacenDeArchivos almacen;
    private final ApplicationEventPublisher eventos;
    private final TransactionTemplate tx;
    private final LimitadorPorUsuario freno;
    private final long plazoNanos;
    private DatosAutomaticosRepository automaticos;
    private ObjectMapper json;

    /** (0.7.2) Sugerencias y ajuste del completado automatico. */
    @Autowired
    void setAutomaticos(DatosAutomaticosRepository automaticos, ObjectMapper json) {
        this.automaticos = automaticos;
        this.json = json;
    }

    @Autowired
    public DatosLibroServiceImpl(OpenLibraryClient openLibrary, EjemplarRepository ejemplares, ObraRepository obras,
                                 EnsambladorDeEjemplares ensamblador, AlmacenDeArchivos almacen,
                                 ApplicationEventPublisher eventos, TransactionTemplate tx,
                                 @Value("${biblioteca.open-library.busquedas-por-hora:60}") long porHora) {
        this(openLibrary, ejemplares, obras, ensamblador, almacen, eventos, tx,
                new LimitadorPorUsuario(porHora, Duration.ofHours(1), Clock.systemUTC()), PLAZO_BUSQUEDA_MS);
    }

    DatosLibroServiceImpl(OpenLibraryClient openLibrary, EjemplarRepository ejemplares, ObraRepository obras,
                          EnsambladorDeEjemplares ensamblador, AlmacenDeArchivos almacen,
                          ApplicationEventPublisher eventos, TransactionTemplate tx, LimitadorPorUsuario freno,
                          long plazoMs) {
        this.plazoNanos = Duration.ofMillis(plazoMs).toNanos();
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
        frenar(yo);
        long limite = System.nanoTime() + plazoNanos;
        String autor = obra.getAutores() == null || obra.getAutores().isEmpty() ? null : obra.getAutores().get(0);
        List<OpenLibraryClient.Candidato> encontrados = isbn == null ? List.of()
                : openLibrary.buscar(isbn, null, null, CANDIDATOS, limite);
        if (encontrados.isEmpty() && titulo != null && System.nanoTime() < limite) {
            encontrados = openLibrary.buscar(null, titulo, autor, CANDIDATOS, limite);
        }
        log.info("Usuario {}: «Buscar datos» de {} dio {} candidato(s) (por {})", yo, ejemplarId, encontrados.size(),
                isbn != null ? "ISBN" : "titulo");
        return encontrados.stream().map(c -> aDto(c, limite)).toList();
    }

    /** Revision 0.7.1: el freno cuenta las busquedas y tambien aplicar con portada (que la descarga). */
    private void frenar(Long yo) {
        if (!freno.consumir(yo, 1)) {
            throw new ValidationException(Message.Msj.demasiadasBusquedasDeDatos, CodigoError.DEMASIADAS_PETICIONES,
                    freno.capacidad());
        }
    }

    private CandidatoDatosDTO aDto(OpenLibraryClient.Candidato c, long limite) {
        /* Pasado el plazo, el candidato va sin miniatura (y sin portada que elegir). */
        byte[] mini = c.portadaId() == null || System.nanoTime() >= limite ? null
                : openLibrary.portada(c.portadaId(), 'M');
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
        UUID obraId = propio(yo, ejemplarId).getObra().getId();
        /* La portada se trae ANTES de tocar nada: si falla, no se guarda nada (todo o nada). */
        byte[] portada = null;
        if (dto.getPortadaId() != null) {
            frenar(yo);
            almacen.exigirDisponible();
            portada = openLibrary.portada(dto.getPortadaId(), 'L');
            if (portada == null) portada = openLibrary.portada(dto.getPortadaId(), 'M');
            if (portada == null) {
                throw new ValidationException(Message.Msj.portadaNoDisponible, CodigoError.SERVICIO_NO_DISPONIBLE);
            }
        }
        byte[] jpeg = portada;
        /* Revision 0.7.1: la portada se escribe aparte y se pone en su sitio solo si la base confirmo; si no, la de
           antes sigue intacta y el temporal se borra. */
        Path preparada = jpeg == null ? null : preparar(obraId, jpeg);
        try {
            Ejemplar e = guardar(yo, ejemplarId, dto, jpeg != null);
            if (preparada != null) colocar(preparada, obraId);
            if (automaticos != null) automaticos.borrarSugerencia(ejemplarId, yo);
            log.info("Usuario {}: datos de Open Library aplicados a {}{}", yo, ejemplarId,
                    jpeg != null ? " (con portada)" : "");
            return ensamblador.uno(yo, e);
        } finally {
            almacen.descartar(preparada);
        }
    }

    private Ejemplar guardar(Long yo, UUID ejemplarId, AplicarDatosDTO dto, boolean conPortada) {
        return tx.execute(s -> {
            Ejemplar ej = propio(yo, ejemplarId);
            Obra o = ej.getObra();
            boolean datos = LibroServiceImpl.datosDeObra(o, dto.getDatos());
            ValidationUtils.exigir(datos || conPortada, Message.Msj.aplicarSinCambios, CodigoError.DATO_INVALIDO);
            if (conPortada) o.setPortadaPropia(true);
            o.setFuenteMetadatos(FuenteMetadatos.OPEN_LIBRARY);
            obras.save(o);
            eventos.publishEvent(new EntityChangeEvent("Ejemplar", ej.getId().toString(),
                    EntityChangeEvent.Accion.ACTUALIZAR, yo, "Datos de Open Library" + (conPortada ? " y portada" : "")));
            return ej;
        });
    }

    private Path preparar(UUID obraId, byte[] jpeg) {
        try {
            return almacen.prepararPortadaDeObra(obraId, jpeg);
        } catch (IOException ex) {
            log.error("No se pudo escribir la portada propia de la obra {}: {}", obraId, ex.getMessage(), ex);
            throw new ValidationException(Message.Msj.portadaNoDisponible, CodigoError.SERVICIO_NO_DISPONIBLE);
        }
    }

    /** Ya con la base confirmada. Si el disco falla aqui, los datos quedan y la portada propia se deshace. */
    private void colocar(Path preparada, UUID obraId) {
        try {
            almacen.colocarPortadaDeObra(preparada, obraId);
        } catch (IOException ex) {
            log.error("No se pudo poner la portada propia de la obra {}: {}", obraId, ex.getMessage(), ex);
            if (!Files.exists(almacen.portadaDeObra(obraId))) {
                tx.executeWithoutResult(s -> obras.findById(obraId).ifPresent(o -> {
                    o.setPortadaPropia(false);
                    obras.save(o);
                }));
            }
            throw new ValidationException(Message.Msj.portadaNoDisponible, CodigoError.SERVICIO_NO_DISPONIBLE);
        }
    }

    // ------------------------------------------------------------------ sugerencias y ajuste (0.7.2)

    @Override
    public SugerenciaDatosDTO sugerencia(UUID ejemplarId) {
        Long yo = SecurityUtils.usuarioActual();
        propio(yo, ejemplarId);
        return automaticos.sugerencia(ejemplarId, yo).map(s -> SugerenciaDatosDTO.builder()
                .motivo(s.motivo()).confianza(s.confianza())
                .candidato(json.convertValue(s.candidato(), CandidatoDatosDTO.class)).build()).orElse(null);
    }

    @Override
    public void descartarSugerencia(UUID ejemplarId) {
        Long yo = SecurityUtils.usuarioActual();
        propio(yo, ejemplarId);
        ValidationUtils.exigir(automaticos.borrarSugerencia(ejemplarId, yo), Message.Msj.sugerenciaNoEncontrada,
                CodigoError.NO_ENCONTRADO);
        log.info("Usuario {}: descarta los datos sugeridos de {}", yo, ejemplarId);
    }

    @Override
    public AjusteDatosDTO ajuste() {
        return new AjusteDatosDTO(automaticos.completarDatos(SecurityUtils.usuarioActual()));
    }

    @Override
    public AjusteDatosDTO guardarAjuste(AjusteDatosDTO dto) {
        Long yo = SecurityUtils.usuarioActual();
        automaticos.guardarCompletarDatos(yo, dto.getCompletarDatos());
        log.info("Usuario {}: completar datos de los libros nuevos = {}", yo, dto.getCompletarDatos());
        return ajuste();
    }

    // ------------------------------------------------------------------ ayudas

    private Ejemplar propio(Long yo, UUID ejemplarId) {
        return ValidationUtils.encontrado(ejemplares.delUsuario(ejemplarId, yo), Message.Msj.libroNoEncontrado);
    }
}
