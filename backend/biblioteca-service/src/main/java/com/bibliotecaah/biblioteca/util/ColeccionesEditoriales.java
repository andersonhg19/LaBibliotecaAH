package com.bibliotecaah.biblioteca.util;

import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * (0.7.3) Lo que Open Library (o un catalogo) llama «serie» y en realidad es una COLECCION EDITORIAL: «Histórica»,
 * «Booket», «Bestseller», «Colección Austral»… No es una saga y nunca se pone como tal.
 *
 * <p>El ensayo de la 0.7.2 en produccion puso la «saga» «Histórica» a una novela: era la coleccion de la editorial.
 * Probado en {@code DatosAutomaticos073Test}.</p>
 */
public final class ColeccionesEditoriales {

    /** Nombres exactos (sin tildes ni mayusculas) que son colecciones, no sagas. */
    private static final Set<String> EXACTAS = Set.of("historica", "historicas", "novela historica", "booket", "bestseller",
            "best seller", "best sellers", "bestsellers", "debolsillo", "de bolsillo", "planeta", "austral", "destino",
            "alfaguara", "anagrama", "tusquets", "nube de tinta", "ediciones b", "zeta bolsillo", "punto de lectura",
            "serie negra", "novela negra", "novela", "novelas", "narrativa", "ficcion", "fiction", "literatura",
            "clasicos", "clasicos universales", "romantica", "juvenil", "infantil", "bolsillo", "pocket", "penguin classics",
            "vintage", "contemporanea", "autores espanoles e iberoamericanos", "volumen independiente", "ensayo",
            "biografias", "crimen y misterio", "thriller", "kindle", "ebook", "epub");
    /** Empieza asi: «Colección Austral», «Biblioteca Clásica», «Serie Negra 12», «Novela histórica»… */
    private static final List<String> PREFIJOS = List.of("coleccion ", "colección ", "biblioteca ", "serie negra",
            "novela ", "novelas ", "narrativa ", "clasicos ", "libros de ", "los libros de ", "edicion ", "ediciones ",
            "editorial ", "grandes ", "obras completas", "obra completa", "booket ", "planeta ", "debolsillo ",
            "best seller", "bestseller", "contemporanea ", "literatura ", "autores ", "premio ");

    private ColeccionesEditoriales() { }

    /** ¿Ese nombre de «serie» es una coleccion editorial (o vacio)? */
    public static boolean esColeccion(String serie) {
        if (serie == null || serie.isBlank()) return true;
        String n = CoincidenciaDeLibro.normalizar(serie).toLowerCase(Locale.ROOT).trim();
        if (n.isEmpty() || EXACTAS.contains(n)) return true;
        String bruto = serie.trim().toLowerCase(Locale.ROOT);
        for (String p : PREFIJOS) {
            if (n.startsWith(p) || bruto.startsWith(p)) return true;
        }
        return false;
    }
}
