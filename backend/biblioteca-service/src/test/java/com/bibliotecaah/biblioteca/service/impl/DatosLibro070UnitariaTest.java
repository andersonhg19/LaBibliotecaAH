package com.bibliotecaah.biblioteca.service.impl;

import com.bibliotecaah.biblioteca.client.OpenLibraryClient;
import com.bibliotecaah.biblioteca.dto.input.AplicarDatosDTO;
import com.bibliotecaah.biblioteca.dto.input.LibroSaveDTO;
import com.bibliotecaah.biblioteca.entity.Ejemplar;
import com.bibliotecaah.biblioteca.entity.Obra;
import com.bibliotecaah.biblioteca.exception.ValidationException;
import com.bibliotecaah.biblioteca.repository.EjemplarRepository;
import com.bibliotecaah.biblioteca.util.CodigoError;
import com.bibliotecaah.biblioteca.util.LimitadorPorUsuario;
import com.bibliotecaah.biblioteca.util.ValidationUtils;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyChar;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

@DisplayName("0.7.0: piezas sueltas de «Buscar datos» y sagas")
class DatosLibro070UnitariaTest {

    @BeforeEach
    void entrar() {
        UsernamePasswordAuthenticationToken t = new UsernamePasswordAuthenticationToken("u1", null, List.of());
        t.setDetails(1L);
        SecurityContextHolder.getContext().setAuthentication(t);
    }

    @AfterEach
    void salir() {
        SecurityContextHolder.clearContext();
    }

    @Test
    @DisplayName("la serie de Open Library se parte en nombre y numero")
    void serie() {
        assertThat(OpenLibraryClient.partirSerie("Saga del faro #2")).containsExactly("Saga del faro", "2");
        assertThat(OpenLibraryClient.partirSerie("Saga del faro, vol. 3")).containsExactly("Saga del faro", "3");
        assertThat(OpenLibraryClient.partirSerie("Saga del faro (1,5)")).containsExactly("Saga del faro", "1.5");
        assertThat(OpenLibraryClient.partirSerie("Saga del faro ; libro 4")).containsExactly("Saga del faro", "4");
        assertThat(OpenLibraryClient.partirSerie("Canción 2")).as("la n de Canción no es «nº»")
                .containsExactly("Canción", "2");
        assertThat(OpenLibraryClient.partirSerie("  Saga  del faro ")).containsExactly("Saga del faro", null);
        assertThat(OpenLibraryClient.partirSerie(" ")).isNull();
    }

    @Test
    @DisplayName("ISBN: cifras y X; lo que no tiene 10 ni 13 no vale")
    void isbn() {
        assertThat(ValidationUtils.isbnNormal("978-0-306-40615-7")).isEqualTo("9780306406157");
        assertThat(ValidationUtils.isbnNormal("0-8044-2957-x")).isEqualTo("080442957X");
        assertThat(ValidationUtils.isbnNormal("978-84")).isNull();
        assertThat(ValidationUtils.isbnNormal(null)).isNull();
    }

    @Test
    @DisplayName("el numero de saga del taller: 0 a 9999.99")
    void numeroDelTaller() {
        var json = new com.fasterxml.jackson.databind.ObjectMapper();
        assertThat(TareaMetadatos.numeroSaga(json.valueToTree("2.0"))).isEqualByComparingTo("2");
        assertThat(TareaMetadatos.numeroSaga(json.valueToTree(1.5))).isEqualByComparingTo("1.5");
        assertThat(TareaMetadatos.numeroSaga(json.valueToTree("-1"))).isNull();
        assertThat(TareaMetadatos.numeroSaga(json.valueToTree("12345"))).isNull();
        assertThat(TareaMetadatos.numeroSaga(null)).isNull();
    }

    @Test
    @DisplayName("freno por usuario: pasada la cuenta de la hora, 429 sin llamar a Open Library")
    void freno() {
        EjemplarRepository ejemplares = mock(EjemplarRepository.class);
        OpenLibraryClient ol = mock(OpenLibraryClient.class);
        Obra obra = Obra.builder().id(UUID.randomUUID()).titulo("La casa del faro").build();
        UUID id = UUID.randomUUID();
        when(ejemplares.delUsuario(any(), any())).thenReturn(Optional.of(Ejemplar.builder().id(id).obra(obra).build()));
        when(ol.buscar(any(), any(), any(), anyInt(), anyLong())).thenReturn(List.of());
        Clock reloj = Clock.fixed(Instant.parse("2026-12-14T12:00:00Z"), ZoneOffset.UTC);
        DatosLibroServiceImpl s = new DatosLibroServiceImpl(ol, ejemplares, null, null, null, null, null,
                new LimitadorPorUsuario(2, Duration.ofHours(1), reloj), DatosLibroServiceImpl.PLAZO_BUSQUEDA_MS);

        assertThat(s.buscar(id)).isEmpty();
        assertThat(s.buscar(id)).isEmpty();
        assertThatThrownBy(() -> s.buscar(id)).isInstanceOf(ValidationException.class)
                .extracting("codigo").isEqualTo(CodigoError.DEMASIADAS_PETICIONES);
    }

