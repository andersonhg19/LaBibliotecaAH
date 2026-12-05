package com.bibliotecaah.biblioteca.repository;

import com.bibliotecaah.biblioteca.entity.Carpeta;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

/** (v1.6) Carpetas del archivador. Toda consulta va filtrada por el usuario. */
public interface CarpetaRepository extends JpaRepository<Carpeta, UUID> {

    List<Carpeta> findByUsuarioId(Long usuarioId);

    Optional<Carpeta> findByIdAndUsuarioId(UUID id, Long usuarioId);
}
