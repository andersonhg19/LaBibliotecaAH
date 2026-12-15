package com.bibliotecaah.biblioteca.dto.filter;

import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.util.List;

/** contratos.md §9: FiltroLibrosDTO. Todo opcional. */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class FiltroLibrosDTO {

    /**
     * (0.5.5) PARA_DESPUES, ABANDONADOS y SIN_ESTADO: una pestana por cada estado de lectura, para poder filtrar por
     * cualquiera (solo libros, como LEYENDO, POR_LEER y LEIDOS). Se anaden al final: no cambia el orden de las de antes.
     */
    public enum Pestana {
        TODO, LEYENDO, POR_LEER, LEIDOS, FAVORITOS, DESEOS, DOCUMENTOS, PARA_DESPUES, ABANDONADOS, SIN_ESTADO
    }

    /**
     * (0.5.2) TERMINADO: lo leido por la fecha en que se termino (fecha_fin, la que se pone al marcarlo leido o al
     * apuntarlo), lo mas reciente primero; los que no tienen fecha (apuntados sin ella), al final.
     */
    public enum Orden {
        RECIENTES, ANTIGUOS, ULTIMO_ABIERTO, TITULO, AUTOR, ANIO, PROGRESO, CALIFICACION, TERMINADO,
        /** (0.7.0) Por saga (sin distinguir mayusculas) y, dentro de cada una, por su numero; los sueltos al final. */
        SAGA
    }

    private Pestana pestana;
    /** Auditoria BK-06: como el texto de busqueda de carpetas, 200 como mucho (120 con el campo). */
    @Size(max = 200, message = "{validacion.maximo}")
    private String texto;
    private List<String> autores;
    private List<String> generos;
    private List<String> formatos;
    private List<String> etiquetas;
    /** (0.7.0, v1.13) Sagas (sin distinguir mayusculas). */
    @Size(max = 50, message = "{validacion.maximoElementos}")
    private List<String> sagas;
    private Integer anioDesde;
    private Integer anioHasta;
    private Double calificacionMin;
    private Boolean conNotas;
    private Orden orden;
    private Integer page;
    private Integer size;
}
