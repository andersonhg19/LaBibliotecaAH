package com.bibliotecaah.biblioteca.controller;

import com.bibliotecaah.biblioteca.dto.input.AplicarLoteDTO;
import com.bibliotecaah.biblioteca.dto.input.EnsayoDatosDTO;
import com.bibliotecaah.biblioteca.service.LoteDatosService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import java.util.UUID;

import com.bibliotecaah.biblioteca.dto.output.ResultDTO;
import com.bibliotecaah.biblioteca.service.MantenimientoService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Mantenimiento de la instalacion. Todo /v1/admin/** exige el rol ADMIN (SecurityConfig). */
@RestController
@RequestMapping("/v1/admin")
@Tag(name = "Administracion", description = "Requiere rol ADMIN")
public class AdminController {

    private final MantenimientoService mantenimiento;
    private final LoteDatosService lotes;

    public AdminController(MantenimientoService mantenimiento, LoteDatosService lotes) {
        this.mantenimiento = mantenimiento;
        this.lotes = lotes;
    }

    @Operation(summary = "Rellena los generos vacios releyendo las materias de los originales (idempotente)")
    @PostMapping(value = "/libros/rellenar-generos", produces = "application/json")
    public ResponseEntity<ResultDTO> rellenarGeneros() {
        return ResponseEntity.ok(new ResultDTO(mantenimiento.rellenarGeneros()));
    }

    @Operation(summary = "Reclasifica la estructura (v1 -> v2) de los libros ya convertidos (0.4.0, idempotente)",
            description = "Encola RECLASIFICAR_ESTRUCTURA para cada archivo LISTO cuya estructura.json aun no es v2 "
                    + "(o es v2 con un clasificador anterior a BIBLIOTECA_CLASIFICADOR_MINIMO, por defecto 2) "
                    + "y sin trabajo vivo. El taller solo anade tipo/region/numero/enVoz: indices, titulos y palabras "
                    + "no cambian (progreso, notas y audio intactos). Sin el disco: 503.")
    @PostMapping(value = "/libros/reclasificar-estructura", produces = "application/json")
    public ResponseEntity<ResultDTO> reclasificarEstructura() {
        return ResponseEntity.ok(new ResultDTO(mantenimiento.reclasificarEstructura()));
    }

    @Operation(summary = "«Completar biblioteca»: ENSAYO para unos usuarios (0.7.2, v1.14). No cambia nada",
            description = "Revisa los libros de los usuarios dados (siempre explicitos) y deja en el lote un informe por "
                    + "libro: que huecos rellenaria, con que confianza y fuente, si cambiaria la portada automatica, "
                    + "la sugerencia y los avisos. En segundo plano: consulta el avance con /datos/lote/{id}.")
    @PostMapping(value = "/datos/ensayar", produces = "application/json")
    public ResponseEntity<ResultDTO> ensayarDatos(@Valid @RequestBody EnsayoDatosDTO dto) {
        return ResponseEntity.ok(new ResultDTO(lotes.ensayar(dto)));
    }

    @Operation(summary = "Estado, avance e informe de un lote de «completar biblioteca»")
    @PostMapping(value = "/datos/lote/{id}", produces = "application/json")
    public ResponseEntity<ResultDTO> loteDatos(@PathVariable UUID id) {
        return ResponseEntity.ok(new ResultDTO(lotes.lote(id)));
    }

    @Operation(summary = "Aplica EXACTAMENTE el informe de un ensayo (o solo algunos libros), solo en huecos",
            description = "Cada cambio guarda su antes: el lote se puede deshacer con /datos/deshacer/{id}.")
    @PostMapping(value = "/datos/aplicar", produces = "application/json")
    public ResponseEntity<ResultDTO> aplicarDatos(@Valid @RequestBody AplicarLoteDTO dto) {
        return ResponseEntity.ok(new ResultDTO(lotes.aplicar(dto)));
    }

    @Operation(summary = "Deshace un lote aplicado: cada campo vuelve a su antes si nadie lo cambio despues")
    @PostMapping(value = "/datos/deshacer/{id}", produces = "application/json")
    public ResponseEntity<ResultDTO> deshacerDatos(@PathVariable UUID id) {
        return ResponseEntity.ok(new ResultDTO(lotes.deshacer(id)));
    }
}
