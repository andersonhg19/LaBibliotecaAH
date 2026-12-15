package com.bibliotecaah.biblioteca.dto.output;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

/**
 * (0.7.0, v1.13) Un candidato de «Buscar datos» (Open Library). Nada se guarda al buscar: la web ensena el antes y
 * el despues por campo y aplica lo elegido con /libros/datos/aplicar. Lo que Open Library no sabe llega null.
 * Los generos ya vienen clasificados como los del taller (ClasificadorDeMaterias). {@code portadaMiniatura} es un
 * {@code data:image/jpeg;base64,...} pequeno (tamano M), para no cargar imagenes de fuera en la web (CSP).
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class CandidatoDatosDTO {
    private String clave;
    private String titulo;
    private String subtitulo;
    @Builder.Default
    private List<String> autores = new ArrayList<>();
    private Integer anio;
    private String editorial;
    private String isbn;
    private String sinopsis;
    @Builder.Default
    private List<String> generos = new ArrayList<>();
    private String saga;
    private BigDecimal numeroSaga;
    private Long portadaId;
    private String portadaMiniatura;
}
