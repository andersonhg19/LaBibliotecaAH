package com.bibliotecaah.auth.repository;

import com.bibliotecaah.auth.entity.SesionCerrada;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;

/** Sesiones cerradas por dispositivo (V7, 0.7.2). */
public interface SesionCerradaRepository extends JpaRepository<SesionCerrada, String> {

    /** Las que ya no hace falta recordar: ningun token de esa sesion puede usarse ni renovarse. */
    @Modifying
    @Transactional
    @Query("DELETE FROM SesionCerrada s WHERE s.hasta < :ahora")
    int olvidarVencidas(@Param("ahora") OffsetDateTime ahora);
}
