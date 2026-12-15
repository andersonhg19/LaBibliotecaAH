package com.bibliotecaah.auth.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.time.OffsetDateTime;

/**
 * Una sesion (un dispositivo) que su dueno cerro (V7, 0.7.2). El filtro JWT rechaza cualquier token con este
 * {@code sid}, vigente o en la gracia de renovacion. Se olvida pasado {@code hasta}.
 */
@Entity
@Table(name = "bah_auth_sesion_cerrada")
@Getter
@NoArgsConstructor
@AllArgsConstructor
public class SesionCerrada {

    @Id
    @Column(name = "sid", length = 36, nullable = false)
    private String sid;

    @Column(name = "usuario_id", nullable = false)
    private Long usuarioId;

    @Column(name = "hasta", nullable = false)
    private OffsetDateTime hasta;
}
