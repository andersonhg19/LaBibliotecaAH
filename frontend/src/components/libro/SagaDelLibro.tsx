import React, { useEffect, useState } from 'react'

import { Pressable, StyleSheet, Text, View } from 'react-native'

import Icono from '@componentes/atoms/Icono'
import AppText from '@componentes/atoms/Text'
import Portada from '@componentes/estanteria/Portada'
import Hoja from '@componentes/molecules/Hoja'
import { useTheme } from '@contextos/ThemeContext'
import { ESTADOS } from '@logica/formato'
import { numeroDeSaga, ordenSaga, siguienteEnSaga, textoSaga } from '@logica/sagas'
import { librosService } from '@servicios/bibliotecaService'
import { fontSize, fuentes } from '@tema'
import { web } from '@tema/web'
import type { EjemplarDTO } from '@tipos'

interface Props {
  libro: EjemplarDTO
  alinear: 'left' | 'center'
  onAbrir: (id: string) => void
}

/** Todos tus libros de la saga (solo libros: los deseos no los tienes), en su orden. */
async function librosDeLaSaga(saga: string): Promise<EjemplarDTO[]> {
  const r = await librosService.todos({ pestana: 'TODO', sagas: [saga], orden: 'SAGA', size: 200 })
  if (!r.correct) throw new Error(r.message)
  return ordenSaga(r.object?.list ?? [])
}

const nombreEstado = (e: EjemplarDTO['estado']) => ESTADOS.find((x) => x.clave === e)?.nombre ?? ''

/*
 * 0.7.0 · LA SAGA EN LA FICHA: «Libro 2 · Episodios nacionales», que abre la saga en orden. Si este libro ya está
 * leído y tienes el siguiente sin leer, una línea discreta lo ofrece («Sigue: Marianela · Libro 2»).
 */
const SagaDelLibro: React.FC<Props> = ({ libro, alinear, onAbrir }) => {
  const { colors } = useTheme()
  const [abierta, setAbierta] = useState(false)
  const [saga, setSaga] = useState<EjemplarDTO[] | null>(null)
  const texto = textoSaga(libro)

  useEffect(() => {
    setSaga(null)
    if (!libro.saga) return
    let vivo = true
    librosDeLaSaga(libro.saga)
      .then((l) => vivo && setSaga(l))
      .catch((e) => console.warn('[ficha] la saga', e))
    return () => {
      vivo = false
    }
  }, [libro.saga, libro.id, libro.estado])

  if (!texto) return null
  const siguiente = libro.estado === 'LEIDO' && saga ? siguienteEnSaga(libro, saga) : null
  const abrir = (id: string) => {
    setAbierta(false)
    onAbrir(id)
  }

  return (
    <View style={[styles.caja, alinear === 'center' && styles.centrada]}>
      <Pressable
        onPress={() => setAbierta(true)}
        accessibilityRole="button"
        accessibilityLabel={`${texto}. Ver la saga`}
        testID="ficha-saga"
        style={[styles.enlace, web({ cursor: 'pointer' })]}
      >
        <Icono nombre="lomos" color={colors.primary} tamano={16} />
        <Text style={[styles.textoSaga, { color: colors.primary }]} numberOfLines={2}>
          {texto}
        </Text>
      </Pressable>
      {siguiente ? (
        <Pressable
          onPress={() => abrir(siguiente.id)}
          accessibilityRole="button"
          accessibilityLabel={`Sigue la saga con «${siguiente.titulo}»`}
          testID="ficha-saga-siguiente"
          style={[styles.enlace, web({ cursor: 'pointer' })]}
        >
          <Text style={[styles.siguiente, { color: colors.textSecondary }]} numberOfLines={2}>
            Sigue: <Text style={{ color: colors.text }}>«{siguiente.titulo}»</Text>
            {siguiente.numeroSaga != null ? ` · Libro ${numeroDeSaga(siguiente.numeroSaga)}` : ''}
          </Text>
          <Icono nombre="right" color={colors.textSecondary} tamano={16} />
        </Pressable>
      ) : null}
      <Hoja visible={abierta} titulo={libro.saga ?? 'Saga'} onCerrar={() => setAbierta(false)} testID="hoja-saga">
        {!saga ? (
          <AppText variant="caption">Cargando la saga…</AppText>
        ) : (
          <View style={styles.lista}>
            <AppText variant="caption" color={colors.textSecondary}>
              {saga.length === 1 ? 'Tienes 1 libro de esta saga.' : `Tienes ${saga.length} libros de esta saga.`}
            </AppText>
            {saga.map((l) => {
              const este = l.id === libro.id
              return (
                <Pressable
                  key={l.id}
                  onPress={() => (este ? setAbierta(false) : abrir(l.id))}
                  accessibilityRole="button"
                  accessibilityLabel={`${l.numeroSaga != null ? `Libro ${numeroDeSaga(l.numeroSaga)}: ` : ''}${l.titulo}. ${nombreEstado(l.estado)}${este ? '. Es este' : ''}`}
                  testID={`saga-libro-${l.id}`}
                  style={[
                    styles.fila,
                    { borderColor: este ? colors.primaryLight : colors.border },
                    web({ cursor: 'pointer' }),
                  ]}
                >
                  <Text style={[styles.numero, { color: colors.primary }]}>
                    {l.numeroSaga != null ? numeroDeSaga(l.numeroSaga) : '·'}
                  </Text>
                  <Portada libro={l} ancho={34} sombra={false} />
                  <View style={styles.textos}>
                    <Text style={[styles.titulo, { color: colors.text }]} numberOfLines={2}>
                      {l.titulo}
                    </Text>
                    <Text style={[styles.estado, { color: colors.textSecondary }]}>
                      {este ? 'Este libro' : nombreEstado(l.estado)}
                    </Text>
                  </View>
                </Pressable>
              )
            })}
          </View>
        )}
      </Hoja>
    </View>
  )
}

const styles = StyleSheet.create({
  caja: { gap: 2 },
  centrada: { alignItems: 'center' },
  enlace: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  textoSaga: { fontFamily: fuentes.uiMedia, fontSize: fontSize.sm, textDecorationLine: 'underline', flexShrink: 1 },
  siguiente: { fontFamily: fuentes.ui, fontSize: fontSize.sm, flexShrink: 1 },
  lista: { gap: 8 },
  fila: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 10,
    padding: 8,
    minHeight: 64,
  },
  numero: { width: 28, textAlign: 'center', fontFamily: fuentes.tituloNegrita, fontSize: fontSize.lg },
  textos: { flex: 1, gap: 2 },
  titulo: { fontFamily: fuentes.titulo, fontSize: fontSize.md },
  estado: { fontFamily: fuentes.ui, fontSize: fontSize.xs },
})

export default SagaDelLibro
