package com.bibliotecaah.biblioteca.controller;

import com.bibliotecaah.biblioteca.dto.filter.FiltroLibrosDTO;
import com.bibliotecaah.biblioteca.dto.input.AjusteDatosDTO;
import com.bibliotecaah.biblioteca.dto.input.AplicarDatosDTO;
import com.bibliotecaah.biblioteca.dto.input.DeseoDTO;
import com.bibliotecaah.biblioteca.dto.input.LibroSaveDTO;
import com.bibliotecaah.biblioteca.dto.input.LoteLibrosDTO;
import com.bibliotecaah.biblioteca.dto.output.EntradaDTO;
import com.bibliotecaah.biblioteca.dto.output.ResultDTO;
import com.bibliotecaah.biblioteca.enums.TipoEjemplar;
import com.bibliotecaah.biblioteca.service.DatosLibroService;
import com.bibliotecaah.biblioteca.service.EstanteService;
import com.bibliotecaah.biblioteca.service.LecturaService;
import com.bibliotecaah.biblioteca.service.LibroService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.multipart.MultipartFile;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/v1/libros")
@Tag(name = "Libros", description = "Mi Biblioteca: subir, listar, filtrar, editar y borrar libros")
public class LibroController {

    private final LibroService libros;
    private final LecturaService lectura;
    private final DatosLibroService datos;
    private final EstanteService estantes;

    public LibroController(LibroService libros, LecturaService lectura, DatosLibroService datos,
                           EstanteService estantes) {
        this.libros = libros;
        this.lectura = lectura;
        this.datos = datos;
        this.estantes = estantes;
    }

    /** Acepta el campo como "archivos" o "archivos[]" (asi lo mandan algunos navegadores). */
    @Operation(summary = "Sube uno o varios archivos (libros, documentos y hojas de calculo; hasta 300 MB cada uno)",
            description = "EPUB, PDF, DOCX, DOC, TXT y (v1.6) MD, HTML, RTF, ODT, PPTX, JSON, YAML, LOG, XLSX, XLS, ODS, CSV. "
                    + "El contenido debe coincidir con la extension (los ZIP y OLE se reconocen por dentro).")
    @PostMapping(value = "/subir", consumes = MediaType.MULTIPART_FORM_DATA_VALUE, produces = "application/json")
    public ResponseEntity<ResultDTO> subir(
            @RequestParam(name = "archivos", required = false) List<MultipartFile> archivos,
            @RequestParam(name = "archivos[]", required = false) List<MultipartFile> archivosCorchetes,
            @RequestParam(name = "tipo", required = false, defaultValue = "LIBRO") TipoEjemplar tipo,
            @Parameter(description = "\"Ya lo tengo\" (v1.3.2): id de un deseo propio que este archivo cumple. "
                    + "Un solo archivo; el ejemplar que llega hereda nota, etiquetas y estantes, y el deseo se borra.")
            @RequestParam(name = "deseoId", required = false) UUID deseoId,
            @Parameter(description = "(v1.6) Carpeta del archivador donde entran los documentos (solo con tipo=DOCUMENTO)")
            @RequestParam(name = "carpetaId", required = false) UUID carpetaId) {
        List<MultipartFile> todos = new ArrayList<>();
        if (archivos != null) todos.addAll(archivos);
        if (archivosCorchetes != null) todos.addAll(archivosCorchetes);
        return ResponseEntity.ok(libros.subir(todos, tipo, deseoId, carpetaId));
    }

    @Operation(summary = "Agrega un libro a la lista de deseos (sin archivo)")
    @PostMapping(value = "/deseo", produces = "application/json")
    public ResponseEntity<ResultDTO> deseo(@Valid @RequestBody DeseoDTO dto) {
        return ResponseEntity.ok(new ResultDTO(libros.deseo(dto)));
    }

    @Operation(summary = "(0.5.0) Apunta un libro solo registro (sin archivo): titulo, autores, estado (LEIDO por "
            + "defecto), fecha de fin, calificacion y nota",
            description = "Ejemplar tipo LIBRO con sinArchivo=true: sale en las pestanas de libros, facetas y "
                    + "estadisticas; voz, preparar, capitulos, pronunciacion y traduccion responden 120 (\"es solo "
                    + "registro\"). fechaFin solo con LEIDO y no futura (120 si no).")
    @PostMapping(value = "/registro", produces = "application/json")
    public ResponseEntity<ResultDTO> registro(@Valid @RequestBody com.bibliotecaah.biblioteca.dto.input.RegistroDTO dto) {
        return ResponseEntity.ok(new ResultDTO(libros.registro(dto)));
    }

