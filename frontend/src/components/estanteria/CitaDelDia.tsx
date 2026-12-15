import React, { useEffect, useState } from 'react'

import { Pressable, StyleSheet, Text, View } from 'react-native'

import AsyncStorage from '@react-native-async-storage/async-storage'

import { useAuth } from '@contextos/AuthContext'
import { usePreferencias } from '@contextos/PreferenciasContext'
import { exigir } from '@hooks/useCarga'
import { ordenarAnotaciones } from '@logica/anotaciones'
import { fechaCasa } from '@logica/estadisticas'
import {
  CITAS_RECIENTES,
  type CitaDelDia as Cita,
  PREFIJO_CITA_DEL_DIA,
  citasCandidatas,
  elegirCitaDelDia,
  librosDelDia,
} from '@logica/notas'
import { anotacionesService, librosService } from '@servicios/bibliotecaService'
import { fontSize, fuentes } from '@tema'
import { paleta } from '@tema/colors'
import { fibraPapel } from '@tema/madera'
import { SOMBRA } from '@tema/materiales'
import { web } from '@tema/web'

/*
 * 0.7.1 · LA CITA DEL DÍA (el repaso de Readwise): bajo el atril, una tira de papel con una de TUS citas, la misma
 * todo el día y otra al siguiente, sin repetir las recientes. Tocarla abre el lector en ese lugar. Sin citas no
 * aparece nada; se oculta en Ajustes → Tus citas.
 *
 * Se guarda en el dispositivo (por usuario) la cita de hoy y las que ya salieron: en el resto del día la entrada
 * no vuelve a pedir nada. Para elegirla solo se miran las notas de unos pocos libros (barajados con la fecha).
 */

interface Guardado {
  cita: Cita | null
  recientes: string[]
}

export const claveCitaDelDia = (userId: string | undefined) => `${PREFIJO_CITA_DEL_DIA}${userId ?? 'anon'}`

const leerGuardado = (json: string | null): Guardado => {
  try {
    const g = json ? JSON.parse(json) : null
    return {
      cita: g?.cita && typeof g.cita.texto === 'string' ? g.cita : null,
      recientes: Array.isArray(g?.recientes) ? g.recientes.filter((x: unknown) => typeof x === 'string') : [],
    }
  } catch {
    return { cita: null, recientes: [] }
  }
}

/** La cita de hoy: la guardada si es de hoy; si no, se elige (y se guarda) entre las notas de unos pocos libros. */
export async function cargarCitaDelDia(userId: string | undefined, ahora: Date = new Date()): Promise<Cita | null> {
  const clave = claveCitaDelDia(userId)
  const dia = fechaCasa(ahora)
  const guardado = leerGuardado(await AsyncStorage.getItem(clave).catch(() => null))
  if (guardado.cita?.dia === dia) return guardado.cita
  const libros =
    exigir(await librosService.todos({ pestana: 'TODO', conNotas: true, orden: 'ULTIMO_ABIERTO', page: 0, size: 100 }))
      ?.list ?? []
  if (!libros.length) return null
  const res = await Promise.allSettled(
    librosDelDia(libros, dia).map(async (libro) => ({
      libro,
      notas: ordenarAnotaciones(exigir(await anotacionesService.todas(libro.id)) ?? []),
    })),
  )
  const grupos = res.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))
  const cita = elegirCitaDelDia(citasCandidatas(grupos), dia, guardado.recientes)
  if (cita) {
    const recientes = [cita.anotacionId, ...guardado.recientes.filter((x) => x !== cita.anotacionId)].slice(
      0,
      CITAS_RECIENTES,
    )
    await AsyncStorage.setItem(clave, JSON.stringify({ cita, recientes })).catch(() => {})
  }
  return cita
}

interface Props {
  onIr: (c: Cita) => void
  /** Cambia al volver a la entrada: si hoy aún no había cita (sin notas), se vuelve a mirar. */
  version?: number
}

const CitaDelDia: React.FC<Props> = ({ onIr, version }) => {
  const { user } = useAuth()
  const { prefs, cargadas } = usePreferencias()
  const [cita, setCita] = useState<Cita | null>(null)
  const activa = cargadas && prefs.citaDelDia

  useEffect(() => {
    /* Revisión 0.7.1: la de la cuenta anterior (u otro día) se quita ya; si la nueva no carga, no se ve otra. */
    setCita(null)
    if (!activa) return
    let vivo = true
    cargarCitaDelDia(user?.userId)
      .then((c) => vivo && setCita(c))
      .catch((e) => console.warn('[entrada] cita del día', e))
    return () => {
      vivo = false
    }
  }, [activa, user?.userId, version])

  if (!activa || !cita) return null
  return (
    <Pressable
      onPress={() => onIr(cita)}
      accessibilityRole="button"
      accessibilityLabel={`Cita del día, de «${cita.titulo}»: ${cita.texto}. Ir al lugar`}
      testID="cita-del-dia"
      style={({ pressed }) => [
        styles.tira,
        pressed && { opacity: 0.85 },
        web({
          cursor: 'pointer',
          backgroundImage: `${fibraPapel}, linear-gradient(180deg, ${paleta.marfil}, ${paleta.pergamino})`,
          boxShadow: SOMBRA[1],
          animationName: 'bah-llega',
          animationDuration: '420ms',
          animationFillMode: 'both',
        }),
      ]}
    >
      <Text style={styles.cita} numberOfLines={3}>
        «{cita.texto}»
      </Text>
      <View style={styles.pie}>
        <Text style={styles.libro} numberOfLines={1}>
          — {cita.titulo}
        </Text>
        <Text style={styles.enlace}>Ir al lugar ›</Text>
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  tira: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 560,
    marginBottom: 14,
    paddingHorizontal: 16,
    paddingVertical: 10,
    minHeight: 44,
    gap: 4,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: paleta.laton,
    backgroundColor: paleta.pergamino,
  },
  cita: {
    fontFamily: fuentes.lectura,
    fontStyle: 'italic',
    fontSize: fontSize.sm,
    lineHeight: 21,
    color: paleta.robleOscuro,
  },
  pie: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  libro: { flex: 1, fontFamily: fuentes.tituloCursiva, fontSize: fontSize.sm, color: paleta.robleOscuro },
  enlace: {
    fontFamily: fuentes.uiSemi,
    fontSize: fontSize.xs,
    color: paleta.robleOscuro,
    textDecorationLine: 'underline',
  },
})

export default CitaDelDia
