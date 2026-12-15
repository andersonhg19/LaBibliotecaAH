import React, { useEffect, useMemo, useState } from 'react'

import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native'

import Button from '@componentes/atoms/Button'
import Chip from '@componentes/atoms/Chip'
import Icono from '@componentes/atoms/Icono'
import AppText from '@componentes/atoms/Text'
import Portada from '@componentes/estanteria/Portada'
import Hoja from '@componentes/molecules/Hoja'
import { useTheme } from '@contextos/ThemeContext'
import { useToast } from '@contextos/ToastContext'
import { useAccionUnica } from '@hooks/useAccionUnica'
import {
  type ClaveDato,
  type DatoComparado,
  compararDatos,
  cuerpoAplicar,
  marcadosAlEmpezar,
  resumenCandidato,
} from '@logica/datosLibro'
import { librosService } from '@servicios/bibliotecaService'
import { fontSize, fuentes, spacing } from '@tema'
import { placaActiva } from '@tema/materiales'
import { web } from '@tema/web'
import type { CandidatoDatosDTO, EjemplarDTO, SugerenciaDatosDTO } from '@tipos'
import { estadoElegible } from '@utils/aria'
import { MENSAJES, mensajeDelServidor } from '@utils/mensajes'

interface Props {
  visible: boolean
  libro: EjemplarDTO
  onCerrar: () => void
  onAplicado: (l: EjemplarDTO) => void
  /** 0.7.2: lo que se encontró solo (sin buscar otra vez); con «Descartar» en lugar de «Cancelar». */
  sugerencia?: SugerenciaDatosDTO
  onDescartar?: () => void
}

type Estado =
  { fase: 'buscando' } | { fase: 'error'; mensaje: string } | { fase: 'listo'; candidatos: CandidatoDatosDTO[] }

/*
 * 0.7.0 · «BUSCAR DATOS» en Open Library. Se buscan al abrir (solo viaja el ISBN, o el título y el autor), se elige
 * el candidato y, dato a dato, qué se aplica viendo el antes y el después. Nada se guarda hasta «Aplicar».
 */
