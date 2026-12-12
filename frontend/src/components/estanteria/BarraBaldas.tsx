import React, { useEffect, useState } from 'react'

import { Pressable, StyleSheet, Text, View } from 'react-native'

import Button from '@componentes/atoms/Button'
import Chip from '@componentes/atoms/Chip'
import Icono from '@componentes/atoms/Icono'
import Spinner from '@componentes/atoms/Spinner'
import AppText from '@componentes/atoms/Text'
import Hoja from '@componentes/molecules/Hoja'
import SeccionFacetas from '@componentes/molecules/SeccionFacetas'
import Segmentos from '@componentes/molecules/Segmentos'
import { useTheme } from '@contextos/ThemeContext'
import { AGRUPACIONES, Agrupacion, ORDENES_BALDAS, PreferenciasEstanteria } from '@logica/agrupar'
import { alternar, chipsActivos, contarFiltros, limpiarFiltros } from '@logica/filtros'
import { librosService } from '@servicios/bibliotecaService'
import { fontSize, fuentes } from '@tema'
import { paleta } from '@tema/colors'
import { web } from '@tema/web'
import type { FacetasDTO } from '@tipos'

interface Props {
  prefs: PreferenciasEstanteria
  onCambiar: (p: PreferenciasEstanteria) => void
  /** Cambia al recargar la biblioteca: las facetas se vuelven a pedir al abrir la hoja. */
  version: number
}

/*
 * SOBRE LAS BALDAS, POCO Y CLARO (sin saturar). 0.6.0: ya no va encima del
 * atril (se comía ~60 px antes del primer libro) sino justo antes de las
 * baldas, que es lo que gobierna, y en UNA pastilla pequeña: «Colecciones ▾»
 * (o «Géneros · 2 filtros ▾»). Cómo agrupar, cómo ordenar y por quién filtrar
 * viven en la hoja, que se elige rara vez. Los filtros activos se siguen viendo
 * como chips con su ✕, los mismos del catálogo (chipsActivos, Chip).
 */
