package com.bibliotecaah.biblioteca.unitarias;

import com.bibliotecaah.biblioteca.client.TallerClient;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.headerDoesNotExist;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

@DisplayName("TallerClient (auditoria 2026-12): al taller va el X-Request-Id, nunca el token del usuario")
class TallerClientTest {

    @AfterEach
    void limpiar() {
        RequestContextHolder.resetRequestAttributes();
    }

    @Test
    @DisplayName("propaga X-Request-Id y no reenvia Authorization")
    void sinToken() {
        MockHttpServletRequest peticion = new MockHttpServletRequest();
        peticion.addHeader(HttpHeaders.AUTHORIZATION, "Bearer secreto");
        peticion.addHeader("X-Request-Id", "abc-123");
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(peticion));

        RestClient.Builder constructor = RestClient.builder().baseUrl("http://taller");
        MockRestServiceServer servidor = MockRestServiceServer.bindTo(constructor).build();
        servidor.expect(requestTo("http://taller/voces"))
                .andExpect(header("X-Request-Id", "abc-123"))
                .andExpect(headerDoesNotExist(HttpHeaders.AUTHORIZATION))
                .andRespond(withSuccess("[{\"id\":\"edge.x\"}]", MediaType.APPLICATION_JSON));

        assertThat(new TallerClient(constructor.build()).voces()).hasSize(1);
        servidor.verify();
    }
}
