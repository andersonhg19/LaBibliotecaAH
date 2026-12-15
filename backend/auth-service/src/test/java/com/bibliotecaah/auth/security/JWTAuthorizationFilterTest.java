package com.bibliotecaah.auth.security;

import com.auth0.jwt.JWT;
import com.auth0.jwt.JWTCreator;
import com.auth0.jwt.algorithms.Algorithm;
import com.bibliotecaah.auth.repository.EstadoDeSesion;
import com.bibliotecaah.auth.repository.SesionCerradaRepository;
import com.bibliotecaah.auth.repository.UserRepository;
import jakarta.servlet.FilterChain;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.security.core.context.SecurityContextHolder;

import java.io.PrintWriter;
import java.io.StringWriter;
import java.util.Date;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
@DisplayName("Filtro JWT de auth-service")
class JWTAuthorizationFilterTest {

    private static final String SECRETO = "test-secret-key";

    @Mock private SecParams secParams;
    @Mock private UserRepository usuarios;
    @Mock private SesionCerradaRepository sesionesCerradas;
    @Mock private HttpServletRequest request;
    @Mock private HttpServletResponse response;
    @Mock private FilterChain filterChain;

    private JWTAuthorizationFilter filter;
    private StringWriter cuerpo;

    @BeforeEach
    void setUp() throws Exception {
        filter = new JWTAuthorizationFilter(secParams, usuarios, sesionesCerradas);
        SecurityContextHolder.clearContext();
        when(secParams.getSecret()).thenReturn(SECRETO);
        cuerpo = new StringWriter();
        when(response.getWriter()).thenReturn(new PrintWriter(cuerpo));
    }

    @AfterEach
    void limpiar() {
        SecurityContextHolder.clearContext();
    }

    private static JWTCreator.Builder base(long userId) {
        return JWT.create().withSubject("ana@biblioteca.ah").withClaim("userId", userId)
                .withExpiresAt(new Date(System.currentTimeMillis() + 3_600_000));
    }

    private void conToken(String token) {
        when(request.getHeader("Authorization")).thenReturn("Bearer " + token);
    }

    private void cuenta(long id, boolean activa, int version) {
        when(usuarios.estadoDeSesion(id)).thenReturn(Optional.of(new EstadoDeSesion(activa, version)));
    }

    private void esperaRechazo(String mensaje) throws Exception {
        filter.doFilterInternal(request, response, filterChain);
        verify(response).setStatus(HttpServletResponse.SC_UNAUTHORIZED);
        verify(filterChain, never()).doFilter(request, response);
        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();
        assertThat(cuerpo.toString()).contains("\"errorCode\":401").contains(mensaje);
    }

    @Nested
    @DisplayName("Sin token")
    class SinToken {

        @Test
        @DisplayName("sin cabecera pasa sin autenticar")
        void sinCabecera() throws Exception {
            when(request.getHeader("Authorization")).thenReturn(null);
            filter.doFilterInternal(request, response, filterChain);
            verify(filterChain).doFilter(request, response);
            assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();
        }

        @Test
        @DisplayName("una cabecera que no es Bearer pasa sin autenticar")
        void noBearer() throws Exception {
            when(request.getHeader("Authorization")).thenReturn("Basic abc123");
            filter.doFilterInternal(request, response, filterChain);
            verify(filterChain).doFilter(request, response);
            assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();
        }
    }

    @Nested
    @DisplayName("Token valido y vigente")
    class Vigente {

        @Test
        @DisplayName("autentica con el correo, el userId en los detalles y los roles del claim")
        void autentica() throws Exception {
            cuenta(3L, true, 2);
            conToken(base(3L).withClaim("ver", 2).withArrayClaim("roles", new String[]{"ADMIN", "USER"})
                    .sign(Algorithm.HMAC256(SECRETO)));

            filter.doFilterInternal(request, response, filterChain);

            verify(filterChain).doFilter(request, response);
            var auth = SecurityContextHolder.getContext().getAuthentication();
            assertThat(auth.getPrincipal()).isEqualTo("ana@biblioteca.ah");
            assertThat(auth.getDetails()).isEqualTo(3L);
            assertThat(auth.getAuthorities()).extracting(a -> a.getAuthority()).containsExactly("ADMIN", "USER");
        }

        @Test
        @DisplayName("un token anterior a V4 (sin claim ver) vale como version 0 y sin roles")
        void tokenAntiguo() throws Exception {
            cuenta(4L, true, 0);
            conToken(base(4L).sign(Algorithm.HMAC256(SECRETO)));

            filter.doFilterInternal(request, response, filterChain);

            verify(filterChain).doFilter(request, response);
            assertThat(SecurityContextHolder.getContext().getAuthentication().getAuthorities()).isEmpty();
        }
    }

