import React, { useEffect, useRef, useState } from 'react'

import { StyleProp, Text, TextStyle } from 'react-native'

import { esWeb, reducirMovimiento } from '@tema/web'

/*
 * UNA CIFRA QUE CUENTA HASTA SU VALOR (magia de la UI). Las cifras de «Tus
 * lecturas» suben de 0 a lo que son en 0,8 s, frenando al final (como un
 * cuentakilómetros). Solo en la web; con «Reducir movimiento» (o en nativo y
 * en las pruebas) se ve el valor final desde el principio. El lector de
 * pantalla lo lee del contenedor, que lleva el valor final.
 */

export const DURACION_CIFRA_MS = 800

/** La curva: sale rápido y frena (ease-out cúbica). Pura. */
export const frenar = (t: number): number => 1 - (1 - Math.max(0, Math.min(1, t))) ** 3

/** El valor que toca a los `ms` de empezar, entero. Pura. */
export function valorEn(ms: number, valor: number, duracion = DURACION_CIFRA_MS): number {
  return Math.round(valor * frenar(ms / duracion))
}

interface Props {
  valor: number
  formato?: (n: number) => string
  style?: StyleProp<TextStyle>
  testID?: string
}

const CifraViva: React.FC<Props> = ({ valor, formato = String, style, testID }) => {
  const animar = esWeb && typeof requestAnimationFrame === 'function' && !reducirMovimiento()
  const [visto, setVisto] = useState(animar ? 0 : valor)
  const desde = useRef<number | null>(null)
  useEffect(() => {
    if (!animar) {
      setVisto(valor)
      return
    }
    let id = 0
    desde.current = null
    const paso = (t: number) => {
      desde.current ??= t
      const transcurrido = t - desde.current
      setVisto(valorEn(transcurrido, valor))
      if (transcurrido < DURACION_CIFRA_MS) id = requestAnimationFrame(paso)
    }
    id = requestAnimationFrame(paso)
    return () => cancelAnimationFrame(id)
  }, [valor, animar])
  return (
    <Text style={style} testID={testID}>
      {formato(visto)}
    </Text>
  )
}

export default CifraViva
