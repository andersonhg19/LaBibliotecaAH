import React, { useEffect, useState } from 'react'

import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'

import type { NativeStackScreenProps } from '@react-navigation/native-stack'

import Button from '@componentes/atoms/Button'
import Chip from '@componentes/atoms/Chip'
import Icono from '@componentes/atoms/Icono'
import AppText from '@componentes/atoms/Text'
import Encabezado from '@componentes/molecules/Encabezado'
import Sala from '@componentes/molecules/Sala'
import SinConexionAjustes from '@componentes/molecules/SinConexionAjustes'
import { MODO_DEMO } from '@config'
import { useAuth } from '@contextos/AuthContext'
import { usePreferencias } from '@contextos/PreferenciasContext'
import { useTheme } from '@contextos/ThemeContext'
import { useToast } from '@contextos/ToastContext'
import { motor } from '@contextos/VozContext'
import { PASOS_VELOCIDAD, textoVelocidad } from '@logica/velocidad'
import type { Rutas } from '@navegacion/linking'
import { librosService, vocesService } from '@servicios/bibliotecaService'
import { fontSize, fuentes } from '@tema'
import { panel } from '@tema/materiales'
import { web } from '@tema/web'
import type { VozDTO } from '@tipos'
import { confirmarAccion } from '@utils/confirmar'
import { MENSAJES, mensajeDelServidor } from '@utils/mensajes'

type Props = NativeStackScreenProps<Rutas, 'Ajustes'>