    @Nested
    @DisplayName("Token rechazado con 401 JSON")
    class Rechazado {

        @Test
        @DisplayName("firma invalida")
        void firmaInvalida() throws Exception {
            conToken("no-es-un-token");
            esperaRechazo("Sesión inválida o vencida");
            verify(response).setContentType("application/json;charset=UTF-8");
        }

        @Test
        @DisplayName("caducado")
        void caducado() throws Exception {
            conToken(JWT.create().withSubject("x").withClaim("userId", 1L)
                    .withExpiresAt(new Date(System.currentTimeMillis() - 1000)).sign(Algorithm.HMAC256(SECRETO)));
            esperaRechazo("Sesión inválida o vencida");
        }

        @Test
        @DisplayName("sin exp (QA SE-18)")
        void sinExp() throws Exception {
            conToken(JWT.create().withSubject("x").withClaim("userId", 1L).sign(Algorithm.HMAC256(SECRETO)));
            esperaRechazo("Sesión inválida o vencida");
        }

        @Test
        @DisplayName("sin userId (QA SE-18)")
        void sinUserId() throws Exception {
            conToken(JWT.create().withSubject("x").withExpiresAt(new Date(System.currentTimeMillis() + 60_000))
                    .sign(Algorithm.HMAC256(SECRETO)));
            esperaRechazo("Sesión inválida o vencida");
        }

        @Test
        @DisplayName("cuenta desactivada (QA SE-02)")
        void cuentaDesactivada() throws Exception {
            cuenta(3L, false, 0);
            conToken(base(3L).withClaim("ver", 0).sign(Algorithm.HMAC256(SECRETO)));
            esperaRechazo("Tu sesión ya no es válida");
        }

        @Test
        @DisplayName("version de sesion vieja: roles o clave cambiados (QA SE-02)")
        void versionVieja() throws Exception {
            cuenta(3L, true, 1);
            conToken(base(3L).withClaim("ver", 0).sign(Algorithm.HMAC256(SECRETO)));
            esperaRechazo("Tu sesión ya no es válida");
        }

        @Test
        @DisplayName("cuenta que ya no existe")
        void cuentaInexistente() throws Exception {
            when(usuarios.estadoDeSesion(9L)).thenReturn(Optional.empty());
            conToken(base(9L).sign(Algorithm.HMAC256(SECRETO)));
            esperaRechazo("Tu sesión ya no es válida");
        }
    }

    @Nested
    @DisplayName("0.7.2 (QA W-03): renovar con gracia un token caducado")
    class RenovarConGracia {

        private static final long DIA = 24L * 60 * 60 * 1000;

        private String caducadoHace(long ms, long userId, int version) {
            long exp = System.currentTimeMillis() - ms;
            return JWT.create().withSubject("ana@biblioteca.ah").withClaim("userId", userId).withClaim("ver", version)
                    .withIssuedAt(new Date(exp - DIA))
                    .withExpiresAt(new Date(exp)).sign(Algorithm.HMAC256(SECRETO));
        }

        private void pide(String metodo, String ruta) {
            when(secParams.getRenovarGraciaDias()).thenReturn(30L);
            when(secParams.getExpiredTime()).thenReturn(DIA);
            when(request.getMethod()).thenReturn(metodo);
            when(request.getRequestURI()).thenReturn(ruta);
        }

        @Test
        @DisplayName("caducado hace 2 dias, en POST /v1/auth/renovar y con la sesion vigente: pasa")
        void pasaEnRenovar() throws Exception {
            pide("POST", "/v1/auth/renovar");
            cuenta(3L, true, 2);
            conToken(caducadoHace(2 * DIA, 3L, 2));

            filter.doFilterInternal(request, response, filterChain);

            verify(filterChain).doFilter(request, response);
            assertThat(SecurityContextHolder.getContext().getAuthentication().getDetails()).isEqualTo(3L);
        }

        @Test
        @DisplayName("el mismo token en cualquier otra ruta: 401")
        void noEnOtraRuta() throws Exception {
            pide("POST", "/v1/auth/sesion");
            cuenta(3L, true, 2);
            conToken(caducadoHace(2 * DIA, 3L, 2));
            esperaRechazo("Sesión inválida o vencida");
        }

        @Test
        @DisplayName("caducado hace mas que la gracia: 401")
        void fueraDeLaGracia() throws Exception {
            pide("POST", "/v1/auth/renovar");
            cuenta(3L, true, 2);
            conToken(caducadoHace(31 * DIA, 3L, 2));
            esperaRechazo("Sesión inválida o vencida");
        }

