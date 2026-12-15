package com.bibliotecaah.biblioteca.dto.output;

import com.fasterxml.jackson.databind.JsonNode;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * (0.7.2, v1.14) Un lote de «completar biblioteca». estado: ENSAYANDO → ENSAYO (informe listo, nada cambio) →
 * APLICANDO → APLICADO → DESHECHO; o ERROR. {@code total}/{@code hechos}: el avance. {@code informe}: por libro, que
 * rellenaria (o relleno), con que confianza y de donde, si cambia la portada, la sugerencia y los avisos.
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class LoteDatosDTO {
    private UUID id;
    private String estado;
    private List<Long> usuarios;
    private int total;
    private int hechos;
    private JsonNode informe;
    private String error;
    private Instant creado;
    private Instant actualizado;
}