/** Ajustes: el ambiente, la voz y la velocidad con que se empieza, los sonidos, la cuenta. */
const AjustesScreen: React.FC<Props> = ({ navigation }) => {
  const { colors, isDark, modo, setModo } = useTheme()
  const { user, logout, esAdmin } = useAuth()
  const { prefs, cambiar } = usePreferencias()
  const { showToast } = useToast()
  const [voces, setVoces] = useState<VozDTO[]>([])
  /* 0.7.2: se guarda en el servidor (lo usa la tarea que completa los libros nuevos); null = aún no se sabe. */
  const [completarDatos, setCompletarDatos] = useState<boolean | null>(null)

  useEffect(() => {
    vocesService
      .todas()
      .then((r) => r.correct && setVoces(r.object))
      .catch((e) => console.warn('[ajustes] voces', e))
    Promise.resolve()
      .then(() => librosService.ajusteDatos())
      .then((r) => r?.correct && setCompletarDatos(r.object.completarDatos))
      .catch((e) => console.warn('[ajustes] completar datos', e))
  }, [])

  const alternarCompletarDatos = async () => {
    if (completarDatos === null) return
    const antes = completarDatos
    setCompletarDatos(!antes)
    try {
      const r = await librosService.guardarAjusteDatos({ completarDatos: !antes })
      if (!r.correct) throw new Error(r.message)
      setCompletarDatos(r.object.completarDatos)
    } catch (e) {
      console.warn('[ajustes] completar datos', e)
      setCompletarDatos(antes)
      showToast('error', MENSAJES.errorGuardar, mensajeDelServidor(e, MENSAJES.errorGuardar))
    }
  }

  const salir = () =>
    confirmarAccion({
      titulo: 'Cerrar sesión',
      mensaje: '¿Seguro que quieres salir? Tu avance queda guardado en el servidor.',
      textoConfirmar: 'Sí, salir',
      onConfirmar: () => {
        motor.detener()
        logout()
      },
    })

  const Seccion: React.FC<{ titulo: string; children: React.ReactNode }> = ({ titulo, children }) => (
    <View
      style={[
        styles.tarjeta,
        { backgroundColor: colors.surface, borderColor: colors.border },
        web(panel(isDark, colors)),
      ]}
    >
      <AppText variant="subtitle">{titulo}</AppText>
      {children}
    </View>
  )

  const admin: [keyof Rutas, string, string][] = [
    ['AdminUsers', 'Usuarios', 'users'],
    ['AdminRoles', 'Roles', 'shield'],
    ['AdminModules', 'Módulos y permisos', 'key'],
    ['AdminAudit', 'Auditoría', 'history'],
  ]

  return (
    <Sala>
      <Encabezado titulo="Ajustes" atras />
      <ScrollView contentContainerStyle={styles.contenido}>
        <View style={styles.cuenta} accessible accessibilityLabel={`Tu cuenta: ${user?.name}, ${user?.email}`}>
          <View style={[styles.avatar, { borderColor: colors.primaryLight, backgroundColor: colors.surfaceLight }]}>
            <Text style={[styles.inicial, { color: colors.primary }]}>
              {(user?.name ?? '?').charAt(0).toUpperCase()}
            </Text>
          </View>
          <AppText variant="subtitle">{user?.name}</AppText>
          <AppText variant="caption">{user?.email}</AppText>
        </View>

        <Seccion titulo="Ambiente">
          {/* Noche, día o lo que diga el dispositivo (prefers-color-scheme). */}
          <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Ambiente">
            <Chip
              rol="radio"
              etiqueta="Biblioteca de noche"
              icono="luna"
              activo={modo === 'noche'}
              onPress={() => setModo('noche')}
              testID="ambiente-noche"
            />
            <Chip
              rol="radio"
              etiqueta="Sala de lectura de día"
              icono="sol"
              activo={modo === 'dia'}
              onPress={() => setModo('dia')}
              testID="ambiente-dia"
            />
            <Chip
              rol="radio"
              etiqueta="Como el dispositivo"
              icono="lampara"
              activo={modo === 'sistema'}
              onPress={() => setModo('sistema')}
              testID="ambiente-sistema"
            />
          </View>
          <AppText variant="caption">
            {modo === 'sistema'
              ? `Ahora mismo: ${isDark ? 'de noche' : 'de día'}, como tu dispositivo.`
              : 'La misma librería, con luz de lámpara o de ventana.'}
          </AppText>
          <View style={styles.chips}>
            <Chip
              etiqueta={prefs.sonidos ? 'Sonidos: sí' : 'Sonidos: no'}
              icono={prefs.sonidos ? 'sonido' : 'silencio'}
              activo={prefs.sonidos}
              onPress={() => cambiar({ sonidos: !prefs.sonidos })}
            />
          </View>
          <AppText variant="caption">
            Pasar la página, el roce de la madera al sacar un libro y la tapa al abrirse.
          </AppText>
        </Seccion>

        <Seccion titulo="Voz por defecto">
          <View style={styles.chips}>
            {voces.map((v) => (
              <Chip
                key={v.id}
                rol="radio"
                etiqueta={`${v.nombre} · ${v.pais}`}
                activo={prefs.vozId === v.id}
                onPress={() => cambiar({ vozId: v.id })}
              />
            ))}
          </View>
          <AppText variant="label">Velocidad con la que se empieza</AppText>
          <View style={styles.chips}>
            {PASOS_VELOCIDAD.map((p) => (
              <Chip
                key={p}
                rol="radio"
                etiqueta={textoVelocidad(p)}
                activo={prefs.velocidad === p}
                onPress={() => cambiar({ velocidad: p })}
              />
            ))}
          </View>
        </Seccion>

        {/* 0.7.1: repasar tus citas y guardar la frase desde los audífonos. */}
        <Seccion titulo="Tus citas">
          <View style={styles.chips}>
            <Chip
              etiqueta={prefs.citaDelDia ? 'Cita del día: sí' : 'Cita del día: no'}
              icono="nota"
              activo={prefs.citaDelDia}
              onPress={() => cambiar({ citaDelDia: !prefs.citaDelDia })}
              testID="ajuste-cita-del-dia"
            />
          </View>
          <AppText variant="caption">Una de tus citas en la entrada, distinta cada día.</AppText>
          <AppText variant="label">Botón «siguiente» de los audífonos y la pantalla bloqueada</AppText>
          <View
            style={styles.chips}
            accessibilityRole="radiogroup"
            accessibilityLabel="Botón siguiente de los audífonos"
          >
            <Chip
              rol="radio"
              etiqueta="Capítulo siguiente"
              activo={prefs.botonSiguiente === 'capitulo'}
              onPress={() => cambiar({ botonSiguiente: 'capitulo' })}
              testID="siguiente-capitulo"
            />
            <Chip
              rol="radio"
              etiqueta="Guardar la frase"
              activo={prefs.botonSiguiente === 'frase'}
              onPress={() => cambiar({ botonSiguiente: 'frase' })}
              testID="siguiente-frase"
            />
          </View>
          <AppText variant="caption">
            {prefs.botonSiguiente === 'frase'
              ? 'Mientras escuchas, «siguiente» guarda la frase que acabas de oír, sin pausar. La pantalla bloqueada lo confirma con «Frase guardada».'
              : 'Pasa al capítulo siguiente, como siempre.'}
          </AppText>
        </Seccion>

        {/* 0.7.2: completar solos los datos (y la saga) de los libros que subes. */}
        <Seccion titulo="Datos de los libros">
          <View style={styles.chips}>
            <Chip
              etiqueta={completarDatos === false ? 'Completar datos solos: no' : 'Completar datos solos: sí'}
              icono="search"
              activo={completarDatos === true}
              onPress={alternarCompletarDatos}
              testID="ajuste-completar-datos"
            />
          </View>
          <AppText variant="caption">
            {completarDatos === false
              ? 'Los libros nuevos se quedan con los datos de su archivo. Puedes buscarlos a mano en su ficha.'
              : 'Al subir un libro se rellenan solos los huecos (año, editorial, sinopsis, saga…) con Open Library, sin tocar lo que ya tiene. Si hay dudas, la ficha te lo pregunta.'}
          </AppText>
        </Seccion>

        {/* 0.5.0 (C12): lo guardado en este dispositivo para escuchar sin red. */}
        <Seccion titulo="Sin conexión">
          <SinConexionAjustes />
        </Seccion>

        {esAdmin ? (
          <Seccion titulo="Administración">
            {admin.map(([ruta, nombre, icono]) => (
              <Pressable
                key={ruta}
                onPress={() => navigation.navigate(ruta as 'AdminUsers')}
                accessibilityRole="button"
                accessibilityLabel={nombre}
                style={[styles.enlace, { borderBottomColor: colors.border }]}
              >
                <Icono nombre={icono} color={colors.primary} />
                <Text style={[styles.enlaceTexto, { color: colors.text }]}>{nombre}</Text>
                <Icono nombre="right" color={colors.textMuted} />
              </Pressable>
            ))}
          </Seccion>
        ) : null}

        <Button title="Cerrar sesión" variant="outline" icono="logout" onPress={salir} />
        <AppText variant="caption" align="center">
          La Biblioteca AH · web{MODO_DEMO ? ' · modo demostración' : ''}
        </AppText>
      </ScrollView>
    </Sala>
  )
}

const styles = StyleSheet.create({
  contenido: { padding: 16, gap: 16, paddingBottom: 120, maxWidth: 680, width: '100%', alignSelf: 'center' },
  cuenta: { alignItems: 'center', gap: 4, paddingVertical: 8 },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  inicial: { fontFamily: fuentes.tituloNegrita, fontSize: 36 },
  tarjeta: { borderWidth: 1, borderRadius: 14, padding: 16, gap: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  enlace: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  enlaceTexto: { flex: 1, fontFamily: fuentes.uiMedia, fontSize: fontSize.sm },
})

export default AjustesScreen