    @Operation(summary = "Lista paginada con pestanas, filtros combinables y orden")
    @PostMapping(value = "/all", produces = "application/json")
    public ResponseEntity<ResultDTO> all(@Valid @RequestBody(required = false) FiltroLibrosDTO filtro) {
        return ResponseEntity.ok(new ResultDTO(libros.getAll(filtro)));
    }

    @Operation(summary = "(0.7.4, v1.16) La entrada de la web en una sola peticion: Leyendo, Por leer, Recien llegados "
            + "y los estantes con sus libros",
            description = "Lo mismo que /libros/all con LEYENDO+ULTIMO_ABIERTO (0, 20), POR_LEER+RECIENTES (0, 24) y "
                    + "TODO+RECIENTES (0, 48), y /estantes/all con /estantes/{id}/libros de cada uno. Solo lee "
                    + "(salvo crear FAVORITOS la primera vez, como /estantes/all).")
    @PostMapping(value = "/entrada", produces = "application/json")
    public ResponseEntity<ResultDTO> entrada() {
        List<EntradaDTO.EstanteConLibrosDTO> conLibros = estantes.getAll().stream()
                .map(e -> new EntradaDTO.EstanteConLibrosDTO(e, estantes.libros(e.getId())))
                .toList();
        return ResponseEntity.ok(new ResultDTO(new EntradaDTO(
                libros.getAll(pagina(FiltroLibrosDTO.Pestana.LEYENDO, FiltroLibrosDTO.Orden.ULTIMO_ABIERTO, 20)),
                libros.getAll(pagina(FiltroLibrosDTO.Pestana.POR_LEER, FiltroLibrosDTO.Orden.RECIENTES, 24)),
                libros.getAll(pagina(FiltroLibrosDTO.Pestana.TODO, FiltroLibrosDTO.Orden.RECIENTES, 48)),
                conLibros)));
    }

    private static FiltroLibrosDTO pagina(FiltroLibrosDTO.Pestana pestana, FiltroLibrosDTO.Orden orden, int size) {
        return FiltroLibrosDTO.builder().pestana(pestana).orden(orden).page(0).size(size).build();
    }

    @Operation(summary = "Ficha del libro con capitulos y progreso")
    @PostMapping(value = "/get/{ejemplarId}", produces = "application/json")
    public ResponseEntity<ResultDTO> get(@PathVariable UUID ejemplarId) {
        return ResponseEntity.ok(new ResultDTO(libros.getById(ejemplarId)));
    }

    @Operation(summary = "Edita datos, estado, calificacion, etiquetas o favorito (lo nulo no se toca)")
    @PostMapping(value = "/save", produces = "application/json")
    public ResponseEntity<ResultDTO> save(@Valid @RequestBody LibroSaveDTO dto) {
        return ResponseEntity.ok(new ResultDTO(libros.saveAndUpdate(dto)));
    }

    @Operation(summary = "Borra el libro de tu biblioteca (el archivo solo si nadie mas lo usa)")
    @PostMapping(value = "/delete/{ejemplarId}", produces = "application/json")
    public ResponseEntity<ResultDTO> delete(@PathVariable UUID ejemplarId) {
        return ResponseEntity.ok(new ResultDTO(libros.delete(ejemplarId)));
    }

    @Operation(summary = "Valores para los filtros: autores, generos, anios, formatos y etiquetas con su cuenta",
            description = "Cuerpo opcional {pestana}: las cuentas son las de ESA pestana (por defecto TODO = solo "
                    + "libros, sin deseos ni documentos). Generos y etiquetas sin distinguir mayusculas.")
    @PostMapping(value = "/facetas", produces = "application/json")
    public ResponseEntity<ResultDTO> facetas(@RequestBody(required = false) FiltroLibrosDTO filtro) {
        return ResponseEntity.ok(new ResultDTO(libros.facetas(filtro == null ? null : filtro.getPestana())));
    }

    @Operation(summary = "(0.5.4) El mismo cambio para varios libros: estado, etiquetas que se anaden y colecciones",
            description = "Todo o nada: si un id no es tuyo (o no existe, o esta retirado), 102 y no cambia ninguno. "
                    + "El estado solo se aplica a los libros (no a documentos ni deseos). Sin nada que cambiar, 120.")
    @PostMapping(value = "/lote", produces = "application/json")
    public ResponseEntity<ResultDTO> lote(@Valid @RequestBody LoteLibrosDTO dto) {
        return ResponseEntity.ok(new ResultDTO(lectura.lote(dto)));
    }

