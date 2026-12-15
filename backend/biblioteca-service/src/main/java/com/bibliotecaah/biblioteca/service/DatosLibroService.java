package com.bibliotecaah.biblioteca.service;

import com.bibliotecaah.biblioteca.dto.input.AplicarDatosDTO;
import com.bibliotecaah.biblioteca.dto.output.CandidatoDatosDTO;
import com.bibliotecaah.biblioteca.dto.output.EjemplarDTO;

import java.util.List;
import java.util.UUID;

/** (0.7.0) «Buscar datos» de un libro en Open Library y aplicar lo que el usuario elige (nunca sin su aprobacion). */
public interface DatosLibroService {

    /** Hasta 3 candidatos para el ejemplar (suyo). No guarda nada. */
    List<CandidatoDatosDTO> buscar(UUID ejemplarId);

    /** Aplica los datos elegidos (y la portada, si se eligio) a la obra del ejemplar; fuente OPEN_LIBRARY. */
    EjemplarDTO aplicar(AplicarDatosDTO dto);
}
