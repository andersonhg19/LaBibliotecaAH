package com.bibliotecaah.biblioteca.enums;

/**
 * En que punto de la lectura esta el ejemplar.
 *
 * (0.5.4) SIN_ESTADO es lo que tiene un libro recien llegado: nadie ha dicho aun que hacer con el. POR_LEER pasa a
 * ser una eleccion (la lista de lo que quieres tener a mano para leer pronto, sin descargar nada). Los POR_LEER que
 * ya existian se quedan como estan (V10 no toca datos).
 *
 * (0.5.5) PARA_DESPUES: pendientes de menor interes, apartados de POR_LEER (lo que si vas a leer pronto). Tampoco
 * se predescarga ni tiene balda en la entrada; se ve con su pestana del catalogo. Cuenta como "sin empezar".
 */
public enum EstadoLectura {
    POR_LEER, PARA_DESPUES, LEYENDO, LEIDO, ABANDONADO, SIN_ESTADO;

    /** Aun sin empezar (sin estado, por leer o para despues): el primer avance de verdad lo mete en LEYENDO. */
    public boolean sinEmpezar() {
        return this == SIN_ESTADO || this == POR_LEER || this == PARA_DESPUES;
    }
}
