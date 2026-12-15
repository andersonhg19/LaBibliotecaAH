package com.bibliotecaah.auth.controller;

import com.bibliotecaah.auth.dto.output.ResultDTO;
import com.bibliotecaah.auth.security.JWTAuthorizationFilter;
import com.bibliotecaah.auth.service.CierreDeSesion;
import com.bibliotecaah.auth.util.SecurityUtils;
import io.swagger.v3.oas.annotations.Operation;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** «Cerrar sesión» en un dispositivo (0.7.2, revision). */
@RestController
@RequestMapping("/v1/auth")
public class CierreDeSesionController {

    private final CierreDeSesion cierre;

    public CierreDeSesionController(CierreDeSesion cierre) {
        this.cierre = cierre;
    }

    @Operation(summary = "Cierra la sesion de este dispositivo",
            description = "Apunta la sesion (claim sid) del token: desde ese momento ningun token de esa sesion vale, "
                    + "ni una copia ni uno caducado dentro de la gracia de /renovar. Los demas dispositivos de la "
                    + "cuenta siguen dentro. Un token anterior a la 0.7.2 (sin sid) no tiene nada que apuntar: "
                    + "responde false y caduca solo.")
    @PostMapping(value = "/cerrar-sesion", produces = "application/json")
    public ResponseEntity<ResultDTO> cerrarSesion(HttpServletRequest http) {
        Object sid = http.getAttribute(JWTAuthorizationFilter.ATRIBUTO_SID);
        boolean cerrada = cierre.cerrar(SecurityUtils.getAuthenticatedUserId(), sid == null ? null : sid.toString());
        return ResponseEntity.ok(new ResultDTO(cerrada));
    }
}
