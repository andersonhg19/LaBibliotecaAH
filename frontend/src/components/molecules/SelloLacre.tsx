import React, { useState } from 'react'

import { StyleSheet, Text, View } from 'react-native'

import { type Sello, estamparPrimeraVez } from '@logica/sello'
import { fontSize, fuentes } from '@tema'
import { paleta } from '@tema/colors'
import { web } from '@tema/web'

/** La tinta del sello: latón claro sobre el lacre burdeos (se mide en las pruebas de contraste). */
export const TINTA_LACRE = '#F3DC97'

/*
 * 0.6.1: EL SELLO DE LACRE de la ficha de un leído. Un disco burdeos con el
 * canto irregular del lacre, un filete de latón y «Leído / oct 2026». La
 * primera vez que se ve, se estampa (`bah-lacre`: escala y giro, 260 ms); con
 * «Reducir movimiento», ya está puesto. Para el lector de pantalla no existe:
 * la línea de fechas de al lado ya lo dice entero.
 */
const SelloLacre: React.FC<{ id: string; sello: Sello }> = ({ id, sello }) => {
  const [estampar] = useState(() => estamparPrimeraVez(id))
  return (
    <View
      aria-hidden
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      testID="ficha-sello-lacre"
      style={[
        styles.sello,
        { backgroundColor: paleta.burdeos },
        web({
          transform: 'rotate(-6deg)',
          backgroundImage:
            'radial-gradient(circle at 34% 28%, rgba(255,255,255,0.22), rgba(255,255,255,0) 42%), radial-gradient(circle at 70% 78%, rgba(0,0,0,0.35), rgba(0,0,0,0) 55%)',
          boxShadow:
            '0 0 0 2px #5A1823, 2px 3px 0 -1px #5A1823, -2px 2px 0 -1px #5A1823, 0 4px 8px rgba(0,0,0,0.35), inset 0 0 0 4px rgba(0,0,0,0.12)',
          ...(estampar
            ? { animationName: 'bah-lacre', animationDuration: '260ms', animationTimingFunction: 'ease-out' }
            : {}),
        }),
      ]}
    >
      <View style={[styles.aro, { borderColor: 'rgba(243,220,151,0.55)' }]}>
        <Text style={[styles.leido, { color: TINTA_LACRE }]}>Leído</Text>
        <Text style={[styles.fecha, { color: TINTA_LACRE }]}>
          {sello.mes} {sello.anio}
        </Text>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  sello: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center' },
  aro: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  leido: { fontFamily: fuentes.tituloCursiva, fontSize: fontSize.sm, lineHeight: 17 },
  fecha: { fontFamily: fuentes.uiMedia, fontSize: fontSize.xs, lineHeight: 16, fontVariant: ['lining-nums'] },
})

export default SelloLacre
