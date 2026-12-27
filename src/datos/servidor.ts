// Conexión con Supabase. Solo se usa si hay dirección y clave pública; sin ellas la
// aplicación funciona como demostración, con los datos en el navegador.
import { createClient, isAuthRetryableFetchError } from '@supabase/supabase-js'
import type { VistaPublica } from '../dominio/consultas'
import { ErrorDominio } from '../dominio/motor'
import type { Comando, Comandos, Db, Prueba, Subrol, Ubicacion } from '../dominio/tipos'

const URL_SERVIDOR = import.meta.env.VITE_SUPABASE_URL
const CLAVE_PUBLICA = import.meta.env.VITE_SUPABASE_CLAVE_PUBLICA
export const conServidor = !!(URL_SERVIDOR && CLAVE_PUBLICA)

const supabase = conServidor
  ? createClient(URL_SERVIDOR!, CLAVE_PUBLICA!, { global: { fetch: (u, o) => fetch(u, { ...o, signal: o?.signal ?? AbortSignal.timeout(45_000) }) } })
  : null!

/** El servidor no respondió: no se sabe si la acción llegó. */
export class SinRespuesta extends ErrorDominio {
  constructor() { super('No hay respuesta del servidor. Revisa tu conexión e inténtalo de nuevo.') }
}

async function llamar<T>(funcion: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error, status } = await supabase.rpc(funcion, args)
  if (!error) return data as T
  // P0001 es el código con el que las reglas rechazan una acción: su mensaje es para la persona.
  if (error.code === 'P0001') throw new ErrorDominio(error.message)
  if (status === 0 || status >= 500 || status === 408) throw new SinRespuesta()
  throw new Error(`${funcion}: ${error.message}`)
}
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms))

// ------------------------------------------------------------------ Datos
export type Lectura = Db & { ahora: number }
export const leer = () => llamar<Lectura>('leer')
export const leerUbicaciones = () => llamar<Record<string, Ubicacion>>('ubicaciones')
/** El audio de una nota de voz. */
export const verNota = (nota: string) => llamar<string | null>('ver_nota', { nota })
export const leerPrueba = (domicilio: string) => llamar<Prueba | null>('ver_prueba', { domicilio })
/** Dirección larga a la que lleva un enlace corto de Google Maps. */
export const abrirEnlaceMapa = (enlace: string) => llamar<string>('abrir_enlace_mapa', { enlace })
export const leerSeguimiento = (token: string) => llamar<VistaPublica | null>('seguimiento', { token })

/** Reintenta con el mismo identificador: si el primer intento sí llegó, el servidor no lo repite. */
export async function ejecutarEnServidor(c: Comando): Promise<string | null> {
  if (c.tipo === 'confirmarRecepcion') { await llamar('confirmar_recepcion', { token: (c.datos as Comandos['confirmarRecepcion']).token }); return null }
  const intentos = c.tipo === 'enviarUbicacion' ? 1 : 3
  for (let i = 1; ; i++) {
    try {
      return await llamar<string | null>('ejecutar', { id: c.id, tipo: c.tipo, datos: c.datos, capturado: c.capturado ?? null })
    } catch (e) {
      if (!(e instanceof SinRespuesta) || i === intentos) throw e
      await esperar(1500 * i)
    }
  }
}

// ----------------------------------------------------------------- Cuentas
const CLAVE_USUARIO = 'domi-usuario'
const normal = (t: string) => t.trim().toLowerCase()

export async function iniciarSesion(usuarioOCorreo: string, clave: string) {
  const texto = normal(usuarioOCorreo)
  const usuario = texto.includes('@') ? await llamar<string | null>('usuario_de', { correo: texto }) : texto
  const { error } = await supabase.auth.signInWithPassword({ email: `${usuario ?? 'nadie'}@usuarios.domi.invalid`, password: clave })
  if (!error) return
  if (isAuthRetryableFetchError(error)) throw new SinRespuesta()
  throw new ErrorDominio(error.status === 429 ? 'Demasiados intentos. Espera unos minutos.' : 'El usuario o la contraseña no son correctos.')
}
export async function registrarEnServidor(usuario: string, clave: string, datos: Comandos['registrarCuenta']) {
  await llamar('registrar_cuenta', { usuario, clave, datos })
  await iniciarSesion(usuario, clave)
}
/** Sin usuario ni contraseña que recordar: el acceso se crea al azar y vive solo en este equipo. */
export async function registrarInvitadoEnServidor(datos: Comandos['registrarInvitado']) {
  const alAzar = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('')
  const usuario = `invitado-${alAzar(8)}`, clave = alAzar(24)
  await llamar('registrar_invitado', { usuario, clave, datos })
  await iniciarSesion(usuario, clave)
}
export const cambiarMiClave = (actual: string, nueva: string) => llamar<void>('cambiar_mi_clave', { actual, nueva })
export const restablecerClave = (usuario_id: string, nueva: string) => llamar<void>('restablecer_clave', { usuario_id, nueva })
export const crearCuentaCentral = (x: { usuario: string; clave: string; nombre: string; correo: string; telefono: string; subrol: Subrol }) => llamar<string>('crear_cuenta_central', x)
export async function cerrarSesion() {
  localStorage.removeItem(CLAVE_USUARIO)
  await supabase.auth.signOut({ scope: 'local' })
}

/** Quién tiene la sesión abierta. Sin señal se confía en la última sesión de este equipo. */
export async function sesionActual(): Promise<string | null> {
  const { data, error } = await supabase.auth.getSession()
  return data.session?.user.id ?? (error && isAuthRetryableFetchError(error) ? localStorage.getItem(CLAVE_USUARIO) : null)
}
export function alCambiarSesion(f: (usuarioId: string | null) => void) {
  supabase.auth.onAuthStateChange((evento, sesion) => {
    if (evento === 'INITIAL_SESSION') return
    const id = sesion?.user.id ?? null
    if (id) localStorage.setItem(CLAVE_USUARIO, id)
    else localStorage.removeItem(CLAVE_USUARIO)
    // Supabase pide no llamar a su cliente dentro de este aviso.
    setTimeout(() => f(id), 0)
  })
}

/** Escucha los avisos del servidor. Llegan vacíos: cada quien vuelve a leer lo que puede ver. */
export function escuchar(alCambio: () => void, alMoverse: () => void, alConectar: (si: boolean) => void) {
  const canal = supabase.channel('domi', { config: { private: true } })
    .on('broadcast', { event: 'cambio' }, alCambio)
    .on('broadcast', { event: 'ubicacion' }, alMoverse)
    .subscribe((estado) => alConectar(estado === 'SUBSCRIBED'))
  return () => void supabase.removeChannel(canal)
}
