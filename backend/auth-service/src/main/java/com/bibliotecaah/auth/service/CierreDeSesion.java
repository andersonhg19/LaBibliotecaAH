package com.bibliotecaah.auth.service;

import com.bibliotecaah.auth.entity.SesionCerrada;
import com.bibliotecaah.auth.repository.SesionCerradaRepository;
import com.bibliotecaah.auth.security.SecParams;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;

/**
 * Cierra una sesion (un dispositivo) apuntando su sid (V7, 0.7.2). Se recuerda hasta el ultimo momento en que un
 * token de esa sesion podria usarse o renovarse (vigencia + gracia de renovacion) y, de paso, se olvidan las vencidas.
 */
@Slf4j
@Service
public class CierreDeSesion {

    private final SesionCerradaRepository sesiones;
    private final SecParams secParams;
    private final Clock reloj;

    @org.springframework.beans.factory.annotation.Autowired
    public CierreDeSesion(SesionCerradaRepository sesiones, SecParams secParams) {
        this(sesiones, secParams, Clock.systemUTC());
    }

    CierreDeSesion(SesionCerradaRepository sesiones, SecParams secParams, Clock reloj) {
        this.sesiones = sesiones;
        this.secParams = secParams;
        this.reloj = reloj;
    }

    /** @return true si se apunto la sesion; false si el token no traia sid (anterior a la 0.7.2) */
    @Transactional
    public boolean cerrar(Long usuarioId, String sid) {
        OffsetDateTime ahora = OffsetDateTime.now(reloj).withOffsetSameInstant(ZoneOffset.UTC);
        sesiones.olvidarVencidas(ahora);
        if (usuarioId == null || sid == null || sid.isBlank()) return false;
        long vigenciaMs = secParams.getExpiredTime() == null ? 0 : secParams.getExpiredTime();
        long graciaDias = secParams.getRenovarGraciaDias() == null ? 0 : Math.max(0, secParams.getRenovarGraciaDias());
        OffsetDateTime hasta = ahora.plus(java.time.Duration.ofMillis(vigenciaMs)).plusDays(graciaDias).plusDays(1);
        sesiones.save(new SesionCerrada(sid, usuarioId, hasta));
        log.info("Sesion cerrada por su dueno (usuario {})", usuarioId);
        return true;
    }
}
