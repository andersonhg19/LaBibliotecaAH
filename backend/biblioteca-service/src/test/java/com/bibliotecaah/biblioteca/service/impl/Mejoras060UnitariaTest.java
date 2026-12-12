package com.bibliotecaah.biblioteca.service.impl;

import com.bibliotecaah.biblioteca.entity.Ejemplar;
import com.bibliotecaah.biblioteca.enums.EstadoLectura;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Mejoras 0.6.0: «Tus lecturas» cuenta cada libro de su inicio a su fin. El inicio (fecha_inicio, desde V1) sale
 * ahora en EjemplarDTO, y releer un libro empieza una lectura nueva.
 */
@DisplayName("Mejoras 0.6.0: fechas de inicio y relectura")
class Mejoras060UnitariaTest {

    private static Ejemplar ejemplar(EstadoLectura estado, Instant inicio, Instant fin) {
        Ejemplar e = new Ejemplar();
        e.setEstado(estado);
        e.setFechaInicio(inicio);
        e.setFechaFin(fin);
        return e;
    }

    @Test
    @DisplayName("empezar un libro apunta su inicio; seguir leyendolo no lo mueve")
    void empezar() {
        Ejemplar e = ejemplar(EstadoLectura.POR_LEER, null, null);
        LibroServiceImpl.cambiarEstado(e, EstadoLectura.LEYENDO);
        assertThat(e.getFechaInicio()).isNotNull();
        Instant inicio = e.getFechaInicio();
        LibroServiceImpl.cambiarEstado(e, EstadoLectura.POR_LEER);
        LibroServiceImpl.cambiarEstado(e, EstadoLectura.LEYENDO);
        assertThat(e.getFechaInicio()).isEqualTo(inicio);
    }

    @Test
    @DisplayName("releer un libro terminado hace dias: la lectura nueva empieza hoy y pierde el fin")
    void releer() {
        Instant antiguo = Instant.now().minus(Duration.ofDays(400));
        Instant fin = Instant.now().minus(Duration.ofDays(300));
        Ejemplar e = ejemplar(EstadoLectura.LEIDO, antiguo, fin);
        LibroServiceImpl.cambiarEstado(e, EstadoLectura.LEYENDO);
        assertThat(e.getFechaInicio()).isAfter(Instant.now().minus(Duration.ofMinutes(1)));
        assertThat(e.getFechaFin()).isNull();
    }

    @Test
    @DisplayName("deshacer un «Leido» puesto hace un rato no pierde el inicio de verdad")
    void deshacer() {
        Instant inicio = Instant.now().minus(Duration.ofDays(20));
        Ejemplar e = ejemplar(EstadoLectura.LEIDO, inicio, Instant.now().minus(Duration.ofHours(2)));
        LibroServiceImpl.cambiarEstado(e, EstadoLectura.LEYENDO);
        assertThat(e.getFechaInicio()).isEqualTo(inicio);
    }

    @Test
    @DisplayName("un leido sin fecha de fin que vuelve a leerse empieza hoy")
    void leidoSinFin() {
        Instant inicio = Instant.now().minus(Duration.ofDays(20));
        Ejemplar e = ejemplar(EstadoLectura.LEIDO, inicio, null);
        assertThat(LibroServiceImpl.esRelectura(e, EstadoLectura.LEIDO, Instant.now())).isTrue();
        assertThat(LibroServiceImpl.esRelectura(e, EstadoLectura.POR_LEER, Instant.now())).isFalse();
    }
}
