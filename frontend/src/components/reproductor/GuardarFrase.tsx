import React, { useCallback, useEffect, useRef, useState } from 'react'

import { Pressable, StyleSheet, Text, View } from 'react-native'

import Button from '@componentes/atoms/Button'
import Icono from '@componentes/atoms/Icono'
import Input from '@componentes/atoms/Input'
import Hoja from '@componentes/molecules/Hoja'
import { cargarFrasesCapitulo } from '@componentes/reproductor/useFrasesCapitulo'
import { useTheme } from '@contextos/ThemeContext'
import { useToastOpcional } from '@contextos/ToastContext'
import { motor } from '@contextos/VozContext'
import { mensajeDeError } from '@hooks/useCarga'
import { anotacionDeFrase, fraseGuardable } from '@logica/guardarFrase'
import { capituloDeFrase } from '@logica/tiempos'
import { anotacionesService } from '@servicios/bibliotecaService'
import { fontSize, fuentes } from '@tema'
import { paleta } from '@tema/colors'
import { fibraPapel } from '@tema/madera'
import { SOMBRA } from '@tema/materiales'
import { web } from '@tema/web'
import type { AnotacionDTO } from '@tipos'
import { esquemaNota, validar } from '@validaciones/index'

/*
 * 0.6.2 · «GUARDAR ESTA FRASE» desde el reproductor, el mini reproductor, el modo cine y «Ver texto».
 *
 * Un toque guarda lo que se acaba de oír (motor.fraseOida) SIN pausar la voz; luego una tira de papel ofrece
 * «Nota» (una hoja para escribirla sin salir) y «Deshacer» durante unos segundos. Sin red no hay cola de notas:
 * se avisa y la voz sigue donde iba.
 */

export const TEXTOS_GUARDAR_FRASE = {
  boton: 'Guardar frase',
  etiqueta: 'Guardar la frase que acabas de oír',
  guardada: 'Frase guardada',
  marcador: 'Marcador guardado',
  error: 'No se pudo guardar la frase',
  aunNo: 'Aún no suena ninguna frase que guardar',
  yaEsta: 'Esa frase ya está guardada',
  quitada: 'Quitada.',
  nota: 'Nota',
  tituloNota: 'Tu nota',
}

/** Cuánto se ofrece «Nota · Deshacer» tras guardar. */
export const AVISO_FRASE_MS = 8000

