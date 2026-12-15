package com.bibliotecaah.biblioteca.dto.input;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * (0.7.2, v1.14) Aplicar el informe de un ensayo: el lote (en estado ENSAYO) y, si se quiere, solo algunos de sus
 * libros (vacio = todos los del informe). Se aplica EXACTAMENTE lo del informe, y solo en los huecos que sigan vacios.
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class AplicarLoteDTO {
    @NotNull(message = "{validacion.obligatorio}")
    private UUID lote;
    @Builder.Default
    @Size(max = 5000, message = "{validacion.maximoElementos}")
    private List<UUID> ejemplares = new ArrayList<>();
}
