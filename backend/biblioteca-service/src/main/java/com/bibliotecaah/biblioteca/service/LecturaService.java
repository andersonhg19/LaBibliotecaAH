package com.bibliotecaah.biblioteca.service;

import com.bibliotecaah.biblioteca.dto.input.LoteLibrosDTO;
import com.bibliotecaah.biblioteca.dto.output.EjemplarDTO;

import java.util.List;

/** (0.5.4) El estado de lectura de varios libros a la vez, y la red de seguridad de los terminados. */
public interface LecturaService {

    /** Aplica el mismo cambio (estado, etiquetas, colecciones) a todos los del lote. Devuelve cada uno como queda. */
    List<EjemplarDTO> lote(LoteLibrosDTO dto);

    /**
     * Marca LEIDO los libros del usuario cuyo progreso llego al final despues del ultimo cambio de estado y que
     * siguen sin marcar. Idempotente: la segunda vez no encuentra nada. Devuelve los que marco.
     */
    List<EjemplarDTO> terminados();
}