export function useGuardarFrase(ejemplarId: string | null, archivoId: string | null) {
  const { showToast } = useToastOpcional()
  const { colors } = useTheme()
  const [hecha, setHecha] = useState<AnotacionDTO | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [nota, setNota] = useState<string | null>(null)
  const [errorNota, setErrorNota] = useState<string | undefined>()
  const enCurso = useRef(false)
  /** La última frase guardada desde aquí (se olvida al deshacerla). */
  const ultima = useRef<string | null>(null)

  /* La tira se va sola (no mientras se escribe la nota). */
  useEffect(() => {
    if (!hecha || nota != null) return
    const t = setTimeout(() => setHecha(null), AVISO_FRASE_MS)
    return () => clearTimeout(t)
  }, [hecha, nota])

  /** Guarda `fraseId` (o la que se acaba de oír). Devuelve si se guardó. */
  const guardar = useCallback(
    async (fraseId?: string): Promise<boolean> => {
      if (!ejemplarId || enCurso.current) return false
      const oida = fraseId ? { fraseId, actualId: fraseId, capitulo: capituloDeFrase(fraseId) } : motor.fraseOida()
      /* Mientras carga el capítulo no hay frase sonando: se dice, en vez de un botón que no hace nada. */
      if (!oida || oida.capitulo < 0) {
        showToast('info', TEXTOS_GUARDAR_FRASE.aunNo)
        return false
      }
      enCurso.current = true
      setOcupado(true)
      try {
        const frases = archivoId ? await cargarFrasesCapitulo(archivoId, oida.capitulo).catch(() => null) : null
        const elegida = fraseGuardable(oida.fraseId, oida.actualId, frases)
        if (!elegida) {
          showToast('info', TEXTOS_GUARDAR_FRASE.aunNo)
          return false
        }
        /* Dos toques seguidos sobre la misma frase no la guardan dos veces. */
        if (ultima.current === elegida) {
          showToast('info', TEXTOS_GUARDAR_FRASE.yaEsta)
          return false
        }
        const r = await anotacionesService.guardar(
          anotacionDeFrase(
            ejemplarId,
            capituloDeFrase(elegida) >= 0 ? capituloDeFrase(elegida) : oida.capitulo,
            elegida,
            frases,
          ),
        )
        if (!r.correct) throw new Error(r.message)
        ultima.current = elegida
        setHecha(r.object)
        return true
      } catch (e) {
        showToast('error', TEXTOS_GUARDAR_FRASE.error, mensajeDeError(e))
        return false
      } finally {
        enCurso.current = false
        setOcupado(false)
      }
    },
    [ejemplarId, archivoId, showToast],
  )

  const deshacer = async () => {
    const a = hecha
    if (!a?.id) return
    setHecha(null)
    ultima.current = null
    const r = await anotacionesService.borrar(a.id).catch(() => null)
    if (r?.correct) showToast('info', TEXTOS_GUARDAR_FRASE.quitada)
    else showToast('error', TEXTOS_GUARDAR_FRASE.error, r?.message)
  }

  const guardarNota = async () => {
    const a = hecha
    const texto = (nota ?? '').trim()
    if (!a) return
    if (!texto) return setNota(null)
    const v = validar(esquemaNota, { nota: texto })
    setErrorNota(v.errores.nota)
    if (!v.ok) return
    setOcupado(true)
    try {
      const r = await anotacionesService.guardar({ ...a, tipo: 'NOTA', nota: texto })
      if (!r.correct) throw new Error(r.message)
      showToast('success', 'Nota guardada')
      setNota(null)
      setHecha(null)
    } catch (e) {
      showToast('error', TEXTOS_GUARDAR_FRASE.error, mensajeDeError(e))
    } finally {
      setOcupado(false)
    }
  }

  const aviso = hecha ? (
    <View
      style={[
        styles.aviso,
        { backgroundColor: paleta.pergamino, borderColor: paleta.laton },
        web({
          backgroundImage: `${fibraPapel}, linear-gradient(180deg, ${paleta.marfil}, ${paleta.pergamino})`,
          boxShadow: SOMBRA[1],
          animationName: 'bah-llega',
          animationDuration: '260ms',
          animationFillMode: 'both',
        }),
      ]}
      testID="aviso-frase-guardada"
    >
      <Text style={styles.avisoTexto} accessibilityLiveRegion="polite" numberOfLines={2}>
        {hecha.tipo === 'MARCADOR' ? TEXTOS_GUARDAR_FRASE.marcador : TEXTOS_GUARDAR_FRASE.guardada}
      </Text>
      {hecha.tipo !== 'MARCADOR' ? (
        <Pressable
          onPress={() => setNota(hecha.nota ?? '')}
          accessibilityRole="button"
          accessibilityLabel="Añadir una nota a la frase guardada"
          testID="frase-nota"
          style={({ pressed }) => [styles.nota, pressed ? { opacity: 0.6 } : null, web({ cursor: 'pointer' })]}
        >
          <Icono nombre="lapiz" color={paleta.robleOscuro} tamano={16} />
          <Text style={styles.notaTexto}>{TEXTOS_GUARDAR_FRASE.nota}</Text>
        </Pressable>
      ) : null}
      <Button
        title="Deshacer"
        size="small"
        variant="secondary"
        onPress={deshacer}
        accessibilityLabel="Deshacer: quitar la frase guardada"
        testID="frase-deshacer"
      />
    </View>
  ) : null

  const hojaNota = (
    <Hoja
      visible={nota != null && !!hecha}
      titulo={TEXTOS_GUARDAR_FRASE.tituloNota}
      onCerrar={() => setNota(null)}
      testID="hoja-nota-frase"
    >
      {hecha?.textoCitado ? <Text style={[styles.cita, { color: colors.text }]}>«{hecha.textoCitado}»</Text> : null}
      <Input
        label="Tu nota"
        value={nota ?? ''}
        onChangeText={setNota}
        multiline
        error={errorNota}
        placeholder="Lo que te dijo esta frase"
        testID="frase-nota-texto"
      />
      <Button
        title="Guardar la nota"
        icono="check"
        loading={ocupado}
        onPress={guardarNota}
        testID="frase-nota-guardar"
      />
    </Hoja>
  )

  return { guardar, ocupado, aviso, hojaNota }
}

const styles = StyleSheet.create({
  aviso: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 14,
    paddingRight: 6,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    alignSelf: 'center',
    maxWidth: 560,
    width: '100%',
  },
  avisoTexto: { flex: 1, fontFamily: fuentes.uiMedia, fontSize: fontSize.sm, color: paleta.robleOscuro },
  nota: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 10 },
  notaTexto: {
    fontFamily: fuentes.uiSemi,
    fontSize: fontSize.sm,
    color: paleta.robleOscuro,
    textDecorationLine: 'underline',
  },
  cita: { fontFamily: fuentes.lectura, fontSize: fontSize.md, fontStyle: 'italic' },
})