        @Test
        @DisplayName("con la clave cambiada (version de sesion nueva) la gracia no salva: 401")
        void versionNueva() throws Exception {
            pide("POST", "/v1/auth/renovar");
            cuenta(3L, true, 3);
            conToken(caducadoHace(2 * DIA, 3L, 2));
            esperaRechazo("Tu sesión ya no es válida");
        }

        @Test
        @DisplayName("con la gracia en 0 no hay gracia")
        void sinGracia() throws Exception {
            pide("POST", "/v1/auth/renovar");
            when(secParams.getRenovarGraciaDias()).thenReturn(0L);
            cuenta(3L, true, 2);
            conToken(caducadoHace(1000, 3L, 2));
            esperaRechazo("Sesión inválida o vencida");
        }

        @Test
        @DisplayName("la firma sigue mandando: un token caducado con otra clave no pasa")
        void otraFirma() throws Exception {
            pide("POST", "/v1/auth/renovar");
            cuenta(3L, true, 2);
            conToken(JWT.create().withSubject("x").withClaim("userId", 3L).withClaim("ver", 2)
                    .withExpiresAt(new Date(System.currentTimeMillis() - DIA)).sign(Algorithm.HMAC256("otra")));
            esperaRechazo("Sesión inválida o vencida");
        }

        @Test
        @DisplayName("revision 0.7.2: un token emitido hace mas de vigencia + gracia no se renueva aunque su exp lo permita")
        void iatDemasiadoViejo() throws Exception {
            pide("POST", "/v1/auth/renovar");
            cuenta(3L, true, 2);
            long exp = System.currentTimeMillis() - 2 * DIA;
            conToken(JWT.create().withSubject("x").withClaim("userId", 3L).withClaim("ver", 2)
                    .withIssuedAt(new Date(exp - 40 * DIA)).withExpiresAt(new Date(exp))
                    .sign(Algorithm.HMAC256(SECRETO)));
            esperaRechazo("Sesión inválida o vencida");
        }

        @Test
        @DisplayName("revision 0.7.2: sin iat no hay gracia")
        void sinIat() throws Exception {
            pide("POST", "/v1/auth/renovar");
            cuenta(3L, true, 2);
            conToken(JWT.create().withSubject("x").withClaim("userId", 3L).withClaim("ver", 2)
                    .withExpiresAt(new Date(System.currentTimeMillis() - DIA)).sign(Algorithm.HMAC256(SECRETO)));
            esperaRechazo("Sesión inválida o vencida");
        }

        @Test
        @DisplayName("revision 0.7.2: un token caducado de una sesion cerrada no se renueva")
        void sesionCerradaSinGracia() throws Exception {
            pide("POST", "/v1/auth/renovar");
            cuenta(3L, true, 2);
            when(sesionesCerradas.existsById("s-1")).thenReturn(true);
            long exp = System.currentTimeMillis() - 2 * DIA;
            conToken(JWT.create().withSubject("x").withClaim("userId", 3L).withClaim("ver", 2).withClaim("sid", "s-1")
                    .withIssuedAt(new Date(exp - DIA)).withExpiresAt(new Date(exp)).sign(Algorithm.HMAC256(SECRETO)));
            esperaRechazo("Cerraste esta sesión");
        }
    }

    @Nested
    @DisplayName("revision 0.7.2: cerrar sesion por dispositivo (sid)")
    class SesionPorDispositivo {

        @Test
        @DisplayName("un token vigente de una sesion cerrada: 401 en cualquier ruta")
        void cerrada() throws Exception {
            cuenta(3L, true, 0);
            when(sesionesCerradas.existsById("s-9")).thenReturn(true);
            conToken(base(3L).withClaim("sid", "s-9").sign(Algorithm.HMAC256(SECRETO)));
            esperaRechazo("Cerraste esta sesión");
        }

        @Test
        @DisplayName("otra sesion de la misma cuenta sigue dentro y su sid queda en la peticion")
        void otraSigue() throws Exception {
            cuenta(3L, true, 0);
            when(sesionesCerradas.existsById("s-9")).thenReturn(true);
            conToken(base(3L).withClaim("sid", "s-10").sign(Algorithm.HMAC256(SECRETO)));
            filter.doFilterInternal(request, response, filterChain);
            verify(filterChain).doFilter(request, response);
            verify(request).setAttribute(JWTAuthorizationFilter.ATRIBUTO_SID, "s-10");
        }
    }
}