const BarraBaldas: React.FC<Props> = ({ prefs, onCambiar, version }) => {
  const { colors, isDark } = useTheme()
  const [hoja, setHoja] = useState(false)
  const [facetas, setFacetas] = useState<FacetasDTO | null>(null)
  const { filtros } = prefs
  const chips = chipsActivos(filtros)
  const n = contarFiltros(filtros)
  const poner = (p: Partial<PreferenciasEstanteria>) => onCambiar({ ...prefs, ...p })
  const nombre = AGRUPACIONES.find((a) => a.clave === prefs.agrupar)?.nombre ?? 'Colecciones'

  /* Las facetas de los libros, cada vez que se abre la hoja (un género nuevo aparece sin recargar). */
  useEffect(() => {
    if (!hoja) return
    let vivo = true
    librosService
      .facetas('TODO')
      .then((r) => {
        if (vivo && r.correct) setFacetas(r.object)
      })
      .catch((e) => console.warn('[estanteria] facetas', e))
    return () => {
      vivo = false
    }
  }, [hoja, version])

  return (
    <View style={styles.barra} testID="barra-baldas">
      <Pressable
        onPress={() => setHoja(true)}
        accessibilityRole="button"
        accessibilityLabel={`Baldas por ${nombre.toLowerCase()}${n ? `, ${n} ${n === 1 ? 'filtro' : 'filtros'}` : ''}. Cambiar`}
        aria-haspopup="dialog"
        testID="filtrar-estanteria"
        style={({ pressed }) => [
          styles.pastilla,
          {
            borderColor: n ? colors.primary : 'rgba(201,162,39,0.55)',
            backgroundColor: isDark ? 'rgba(20,10,4,0.35)' : 'rgba(251,247,238,0.92)',
          },
          web({ cursor: 'pointer' }),
          pressed && { opacity: 0.75 },
        ]}
      >
        <Icono nombre={n ? 'filtro' : 'lomos'} color={isDark ? colors.primary : paleta.cedro} tamano={16} />
        <Text style={[styles.pastillaTexto, { color: isDark ? colors.text : paleta.robleOscuro }]} numberOfLines={1}>
          {nombre}
          {n ? ` · ${n} ${n === 1 ? 'filtro' : 'filtros'}` : ''}
        </Text>
        <Icono nombre="down" color={isDark ? colors.textMuted : paleta.nogal} tamano={14} />
      </Pressable>
      {chips.length ? (
        <View style={styles.chips} testID="chips-estanteria">
          {chips.map((c) => (
            <Chip key={c.clave} etiqueta={c.etiqueta} quitable onPress={() => poner({ filtros: c.quitar(filtros) })} />
          ))}
          {chips.length > 1 ? (
            <Chip
              etiqueta="Quitar todos"
              quitable
              accessibilityLabel="Quitar todos los filtros de la estantería"
              onPress={() => poner({ filtros: limpiarFiltros(filtros) })}
            />
          ) : null}
        </View>
      ) : null}

      <Hoja visible={hoja} titulo="La estantería" onCerrar={() => setHoja(false)} testID="hoja-estanteria">
        <View style={styles.seccion}>
          <AppText variant="label">Baldas por</AppText>
          <Segmentos<Agrupacion>
            etiqueta="Agrupar las baldas por"
            valor={prefs.agrupar}
            onCambiar={(agrupar) => poner({ agrupar })}
            opciones={AGRUPACIONES.map((a) => ({ ...a, testID: `agrupar-${a.clave}` }))}
            testID="agrupar-baldas"
          />
        </View>
        {prefs.agrupar !== 'COLECCIONES' ? (
          <View style={styles.seccion}>
            <AppText variant="label">Orden de las baldas</AppText>
            <View style={styles.chips}>
              {ORDENES_BALDAS.map((o) => (
                <Chip
                  key={o.clave}
                  rol="radio"
                  etiqueta={o.nombre}
                  activo={prefs.orden === o.clave}
                  onPress={() => poner({ orden: o.clave })}
                  testID={`orden-baldas-${o.clave}`}
                />
              ))}
            </View>
          </View>
        ) : null}
        {!facetas ? (
          <Spinner />
        ) : (
          <>
            <SeccionFacetas
              titulo="Autor"
              valores={facetas.autores.slice(0, 30).map((x) => x.nombre)}
              activos={filtros.autores}
              onAlternar={(v) => poner({ filtros: { ...filtros, autores: alternar(filtros.autores, v) } })}
            />
            <SeccionFacetas
              titulo="Género"
              valores={facetas.generos.map((x) => x.nombre)}
              activos={filtros.generos}
              onAlternar={(v) => poner({ filtros: { ...filtros, generos: alternar(filtros.generos, v) } })}
            />
            <SeccionFacetas
              titulo="Formato"
              valores={facetas.formatos.map((x) => x.nombre)}
              activos={filtros.formatos}
              onAlternar={(v) => poner({ filtros: { ...filtros, formatos: alternar(filtros.formatos, v) } })}
            />
          </>
        )}
        <View style={styles.botones}>
          <Button
            title="Quitar filtros"
            variant="secondary"
            disabled={!n}
            onPress={() => poner({ filtros: limpiarFiltros(filtros) })}
            style={styles.flex}
          />
          <Button title="Ver la estantería" onPress={() => setHoja(false)} style={styles.flex} />
        </View>
      </Hoja>
    </View>
  )
}

const styles = StyleSheet.create({
  barra: { paddingHorizontal: 14, gap: 6, marginBottom: 6, alignItems: 'flex-start' },
  pastilla: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderRadius: 22,
  },
  pastillaTexto: { fontFamily: fuentes.uiMedia, fontSize: fontSize.xs, fontVariant: ['lining-nums'] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  seccion: { gap: 6 },
  botones: { flexDirection: 'row', gap: 10, marginTop: 8 },
  flex: { flex: 1 },
})

export default BarraBaldas