    @Test
    @DisplayName("sin titulo ni ISBN no se busca (120)")
    void sinNada() {
        EjemplarRepository ejemplares = mock(EjemplarRepository.class);
        Obra obra = Obra.builder().id(UUID.randomUUID()).titulo(" ").isbn("12").build();
        when(ejemplares.delUsuario(any(), any())).thenReturn(Optional.of(Ejemplar.builder().obra(obra).build()));
        DatosLibroServiceImpl s = new DatosLibroServiceImpl(mock(OpenLibraryClient.class), ejemplares, null, null,
                null, null, null, new LimitadorPorUsuario(5, Duration.ofHours(1), Clock.systemUTC()),
                DatosLibroServiceImpl.PLAZO_BUSQUEDA_MS);
        assertThatThrownBy(() -> s.buscar(UUID.randomUUID())).isInstanceOf(ValidationException.class)
                .extracting("codigo").isEqualTo(CodigoError.DATO_INVALIDO);
    }

    @Test
    @DisplayName("revision 0.7.1: aplicar con portada tambien gasta del freno (descarga la portada)")
    void frenoAlAplicar() {
        EjemplarRepository ejemplares = mock(EjemplarRepository.class);
        OpenLibraryClient ol = mock(OpenLibraryClient.class);
        Obra obra = Obra.builder().id(UUID.randomUUID()).titulo("La casa del faro").build();
        UUID id = UUID.randomUUID();
        when(ejemplares.delUsuario(any(), any())).thenReturn(Optional.of(Ejemplar.builder().id(id).obra(obra).build()));
        DatosLibroServiceImpl s = new DatosLibroServiceImpl(ol, ejemplares, null, null, null, null, null,
                new LimitadorPorUsuario(0, Duration.ofHours(1), Clock.systemUTC()), DatosLibroServiceImpl.PLAZO_BUSQUEDA_MS);
        LibroSaveDTO datos = new LibroSaveDTO();
        datos.setId(id);
        AplicarDatosDTO dto = AplicarDatosDTO.builder().datos(datos).portadaId(42L).build();

        assertThatThrownBy(() -> s.aplicar(dto)).isInstanceOf(ValidationException.class)
                .extracting("codigo").isEqualTo(CodigoError.DEMASIADAS_PETICIONES);
        verify(ol, never()).portada(anyLong(), anyChar());
    }

    @Test
    @DisplayName("revision 0.7.1: pasado el plazo no se busca por titulo ni se piden miniaturas")
    void plazo() {
        EjemplarRepository ejemplares = mock(EjemplarRepository.class);
        OpenLibraryClient ol = mock(OpenLibraryClient.class);
        Obra obra = Obra.builder().id(UUID.randomUUID()).titulo("La casa del faro").isbn("9780306406157").build();
        UUID id = UUID.randomUUID();
        when(ejemplares.delUsuario(any(), any())).thenReturn(Optional.of(Ejemplar.builder().id(id).obra(obra).build()));
        when(ol.buscar(any(), isNull(), isNull(), anyInt(), anyLong())).thenReturn(List.of());
        DatosLibroServiceImpl s = new DatosLibroServiceImpl(ol, ejemplares, null, null, null, null, null,
                new LimitadorPorUsuario(5, Duration.ofHours(1), Clock.systemUTC()), 0);

        assertThat(s.buscar(id)).isEmpty();
        verify(ol, never()).buscar(isNull(), any(), any(), anyInt(), anyLong());
        verify(ol, never()).portada(anyLong(), anyChar());
    }

    @Test
    @DisplayName("revision 0.7.1: el mismo ISBN que ya tenia (aunque sea uno antiguo raro) no se valida al guardar")
    void mismoIsbn() {
        Obra obra = Obra.builder().id(UUID.randomUUID()).titulo("faro").isbn("84-376-0494").build();
        LibroSaveDTO dto = new LibroSaveDTO();
        dto.setTitulo("La casa del faro");
        dto.setIsbn("84-376-0494");
        assertThat(LibroServiceImpl.datosDeObra(obra, dto)).isTrue();
        assertThat(obra.getIsbn()).as("se queda como estaba").isEqualTo("84-376-0494");
        assertThat(LibroServiceImpl.mismoIsbn("978-0-306-40615-7", "9780306406157")).isTrue();

        LibroSaveDTO otro = new LibroSaveDTO();
        otro.setIsbn("pendiente");
        assertThatThrownBy(() -> LibroServiceImpl.datosDeObra(obra, otro)).isInstanceOf(ValidationException.class)
                .extracting("codigo").isEqualTo(CodigoError.DATO_INVALIDO);
    }
}
