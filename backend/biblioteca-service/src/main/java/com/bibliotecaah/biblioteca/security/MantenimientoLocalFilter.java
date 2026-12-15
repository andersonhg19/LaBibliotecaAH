package com.bibliotecaah.biblioteca.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.net.InetAddress;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.List;

/**
 * (0.7.2) Mantenimiento desde DENTRO del contenedor, sin contraseña de admin: una peticion a /v1/admin/** que llega
 * desde la propia maquina del servicio (127.0.0.1 / ::1, o sea, {@code docker exec ... wget http://127.0.0.1})
 * con la cabecera {@value #CABECERA} igual al SECRET del servicio cuenta como ADMIN (usuario 0, «mantenimiento»).
 *
 * Desde fuera del contenedor (gateway, red de docker, el puerto publicado) la direccion remota nunca es la de
 * loopback, asi que esto no abre nada: alli sigue haciendo falta un token con el rol ADMIN. El SECRET no sale del
 * contenedor (el script de ops/ lo lee de su propio entorno). Comparacion en tiempo constante.
 */
@Slf4j
public class MantenimientoLocalFilter extends OncePerRequestFilter {

    static final String CABECERA = "X-Mantenimiento";
    static final long USUARIO_MANTENIMIENTO = 0L;

    private final byte[] secreto;

    public MantenimientoLocalFilter(String secreto) {
        this.secreto = secreto.getBytes(StandardCharsets.UTF_8);
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return request.getHeader(CABECERA) == null
                || !request.getRequestURI().startsWith(request.getContextPath() + "/v1/admin/");
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        boolean local = esLoopback(request.getRemoteAddr());
        boolean clave = MessageDigest.isEqual(secreto, request.getHeader(CABECERA).getBytes(StandardCharsets.UTF_8));
        if (local && clave) {
            UsernamePasswordAuthenticationToken auth = new UsernamePasswordAuthenticationToken("mantenimiento", null,
                    List.of(new SimpleGrantedAuthority(SecurityConfig.ADMIN)));
            auth.setDetails(USUARIO_MANTENIMIENTO);
            SecurityContextHolder.getContext().setAuthentication(auth);
            log.info("Mantenimiento local: {} {}", request.getMethod(), request.getRequestURI());
        } else {
            log.warn("Cabecera {} rechazada en {} (local: {}, clave correcta: {})", CABECERA, request.getRequestURI(),
                    local, clave);
        }
        chain.doFilter(request, response);
    }

    static boolean esLoopback(String ip) {
        if (ip == null || ip.isBlank() || !ip.matches("[0-9a-fA-F:.]+")) return false;
        try {
            return InetAddress.getByName(ip).isLoopbackAddress();
        } catch (UnknownHostException e) {
            return false;
        }
    }
}
