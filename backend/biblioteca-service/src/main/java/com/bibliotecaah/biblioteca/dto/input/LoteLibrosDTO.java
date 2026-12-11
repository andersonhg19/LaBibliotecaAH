package com.bibliotecaah.biblioteca.dto.input;

import com.bibliotecaah.biblioteca.enums.EstadoLectura;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.util.List;
import java.util.UUID;

/**
 * (0.5.4) Un mismo cambio para varios libros a la vez: el lote que se acaba de subir o los elegidos en la
 * biblioteca. Todo es opcional salvo los ids, pero algo hay que cambiar. Las etiquetas y las colecciones se
 * AÑADEN (no se quita ninguna de las que ya tenga cada libro). El estado solo se aplica a los libros (no a
 * documentos ni deseos).
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class LoteLibrosDTO {

    /** Lo mas que se cambia de una vez (como la pagina mas grande del catalogo). */
    public static final int MAXIMO = 200;

    @NotEmpty(message = "{validacion.obligatorio}")
    @Size(max = MAXIMO, message = "{validacion.maximoElementos}")
    @Schema(description = "Ejemplares propios (todos deben ser tuyos: si no, 102 y no cambia nada)")
    private List<@NotNull(message = "{validacion.obligatorio}") UUID> ids;

    @Schema(description = "Estado para todos los libros del lote (POR_LEER, PARA_DESPUES, LEYENDO, LEIDO, ABANDONADO o SIN_ESTADO)",
            example = "POR_LEER")
    private EstadoLectura estado;

    @Size(max = 50, message = "{validacion.maximoElementos}")
    @Schema(description = "Etiquetas que se anaden a cada uno (sin repetir, sin distinguir mayusculas)")
    private List<@Size(max = 50, message = "{validacion.maximo}") String> etiquetas;

    @Size(max = 20, message = "{validacion.maximoElementos}")
    @Schema(description = "Colecciones (estantes propios) a las que se anaden todos")
    private List<@NotNull(message = "{validacion.obligatorio}") UUID> estantes;
}
