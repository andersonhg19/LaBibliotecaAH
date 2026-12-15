package com.bibliotecaah.auth.security;

import com.auth0.jwt.JWT;
import com.auth0.jwt.JWTVerifier;
import com.auth0.jwt.algorithms.Algorithm;
import com.auth0.jwt.exceptions.JWTDecodeException;
import com.auth0.jwt.exceptions.JWTVerificationException;
import com.auth0.jwt.exceptions.TokenExpiredException;
import com.auth0.jwt.interfaces.DecodedJWT;
import com.bibliotecaah.auth.repository.UserRepository;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;

@Slf4j
@Component
public class JWTAuthorizationFilter extends OncePerRequestFilter {

    private static final String BEARER = "Bearer ";
    private static final String AUTHORIZATION = "Authorization";
    private static final String CLAIM_USER_ID = "userId";
    private static final String CLAIM_ROLES = "roles";
    static final String RUTA_RENOVAR = "/v1/auth/renovar";

    static final String TOKEN_INVALIDO =
            "{\"correct\":false,\"message\":\"Sesión inválida o vencida. Vuelve a iniciar sesión.\",\"errorCode\":401}";
    static final String SESION_REVOCADA =
            "{\"correct\":false,\"message\":\"Tu sesión ya no es válida (la cuenta cambió o se desactivó). "
                    + "Vuelve a iniciar sesión.\",\"errorCode\":401}";

    private final SecParams secParams;
    private final UserRepository usuarios;

    public JWTAuthorizationFilter(SecParams secParams, UserRepository usuarios) {
        this.secParams = secParams;
        this.usuarios = usuarios;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        String authHeader = request.getHeader(AUTHORIZATION);

        if (authHeader == null || !authHeader.startsWith(BEARER)) {
            filterChain.doFilter(request, response);
            return;
        }

        DecodedJWT decodedJWT;
        String token = authHeader.substring(BEARER.length());
        try {
            /* exp y userId obligatorios (QA SE-18): un token sin caducidad o sin
               dueno no lo emite nunca este servicio. */
            /* iat no se exige "en el pasado" (validacion web 0.4.0, V-NUEVO-2): con un reloj que se
               corrige hacia atras (VM de Docker, NTP), un token recien emitido quedaba "del futuro" y se
               rechazaba sin log. iat es informativo (BK-08); exp si se comprueba. */
            JWTVerifier verifier = JWT.require(Algorithm.HMAC256(secParams.getSecret()))
                    .withClaimPresence("exp")
                    .withClaimPresence(CLAIM_USER_ID)
                    .ignoreIssuedAt()
                    .build();
            decodedJWT = verifier.verify(token);
        } catch (TokenExpiredException e) {
            decodedJWT = renovacionConGracia(request, token);
            if (decodedJWT == null) {
                log.warn("Token rechazado en {} {}: {}", request.getMethod(), request.getRequestURI(), motivo(e));
                rechazar(response, TOKEN_INVALIDO);
                return;
            }
            log.info("Renovacion con gracia: token caducado el {} (usuario {})",
                    decodedJWT.getExpiresAt(), decodedJWT.getClaim(CLAIM_USER_ID).asLong());
        } catch (JWTVerificationException e) {
            log.warn("Token rechazado en {} {}: {}", request.getMethod(), request.getRequestURI(), motivo(e));
            rechazar(response, TOKEN_INVALIDO);
            return;
        }

        Long userId = decodedJWT.getClaim(CLAIM_USER_ID).asLong();
        Integer version = decodedJWT.getClaim(EmisorDeTokens.CLAIM_VERSION).asInt();

        /* QA SE-02: una firma valida no basta. Si la cuenta se desactivo o su
           version de sesion subio (roles o clave cambiados), el token muere ya,
           no a los 10 dias. Es una consulta por clave primaria: auth-service
           recibe pocas peticiones y aqui no hace falta cache. */
        boolean vigente = userId != null && usuarios.estadoDeSesion(userId)
                .map(estado -> estado.admite(version))
                .orElse(false);
        if (!vigente) {
            log.warn("Token rechazado en {} {}: sesion revocada o cuenta inactiva (usuario {}, ver {})",
                    request.getMethod(), request.getRequestURI(), userId, version);
            rechazar(response, SESION_REVOCADA);
            return;
        }

        /* Las autoridades salen del claim "roles", que firma auth-service al
           dar el token. Un token sin el claim entra sin permisos de
           administracion. */
        Collection<GrantedAuthority> autoridades = new ArrayList<>();
        List<String> roles = decodedJWT.getClaim(CLAIM_ROLES).asList(String.class);
        if (roles != null) {
            roles.forEach(rol -> autoridades.add(new SimpleGrantedAuthority(rol)));
        }

        UsernamePasswordAuthenticationToken authentication =
                new UsernamePasswordAuthenticationToken(decodedJWT.getSubject(), null, autoridades);
        /* La identidad sale del token (claim userId) y de ningun otro sitio;
           SecurityUtils la reparte al resto del servicio. */
        authentication.setDetails(userId);
        SecurityContextHolder.getContext().setAuthentication(authentication);

        filterChain.doFilter(request, response);
    }

    /**
     * 0.7.2 (QA W-03): RENOVAR CON GRACIA. El token dura 24 h y /renovar exigia uno vigente, asi que quien no abria
     * la app en un dia tenia que volver a escribir la clave. Solo para {@code POST /v1/auth/renovar}, un token con
     * firma buena que caduco hace menos de {@code renovar-gracia-dias} se acepta; la version de sesion y la cuenta
     * activa se comprueban despues igual que siempre (cambiar la clave o desactivar la cuenta lo sigue matando).
     * Ninguna otra ruta lo acepta: con el token caducado solo se puede pedir uno nuevo.
     *
     * @return el token decodificado, o null si no cabe la gracia
     */
    DecodedJWT renovacionConGracia(HttpServletRequest request, String token) {
        Long dias = secParams.getRenovarGraciaDias();
        String uri = request.getRequestURI();
        if (dias == null || dias <= 0 || !"POST".equalsIgnoreCase(request.getMethod())
                || uri == null || !uri.endsWith(RUTA_RENOVAR)) {
            return null;
        }
        try {
            return JWT.require(Algorithm.HMAC256(secParams.getSecret()))
                    .withClaimPresence("exp")
                    .withClaimPresence(CLAIM_USER_ID)
                    .ignoreIssuedAt()
                    .acceptExpiresAt(dias * 24 * 60 * 60)
                    .build()
                    .verify(token);
        } catch (JWTVerificationException e) {
            return null;
        }
    }

    /**
     * El tipo de rechazo, sin el token: la clase de la excepcion y, salvo en las de formato (cuyo mensaje
     * puede copiar trozos del token decodificado), su mensaje (firma, caducidad, claim que falta...).
     */
    static String motivo(JWTVerificationException e) {
        String tipo = e.getClass().getSimpleName();
        if (e instanceof JWTDecodeException || e.getMessage() == null) return tipo;
        return tipo + " (" + e.getMessage() + ")";
    }

    private static void rechazar(HttpServletResponse response, String cuerpo) throws IOException {
        SecurityContextHolder.clearContext();
        response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
        response.setContentType("application/json;charset=UTF-8");
        response.setCharacterEncoding("UTF-8");
        response.getWriter().write(cuerpo);
    }
}