const BuscarDatos: React.FC<Props> = ({ visible, libro, onCerrar, onAplicado, sugerencia, onDescartar }) => {
  const { colors } = useTheme()
  const { showToast } = useToast()
  const [estado, setEstado] = useState<Estado>({ fase: 'buscando' })
  const [elegido, setElegido] = useState(0)
  const [marcados, setMarcados] = useState<Set<ClaveDato>>(new Set())
  const [intento, setIntento] = useState(0)

  useEffect(() => {
    if (!visible) return
    if (sugerencia) {
      setEstado({ fase: 'listo', candidatos: [sugerencia.candidato] })
      setElegido(0)
      return
    }
    let vivo = true
    setEstado({ fase: 'buscando' })
    librosService
      .buscarDatos(libro.id)
      .then((r) => {
        if (!r.correct) throw Object.assign(new Error(r.message), { codigo: r.errorCode })
        if (vivo) {
          setEstado({ fase: 'listo', candidatos: r.object ?? [] })
          setElegido(0)
        }
      })
      .catch((e) => {
        if (vivo) setEstado({ fase: 'error', mensaje: mensajeDelServidor(e, MENSAJES.errorGuardar) })
      })
    return () => {
      vivo = false
    }
    // Se busca al abrir y al reintentar; el libro no cambia con la hoja abierta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, intento])

  const candidato = estado.fase === 'listo' ? estado.candidatos[elegido] : undefined
  const datos = useMemo(() => (candidato ? compararDatos(libro, candidato) : []), [libro, candidato])
  useEffect(() => setMarcados(marcadosAlEmpezar(datos)), [datos])

  const alternar = (clave: ClaveDato) =>
    setMarcados((m) => {
      const n = new Set(m)
      if (n.has(clave)) n.delete(clave)
      else n.add(clave)
      return n
    })

  const { ejecutar: aplicar, ejecutando } = useAccionUnica(async () => {
    if (!candidato || !marcados.size) return
    try {
      const r = await librosService.aplicarDatos(cuerpoAplicar(libro.id, candidato, marcados))
      if (!r.correct) throw Object.assign(new Error(r.message), { codigo: r.errorCode })
      showToast('success', MENSAJES.datosAplicados, r.object.titulo)
      onAplicado(r.object)
      onCerrar()
    } catch (e) {
      showToast('error', MENSAJES.errorGuardar, mensajeDelServidor(e, MENSAJES.errorGuardar))
    }
  })

  const n = marcados.size
  const pie =
    estado.fase === 'listo' && datos.length ? (
      <>
        {sugerencia && onDescartar ? (
          <Button
            title="Descartar"
            variant="secondary"
            onPress={onDescartar}
            style={styles.flex}
            testID="datos-descartar"
          />
        ) : (
          <Button title="Cancelar" variant="secondary" onPress={onCerrar} style={styles.flex} />
        )}
        <Button
          title={n ? `Aplicar ${n} ${n === 1 ? 'dato' : 'datos'}` : 'Elige qué aplicar'}
          onPress={aplicar}
          loading={ejecutando}
          disabled={!n}
          style={styles.flex}
          testID="datos-aplicar"
        />
      </>
    ) : undefined

  return (
    <Hoja
      visible={visible}
      titulo={sugerencia ? 'Datos encontrados' : 'Buscar datos'}
      onCerrar={onCerrar}
      testID="hoja-buscar-datos"
      pie={pie}
    >
      {sugerencia ? (
        <AppText variant="caption" color={colors.textSecondary} testID="datos-motivo">
          {sugerencia.motivo}. Revisa antes de aplicar: nada cambia hasta que lo digas.
        </AppText>
      ) : null}
      {estado.fase === 'buscando' ? (
        <View style={styles.centro} accessibilityLiveRegion="polite">
          <ActivityIndicator color={colors.primary} />
          <AppText variant="caption">Buscando «{libro.titulo}» en Open Library…</AppText>
        </View>
      ) : null}
      {estado.fase === 'error' ? (
        <View style={styles.centro}>
          <AppText variant="body" color={colors.textSecondary} align="center">
            {estado.mensaje}
          </AppText>
          <Button title="Reintentar" variant="outline" onPress={() => setIntento((i) => i + 1)} />
        </View>
      ) : null}
      {estado.fase === 'listo' && !estado.candidatos.length ? (
        <AppText variant="body" color={colors.textSecondary} testID="datos-sin-candidatos">
          {MENSAJES.sinCandidatos}
        </AppText>
      ) : null}
      {estado.fase === 'listo' && estado.candidatos.length > 1 ? (
        <View style={styles.candidatos} accessibilityRole="radiogroup" accessibilityLabel="Ediciones encontradas">
          {estado.candidatos.map((c, i) => (
            <Chip
              key={c.clave ?? i}
              etiqueta={resumenCandidato(c, i)}
              rol="radio"
              activo={i === elegido}
              onPress={() => setElegido(i)}
              testID={`datos-candidato-${i}`}
            />
          ))}
        </View>
      ) : null}
      {candidato && !datos.length ? (
        <AppText variant="body" color={colors.textSecondary}>
          Open Library no sabe nada que no tenga ya este libro.
        </AppText>
      ) : null}
      {candidato && datos.length ? (
        <View style={styles.lista}>
          <AppText variant="caption" color={colors.textSecondary}>
            Marca lo que quieres usar. Lo que rellena un hueco ya viene marcado; lo que cambiaría algo escrito, no.
          </AppText>
          {datos.map((d) => (
            <FilaDato
              key={d.clave}
              dato={d}
              marcado={marcados.has(d.clave)}
              onPress={() => alternar(d.clave)}
              portada={
                d.clave === 'portada' ? (
                  <View style={styles.portadas}>
                    {d.antes ? <Portada libro={libro} ancho={56} sombra={false} /> : null}
                    {d.antes ? <Icono nombre="right" color={colors.textSecondary} tamano={16} /> : null}
                    <Image
                      source={{ uri: candidato.portadaMiniatura ?? undefined }}
                      style={styles.miniatura}
                      accessibilityLabel="Portada de Open Library"
                      accessibilityIgnoresInvertColors
                    />
                  </View>
                ) : null
              }
            />
          ))}
          <AppText variant="caption" color={colors.textSecondary}>
            Datos de Open Library (openlibrary.org).
          </AppText>
        </View>
      ) : null}
    </Hoja>
  )
}

/** Un dato: su casilla, el antes tachado (si lo hay) y el después. */
const FilaDato: React.FC<{ dato: DatoComparado; marcado: boolean; onPress: () => void; portada: React.ReactNode }> = ({
  dato,
  marcado,
  onPress,
  portada,
}) => {
  const { colors, isDark } = useTheme()
  const larga = dato.clave === 'sinopsis'
  return (
    <Pressable
      onPress={onPress}
      {...estadoElegible('checkbox', marcado)}
      accessibilityLabel={`${dato.etiqueta}: ${dato.despues}${dato.antes ? ` (ahora: ${dato.antes})` : ''}`}
      testID={`dato-${dato.clave}`}
      style={[
        styles.dato,
        { borderColor: marcado ? colors.primaryLight : colors.border },
        marcado && web(placaActiva(isDark)),
        web({ cursor: 'pointer' }),
      ]}
    >
      <View style={[styles.casilla, { borderColor: colors.primary }, marcado && { backgroundColor: colors.primary }]}>
        {marcado ? <Icono nombre="check" color={colors.background} tamano={14} /> : null}
      </View>
      <View style={styles.textos}>
        <Text style={[styles.etiqueta, { color: colors.textSecondary }]}>{dato.etiqueta}</Text>
        {portada ?? (
          <>
            {dato.antes ? (
              <Text
                style={[styles.antes, { color: colors.textSecondary }]}
                numberOfLines={larga ? 2 : 1}
                accessibilityElementsHidden
              >
                {dato.antes}
              </Text>
            ) : null}
            <Text style={[styles.despues, { color: colors.text }]} numberOfLines={larga ? 5 : 3}>
              {dato.despues}
            </Text>
          </>
        )}
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  centro: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.lg },
  candidatos: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  lista: { gap: 8 },
  dato: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
  },
  casilla: {
    width: 22,
    height: 22,
    borderRadius: 5,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  textos: { flex: 1, gap: 2 },
  etiqueta: { fontFamily: fuentes.uiMedia, fontSize: fontSize.xs },
  antes: { fontFamily: fuentes.ui, fontSize: fontSize.sm, textDecorationLine: 'line-through' },
  despues: { fontFamily: fuentes.uiMedia, fontSize: fontSize.sm, lineHeight: 20 },
  portadas: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  miniatura: { width: 56, height: 84, borderRadius: 3 },
})

export default BuscarDatos
