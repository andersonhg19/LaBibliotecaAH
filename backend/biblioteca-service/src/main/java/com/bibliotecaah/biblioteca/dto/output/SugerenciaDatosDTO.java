package com.bibliotecaah.biblioteca.dto.output;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * (0.7.2, v1.14) Lo que se encontro para un libro sin la seguridad de aplicarlo solo (confianza MEDIA): la ficha lo
 * ofrece («Encontramos datos para este libro · Revisar») con el mismo antes y despues de «Buscar datos».
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SugerenciaDatosDTO {
    private String motivo;
    private String confianza;
    private CandidatoDatosDTO candidato;
}
