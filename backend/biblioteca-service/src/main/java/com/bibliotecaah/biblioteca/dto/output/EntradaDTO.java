package com.bibliotecaah.biblioteca.dto.output;

import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.util.List;

/**
 * (0.7.4, v1.16) Lo que pinta la entrada de la web (la estantería por colecciones, sin filtros) en UNA respuesta:
 * antes eran tres POST /libros/all, /estantes/all y, después, un /estantes/{id}/libros por estante (en cascada).
 * Cada página es exactamente la que daba /libros/all con el mismo filtro (ver LibroController#entrada); los
 * estantes, como /estantes/all (FAVORITOS primero), cada uno con sus libros en su orden.
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class EntradaDTO {
    /** LEYENDO por ULTIMO_ABIERTO, página 0 de 20 (el atril). */
    private PageDTO<EjemplarDTO> leyendo;
    /** POR_LEER por RECIENTES, página 0 de 24. */
    private PageDTO<EjemplarDTO> porLeer;
    /** TODO por RECIENTES, página 0 de 48 («Recién llegados»). */
    private PageDTO<EjemplarDTO> recientes;
    private List<EstanteConLibrosDTO> estantes;

    @Getter
    @Setter
    @NoArgsConstructor
    @AllArgsConstructor
    public static class EstanteConLibrosDTO {
        private EstanteDTO estante;
        private List<EjemplarDTO> libros;
    }
}
