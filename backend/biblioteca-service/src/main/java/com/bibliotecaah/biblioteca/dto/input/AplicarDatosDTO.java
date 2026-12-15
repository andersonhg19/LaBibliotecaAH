package com.bibliotecaah.biblioteca.dto.input;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * (0.7.0, v1.13) Lo que el usuario eligio aplicar de un candidato de Open Library, tras ver el antes y el despues.
 * {@code datos} sigue las reglas de /libros/save (ausente = no tocar) pero solo se usan los datos de la obra
 * (titulo, autores, anio, editorial, sinopsis, generos, isbn, saga y numeroSaga); estado, favorito, etc. se ignoran.
 * {@code portadaId}: el id de portada de Open Library del candidato; el servidor la descarga y la guarda como
 * portada propia (nunca una URL que mande el cliente).
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class AplicarDatosDTO {
    @NotNull(message = "{validacion.obligatorio}")
    @Valid
    private LibroSaveDTO datos;
    @Positive(message = "{validacion.rango}")
    private Long portadaId;
}
