package com.bibliotecaah.auth.repository;

import com.bibliotecaah.auth.entity.Page;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface PageRepository extends JpaRepository<Page, Long> {

    List<Page> findAllByModuleIdOrderBySortOrderAsc(Long moduleId);
}
