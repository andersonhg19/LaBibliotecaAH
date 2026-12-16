package com.bibliotecaah.biblioteca.service.impl;

import com.bibliotecaah.biblioteca.service.impl.TareaAudiosLeidos.Modo;
import com.bibliotecaah.biblioteca.util.AlmacenDeArchivos;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.CannotGetJdbcConnectionException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@DisplayName("0.7.4: audios de libros leidos (piezas sueltas)")
class AudiosLeidos074UnitariaTest {

    @TempDir Path datos;

    private Path audioViejo() throws Exception {
        Path f = datos.resolve("audio/" + UUID.randomUUID() + "/edge.v/cap-000.m4a");
        Files.createDirectories(f.getParent());
        Files.write(f, new byte[100]);
        Files.setLastModifiedTime(f, FileTime.from(Instant.now().minus(30, ChronoUnit.DAYS)));
        return f;
    }

    @Test
    @DisplayName("con la base caida no borra nada: la pasada falla antes de tocar el disco y la tarea no revienta")
    void baseCaida() throws Exception {
        Path f = audioViejo();
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        TransactionTemplate tx = mock(TransactionTemplate.class);
        CannotGetJdbcConnectionException caida = new CannotGetJdbcConnectionException("sin base");
        when(jdbc.queryForList(anyString(), any(Class.class))).thenThrow(caida);
        when(jdbc.queryForObject(anyString(), any(Class.class), any(Object[].class))).thenThrow(caida);
        TareaAudiosLeidos tarea = new TareaAudiosLeidos(jdbc, tx, new AlmacenDeArchivos(datos.toString()), Modo.ACTIVO, 7, 6);

        assertThatThrownBy(tarea::liberar).isInstanceOf(CannotGetJdbcConnectionException.class);
        assertThatCode(tarea::revisar).doesNotThrowAnyException();

        assertThat(Files.exists(f)).isTrue();
        verifyNoInteractions(tx);
    }

    @Test
    @DisplayName("apagado no pregunta a la base ni mira el disco")
    void apagado() throws Exception {
        Path f = audioViejo();
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        TareaAudiosLeidos tarea = new TareaAudiosLeidos(jdbc, mock(TransactionTemplate.class),
                new AlmacenDeArchivos(datos.toString()), Modo.de("apagado"), 7, 6);

        assertThat(tarea.liberar().bytes()).isZero();
        verifyNoInteractions(jdbc);
        assertThat(Files.exists(f)).isTrue();
    }

    @Test
    @DisplayName("el modo se lee del entorno: vacio o desconocido = activo; ensayo; apagado/false = apagado")
    void modo() {
        assertThat(Modo.de(null)).isEqualTo(Modo.ACTIVO);
        assertThat(Modo.de(" ")).isEqualTo(Modo.ACTIVO);
        assertThat(Modo.de("ENSAYO")).isEqualTo(Modo.ENSAYO);
        assertThat(Modo.de("false")).isEqualTo(Modo.APAGADO);
        assertThat(Modo.de("apagado")).isEqualTo(Modo.APAGADO);
    }

    @Test
    @DisplayName("borrar solo se lleva los ficheros anteriores a la pasada y las carpetas que quedan vacias")
    void borrarAnteriores() throws Exception {
        Path viejo = audioViejo();
        Path nuevo = Files.write(viejo.resolveSibling("cap-001.m4a"), new byte[7]);
        Files.setLastModifiedTime(nuevo, FileTime.from(Instant.now().plus(1, ChronoUnit.HOURS)));
        Path carpeta = viejo.getParent().getParent();

        assertThat(TareaAudiosLeidos.medir(carpeta, Instant.now())).isEqualTo(100);
        assertThat(TareaAudiosLeidos.borrarAnteriores(carpeta, Instant.now())).isEqualTo(100);
        assertThat(Files.exists(viejo)).isFalse();
        assertThat(Files.exists(nuevo)).isTrue();

        Files.setLastModifiedTime(nuevo, FileTime.from(Instant.now().minus(1, ChronoUnit.HOURS)));
        assertThat(TareaAudiosLeidos.borrarAnteriores(carpeta, Instant.now())).isEqualTo(7);
        assertThat(Files.exists(carpeta)).as("vacia: fuera").isFalse();
        assertThat(TareaAudiosLeidos.borrarAnteriores(carpeta, Instant.now())).as("idempotente").isZero();
    }
}
