package com.bibliotecaah.auth.security;

import com.auth0.jwt.JWT;
import com.auth0.jwt.algorithms.Algorithm;
import com.bibliotecaah.auth.entity.Role;
import com.bibliotecaah.auth.entity.User;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.util.Date;
import java.util.List;
import java.util.UUID;

/**
 * El unico sitio que firma tokens: login, renovacion y cambio de contrasena.
 *
 * Claims: sub (correo), userId, name, roles (solo los activos) y, desde V4,
 * "ver" = version de sesion de la cuenta (QA SE-02). Siempre con exp y, desde
 * 0.4.0 (auditoria BK-08), con iat: permite un dia invalidar "lo emitido antes de X".
 */
@Component
public class EmisorDeTokens {

    public static final String CLAIM_VERSION = "ver";
    /** 0.7.2: identificador de la sesion (un inicio de sesion = un dispositivo); se conserva al renovar. */
    public static final String CLAIM_SESION = "sid";

    private final SecParams secParams;
    private final Clock reloj;

    @org.springframework.beans.factory.annotation.Autowired
    public EmisorDeTokens(SecParams secParams) {
        this(secParams, Clock.systemUTC());
    }

    EmisorDeTokens(SecParams secParams, Clock reloj) {
        this.secParams = secParams;
        this.reloj = reloj;
    }

    /** Roles que se firman: los activos, ordenados. */
    public static List<String> rolesActivos(User user) {
        return user.getRoles().stream()
                .filter(rol -> Boolean.TRUE.equals(rol.getActive()))
                .map(Role::getName)
                .sorted()
                .toList();
    }

    /** Un token de una sesion NUEVA (login). */
    public String emitir(User user, List<String> roles) {
        return emitir(user, roles, null);
    }

    /**
     * Un token de la sesion {@code sid} (al renovar se conserva la del token que se renueva, para que «Cerrar
     * sesión» en ese dispositivo la mate entera). Sin sid (login o token anterior a la 0.7.2), una nueva.
     */
    public String emitir(User user, List<String> roles, String sid) {
        String sesion = sid == null || sid.isBlank() ? UUID.randomUUID().toString() : sid;
        return JWT.create()
                .withSubject(user.getEmail())
                .withClaim("userId", user.getId())
                .withClaim("name", user.getName())
                .withArrayClaim("roles", roles.toArray(new String[0]))
                .withClaim(CLAIM_VERSION, user.getVersionSesion() == null ? 0 : user.getVersionSesion())
                .withClaim(CLAIM_SESION, sesion)
                .withIssuedAt(new Date(reloj.millis()))
                .withExpiresAt(new Date(reloj.millis() + secParams.getExpiredTime()))
                .sign(Algorithm.HMAC256(secParams.getSecret()));
    }
}
