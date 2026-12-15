package com.bibliotecaah.biblioteca.dto.output;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.util.List;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class FacetasDTO {
    private List<FacetaDTO> autores;
    private List<FacetaDTO> generos;
    private List<FacetaDTO> anios;
    private List<FacetaDTO> formatos;
    private List<FacetaDTO> etiquetas;
    /** (0.7.0, v1.13) Sagas con cuantos libros tienes de cada una (sin distinguir mayusculas), por nombre. */
    private List<FacetaDTO> sagas;
    /**
     * (0.5.4) Cuantos hay en CADA pestana (TODO, LEYENDO, POR_LEER, LEIDOS, FAVORITOS, DESEOS, DOCUMENTOS y, desde la
     * 0.5.5, PARA_DESPUES, ABANDONADOS y SIN_ESTADO), sea cual sea la pedida: los chips del catalogo llevan su cuenta.
     */
    private List<FacetaDTO> pestanas;
}
