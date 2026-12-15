package com.bibliotecaah.biblioteca.dto.input;

import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** (0.7.2, v1.14) «Completar datos de los libros nuevos» (Ajustes). */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class AjusteDatosDTO {
    @NotNull(message = "{validacion.obligatorio}")
    private Boolean completarDatos;
}
