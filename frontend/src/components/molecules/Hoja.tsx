import React, { useEffect, useId, useMemo, useRef } from 'react'

import {
  Animated,
  Modal,
  PanResponder,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native'

import AppText from '@componentes/atoms/Text'
import { BotonIcono } from '@componentes/molecules/Encabezado'
import { useTheme } from '@contextos/ThemeContext'
import { hoja as materialHoja } from '@tema/materiales'
import { web } from '@tema/web'

interface Props {
  visible: boolean
  titulo: string
  onCerrar: () => void
  children: React.ReactNode
  /** Ancho máximo en escritorio. */
  ancho?: number
  testID?: string
  /** Opcional: la ref del cuerpo desplazable (para llevar a la vista lo elegido al abrir). */
  refScroll?: React.Ref<ScrollView>
  /** 0.6.0: lo que queda FIJO al pie, fuera del desplazamiento (p. ej. «Limpiar» y «Ver 7 libros» de los filtros). */
  pie?: React.ReactNode
}

/*
 * Una hoja que sube desde abajo en el teléfono y una ventana centrada en el
 * PC. Papel sobre madera: el borde de arriba lleva un filete de latón.
 *
 * Accesible (UX5-05): el diálogo se llama como su título, el velo de detrás
 * cierra al tocarlo pero NO es una parada de Tab (no recibe el foco), y al
 * abrir el foco va al título de la hoja, dentro de ella.
 */

/** El velo: cierra al tocarlo, sin ser un botón que el teclado tenga que atravesar. */
export const Velo: React.FC<{ onCerrar: () => void; testID?: string }> = ({ onCerrar, testID = 'velo' }) => (
  <View
    style={StyleSheet.absoluteFill}
    aria-hidden
    accessible={false}
    importantForAccessibility="no-hide-descendants"
    onStartShouldSetResponder={() => true}
    onResponderRelease={onCerrar}
    testID={testID}
  />
)

/** Al abrir, el foco al elemento `id` (el título), sin contorno de ratón. */
export function useFocoInicial(visible: boolean, id: string) {
  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof document === 'undefined') return
    const t = setTimeout(() => {
      const el = document.getElementById(id)
      if (!el) return
      if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1')
      el.focus({ preventScroll: true })
    }, 60)
    return () => clearTimeout(t)
  }, [visible, id])
}
/**
 * 0.6.1: ¿el arrastre hacia abajo cierra la hoja? Si bajó un cuarto de la hoja (al menos 80 px) o se soltó con
 * un tirón rápido hacia abajo. Un arrastre corto y lento la devuelve a su sitio.
 */
export const debeCerrarHoja = (dy: number, vy: number, alto: number) =>
  dy >= Math.max(80, alto * 0.25) || (vy > 0.9 && dy > 24)

/** El arrastre de la hoja empieza solo si el dedo va claramente hacia abajo (no un desplazamiento lateral). */
export const empiezaArrastreHoja = (dx: number, dy: number) => dy > 8 && Math.abs(dy) > Math.abs(dx) * 1.5

/*
 * 0.6.1: TIRAR PARA CERRAR. En el teléfono la hoja se puede bajar con el dedo
 * desde el asa y la cabecera (no desde el contenido: así no se pelea con el
 * desplazamiento de dentro). Sigue al dedo y, al soltar, o se cierra o vuelve.
 * El botón «Cerrar» sigue ahí para quien no quiera arrastrar.
 */
