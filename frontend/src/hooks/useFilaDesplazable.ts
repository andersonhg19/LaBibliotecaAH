import { useState } from 'react'

import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from 'react-native'

import { web } from '@tema/web'

/** El borde derecho se funde con lo que haya detrás (madera o papel), sin pintar color. */
const mascaraDerecha = {
  maskImage: 'linear-gradient(90deg, #000 calc(100% - 40px), transparent)',
  WebkitMaskImage: 'linear-gradient(90deg, #000 calc(100% - 40px), transparent)',
}

/**
 * Una fila horizontal que se desplaza avisa de que sigue: su borde derecho se
 * desvanece SOLO si queda algo a la derecha (QA RW-05). Devuelve lo que hay que
 * pasarle al ScrollView horizontal.
 */
export function useFilaDesplazable() {
  const [fila, setFila] = useState({ ancho: 0, contenido: 0, x: 0 })
  const desvanecer = fila.contenido > fila.ancho + 2 && fila.x + fila.ancho < fila.contenido - 2
  return {
    desvanecer,
    estiloMascara: desvanecer ? web(mascaraDerecha) : undefined,
    propsFila: {
      onLayout: (e: LayoutChangeEvent) => {
        const w = e.nativeEvent.layout.width
        setFila((f) => (Math.abs(f.ancho - w) > 1 ? { ...f, ancho: w } : f))
      },
      onContentSizeChange: (w: number) => setFila((f) => (Math.abs(f.contenido - w) > 1 ? { ...f, contenido: w } : f)),
      onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
        const x = e.nativeEvent.contentOffset.x
        setFila((f) => (Math.abs(f.x - x) > 4 ? { ...f, x } : f))
      },
      scrollEventThrottle: 64,
    },
  }
}