    @Operation(summary = "(0.5.4) Marca leidos los libros terminados que se quedaron sin marcar; devuelve los marcados",
            description = "Red de seguridad al abrir la app: un libro (LEYENDO, POR_LEER, PARA_DESPUES o SIN_ESTADO) con el progreso "
                    + "en 98,5 % o mas, guardado despues de su ultimo cambio de estado, pasa a LEIDO con la fecha de "
                    + "ese progreso. Idempotente; lo que sacaste de Leido a mano no vuelve solo.")
    @PostMapping(value = "/terminados", produces = "application/json")
    public ResponseEntity<ResultDTO> terminados() {
        return ResponseEntity.ok(new ResultDTO(lectura.terminados()));
    }

    @Operation(summary = "(0.7.0) Buscar datos del libro en Open Library: hasta 3 candidatos, sin guardar nada",
            description = "Por ISBN si la obra lo tiene (y si no da nada, por titulo y primer autor). Solo sale de la "
                    + "casa el ISBN o el titulo y el autor. Cada candidato trae titulo, autores, anio, editorial, ISBN, "
                    + "sinopsis, generos (ya clasificados), saga y su numero, y la portada en miniatura (data:). "
                    + "Open Library caido o lento: 503 datosExternosNoDisponibles. Freno: busquedas por hora (429).")
    @PostMapping(value = "/datos/buscar/{ejemplarId}", produces = "application/json")
    public ResponseEntity<ResultDTO> buscarDatos(@PathVariable UUID ejemplarId) {
        return ResponseEntity.ok(new ResultDTO(datos.buscar(ejemplarId)));
    }

    @Operation(summary = "(0.7.0) Aplica los datos elegidos de un candidato (y su portada) a la obra",
            description = "datos: como /save (ausente = no tocar), solo datos de la obra. portadaId: el del candidato; "
                    + "el servidor la descarga y la guarda como portada propia. Fuente OPEN_LIBRARY. Sin nada que "
                    + "aplicar, 120; portada que no llega, 503 y no se guarda nada.")
    @PostMapping(value = "/datos/aplicar", produces = "application/json")
    public ResponseEntity<ResultDTO> aplicarDatos(@Valid @RequestBody AplicarDatosDTO dto) {
        return ResponseEntity.ok(new ResultDTO(datos.aplicar(dto)));
    }

    @Operation(summary = "(0.7.2) Datos encontrados solos para el libro, sin aplicar (confianza media); null si no hay",
            description = "Lo ofrece la ficha: «Encontramos datos para este libro · Revisar». Aplicar va por "
                    + "/datos/aplicar (y quita la sugerencia); /datos/descartar la quita sin aplicar.")
    @PostMapping(value = "/datos/sugerencia/{ejemplarId}", produces = "application/json")
    public ResponseEntity<ResultDTO> sugerenciaDatos(@PathVariable UUID ejemplarId) {
        return ResponseEntity.ok(new ResultDTO(datos.sugerencia(ejemplarId)));
    }

    @Operation(summary = "(0.7.2) Descarta la sugerencia de datos del libro")
    @PostMapping(value = "/datos/descartar/{ejemplarId}", produces = "application/json")
    public ResponseEntity<ResultDTO> descartarDatos(@PathVariable UUID ejemplarId) {
        datos.descartarSugerencia(ejemplarId);
        return ResponseEntity.ok(new ResultDTO(ejemplarId));
    }

    @Operation(summary = "(0.7.2) ¿Completar solos los datos de los libros nuevos? (por defecto si)")
    @PostMapping(value = "/datos/ajuste", produces = "application/json")
    public ResponseEntity<ResultDTO> ajusteDatos() {
        return ResponseEntity.ok(new ResultDTO(datos.ajuste()));
    }

    @Operation(summary = "(0.7.2) Guarda si se completan solos los datos de los libros nuevos")
    @PostMapping(value = "/datos/ajuste/save", produces = "application/json")
    public ResponseEntity<ResultDTO> guardarAjusteDatos(@Valid @RequestBody AjusteDatosDTO dto) {
        return ResponseEntity.ok(new ResultDTO(datos.guardarAjuste(dto)));
    }
}
