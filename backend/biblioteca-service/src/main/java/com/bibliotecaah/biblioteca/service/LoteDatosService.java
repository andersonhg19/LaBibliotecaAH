package com.bibliotecaah.biblioteca.service;

import com.bibliotecaah.biblioteca.dto.input.AplicarLoteDTO;
import com.bibliotecaah.biblioteca.dto.input.EnsayoDatosDTO;
import com.bibliotecaah.biblioteca.dto.output.LoteDatosDTO;

import java.util.UUID;

/**
 * (0.7.2) «Completar biblioteca» (rol ADMIN): ensayo (informe, nada cambia) → aplicar exactamente ese informe →
 * deshacer. Ensayo y aplicar van en segundo plano (Open Library a ~1 peticion por segundo): devuelven el lote y se
 * consulta su avance con {@link #lote}. Un solo lote en marcha a la vez.
 */
public interface LoteDatosService {

    LoteDatosDTO ensayar(EnsayoDatosDTO dto);

    LoteDatosDTO aplicar(AplicarLoteDTO dto);

    LoteDatosDTO deshacer(UUID loteId);

    LoteDatosDTO lote(UUID loteId);
}
