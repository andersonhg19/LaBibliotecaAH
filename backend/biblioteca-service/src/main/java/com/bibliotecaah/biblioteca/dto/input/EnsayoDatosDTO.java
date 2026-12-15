package com.bibliotecaah.biblioteca.dto.input;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * (0.7.2, v1.14) «Completar biblioteca» (admin): de QUE usuarios (siempre explicitos: nunca «todos») y, si se quiere,
 * solo algunos de sus libros. El ensayo no cambia nada: deja un informe en el lote.
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class EnsayoDatosDTO {
    @NotEmpty(message = "{validacion.obligatorio}")
    @Size(max = 20, message = "{validacion.maximoElementos}")
    private List<Long> usuarios;
    @Builder.Default
    @Size(max = 5000, message = "{validacion.maximoElementos}")
    private List<UUID> ejemplares = new ArrayList<>();
}
