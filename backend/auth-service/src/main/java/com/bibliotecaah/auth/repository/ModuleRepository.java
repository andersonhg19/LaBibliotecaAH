package com.bibliotecaah.auth.repository;

import com.bibliotecaah.auth.entity.Module;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ModuleRepository extends JpaRepository<Module, Long> {
}