function useTirarParaCerrar(activo: boolean, alto: number, onCerrar: () => void, visible: boolean) {
  const desp = useRef(new Animated.Value(0)).current
  const cerrar = useRef(onCerrar)
  cerrar.current = onCerrar
  /* Al volver a abrirse, la hoja empieza en su sitio (no donde quedó al bajarla). */
  useEffect(() => {
    if (visible) desp.setValue(0)
  }, [visible, desp])
  const gestos = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => activo && empiezaArrastreHoja(g.dx, g.dy),
        onPanResponderMove: (_, g) => desp.setValue(Math.max(0, g.dy)),
        onPanResponderRelease: (_, g) => {
          if (debeCerrarHoja(g.dy, g.vy, alto)) {
            /* Termina de bajar desde donde la dejó el dedo y entonces se cierra: sin volver arriba de golpe. */
            Animated.timing(desp, { toValue: alto, duration: 180, useNativeDriver: false }).start(() =>
              cerrar.current(),
            )
          } else Animated.spring(desp, { toValue: 0, useNativeDriver: false, bounciness: 6 }).start()
        },
        onPanResponderTerminate: () => Animated.spring(desp, { toValue: 0, useNativeDriver: false }).start(),
      }),
    [activo, alto, desp],
  )
  return { desp, gestos: activo ? gestos.panHandlers : {} }
}

const Hoja: React.FC<Props> = ({ visible, titulo, onCerrar, children, ancho = 560, testID, refScroll, pie }) => {
  const { colors, isDark } = useTheme()
  const { width, height } = useWindowDimensions()
  const escritorio = width >= 820
  const idTitulo = `hoja-titulo-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  useFocoInicial(visible, idTitulo)
  const altoHoja = height * (escritorio ? 0.86 : 0.9)
  const { desp, gestos } = useTirarParaCerrar(!escritorio, altoHoja, onCerrar, visible)
  return (
    <Modal
      visible={visible}
      transparent
      animationType={escritorio ? 'fade' : 'slide'}
      onRequestClose={onCerrar}
      {...({ 'aria-label': titulo } as object)}
    >
      <View
        style={[styles.fondo, { backgroundColor: colors.velo, justifyContent: escritorio ? 'center' : 'flex-end' }]}
      >
        <Velo onCerrar={onCerrar} testID={testID ? `${testID}-velo` : 'hoja-velo'} />
        <Animated.View
          testID={testID}
          accessibilityViewIsModal
          style={[
            styles.hoja,
            { transform: [{ translateY: desp }] },
            {
              backgroundColor: colors.surface,
              borderColor: colors.primaryLight,
              maxHeight: altoHoja,
              maxWidth: escritorio ? ancho : undefined,
              borderRadius: escritorio ? 18 : 0,
              borderTopLeftRadius: 18,
              borderTopRightRadius: 18,
            },
            web(materialHoja(isDark, colors)),
          ]}
        >
          <View {...gestos} testID={testID ? `${testID}-asa` : 'hoja-asa'} style={!escritorio && styles.zonaAsa}>
            {/* El asa: dice sin palabras que la hoja se puede bajar con el dedo. */}
            {!escritorio ? <View style={[styles.asa, { backgroundColor: colors.border }]} /> : null}
            <View style={styles.cabecera}>
              <AppText
                variant="subtitle"
                style={styles.titulo}
                numberOfLines={2}
                accessibilityRole="header"
                nativeID={idTitulo}
              >
                {titulo}
              </AppText>
              <BotonIcono icono="close" etiqueta="Cerrar" onPress={onCerrar} />
            </View>
          </View>
          <ScrollView ref={refScroll} contentContainerStyle={styles.cuerpo} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
          {pie ? (
            <View
              style={[
                styles.pie,
                { borderTopColor: colors.border },
                web({ paddingBottom: 'calc(12px + env(safe-area-inset-bottom, 0px))' }),
              ]}
              testID={testID ? `${testID}-pie` : undefined}
            >
              {pie}
            </View>
          ) : null}
        </Animated.View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  fondo: { flex: 1, alignItems: 'center' },
  hoja: { width: '100%', borderTopWidth: 2, overflow: 'hidden' },
  zonaAsa: { paddingTop: 6 },
  asa: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, opacity: 0.8 },
  cabecera: { flexDirection: 'row', alignItems: 'center', paddingLeft: 20, paddingRight: 8, paddingTop: 10 },
  titulo: { flex: 1 },
  cuerpo: { padding: 20, paddingTop: 8, gap: 12 },
  pie: { flexDirection: 'row', gap: 10, paddingHorizontal: 20, paddingVertical: 12, borderTopWidth: 1 },
})

export default Hoja
