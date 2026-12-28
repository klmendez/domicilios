// Estado de la aplicación. Tiene dos orígenes posibles:
// - Servidor (Supabase): lee lo que el perfil puede ver y envía cada comando a una función.
// - Demostración: IndexedDB hace de servidor y cada comando corre en una transacción atómica.
// El resto de la aplicación no distingue entre los dos.
import { createStore, del, get, set, update } from 'idb-keyval'
import { useSyncExternalStore } from 'react'
import { distanciaKm } from '../dominio/consultas'
import { ErrorDominio, ejecutar } from '../dominio/motor'
import { VERSION_DB, crearSemilla } from '../dominio/semilla'
import type { Comando, Comandos, Db, TipoComando, Ubicacion } from '../dominio/tipos'
import { SinRespuesta, alCambiarSesion, conServidor, ejecutarEnServidor, escuchar, leer, leerUbicaciones, sesionActual, type Lectura } from './servidor'

const tienda = createStore(conServidor ? 'akora-domi-servidor' : 'akora-domi', 'estado')
const canal = new BroadcastChannel(conServidor ? 'akora-domi-servidor' : 'akora-domi')

export interface EnCola {
  comando: Comando
  actorId: string
  /** Presente cuando el servidor rechazó el cambio: requiere revisión. */
  error?: string
}
interface Instantanea {
  db: Db | null
  cola: EnCola[]
  enLinea: boolean
  fallo: string | null
  /** Con servidor: quién inició sesión. */
  sesionId: string | null
  /** Diferencia entre el reloj del servidor y el de este equipo, en ms. */
  desfase: number
}

let actual: Instantanea = { db: null, cola: [], enLinea: true, fallo: null, sesionId: null, desfase: 0 }
const oyentes = new Set<() => void>()
function publicar(cambio: Partial<Instantanea>) {
  actual = { ...actual, ...cambio }
  oyentes.forEach((f) => f())
}
export const useAlmacen = () =>
  useSyncExternalStore((f) => (oyentes.add(f), () => oyentes.delete(f)), () => actual)

// ---------------------------------------------------------------- Conexión
// La demo guarda todo en el equipo, así que "sin conexión" también se puede simular.
const CLAVE_CORTE = 'domi-sin-conexion'
export const conexionSimuladaCortada = () => !conServidor && sessionStorage.getItem(CLAVE_CORTE) === '1'
const hayConexion = () => navigator.onLine && !conexionSimuladaCortada()
export function simularCorte(cortar: boolean) {
  sessionStorage.setItem(CLAVE_CORTE, cortar ? '1' : '0')
  void revisarConexion()
}
async function revisarConexion() {
  if (!hayConexion()) return publicar({ enLinea: false })
  if (conServidor) return recargar()
  publicar({ enLinea: true })
  await sincronizar()
}

// ---------------------------------------------------------------- Lectura
const leerCola = async () => (await get<EnCola[]>('cola', tienda)) ?? []

async function leerDeServidor() {
  const sesionId = actual.sesionId
  const guardada = `db:${sesionId}`
  let lectura: Lectura | undefined, enLinea = true
  try {
    lectura = await leer()
    if (sesionId) await set(guardada, lectura, tienda)
  } catch (e) {
    if (!(e instanceof SinRespuesta)) throw e
    enLinea = false
    // Sin señal se muestra lo último que recibió este equipo.
    if (!actual.db && sesionId) lectura = await get<Lectura>(guardada, tienda)
    // Lo guardado por una versión anterior no tiene todo lo que hoy se muestra.
    if (lectura && lectura.version !== VERSION_DB) lectura = undefined
    if (!actual.db && !lectura) return publicar({ enLinea, fallo: 'No hay conexión con el servidor. Se volverá a intentar en unos segundos.' })
  }
  // Mientras se leía pudo cambiar la sesión: esa lectura ya no corresponde.
  if (sesionId !== actual.sesionId) return
  const volvio = enLinea && !actual.enLinea
  leidaDesde = lectura?.moviles.find((m) => m.id === sesionId)?.ubicacion
  publicar({ enLinea, fallo: null, cola: await leerCola(), ...(lectura && { db: lectura }), ...(lectura && enLinea && { desfase: lectura.ahora - Date.now() }) })
  if (enLinea && (volvio || actual.cola.some((x) => !x.error && x.actorId === sesionId))) void sincronizar()
}

/** Desde dónde calculó el servidor las distancias a los servicios disponibles. */
let leidaDesde: Ubicacion | undefined
let leyendo: Promise<void> | null = null
let siguiente: Promise<void> | null = null
/** Junta las lecturas seguidas. Quien la llama recibe siempre datos posteriores a su llamada. */
function recargar(): Promise<void> {
  if (!conServidor) return Promise.all([get<Db>('db', tienda), leerCola()]).then(([db, cola]) => publicar({ db: db ?? null, cola }))
  if (!leyendo) return (leyendo = leerDeServidor().finally(() => { leyendo = null }))
  return (siguiente ??= leyendo.catch(() => {}).then(() => { siguiente = null; return recargar() }))
}

let ultimaPosicion = 0
let posicionEnEspera: ReturnType<typeof setTimeout> | undefined
/** Las posiciones cambian a cada momento: se leen aparte y no más de una vez cada 3 segundos. */
function recargarUbicaciones() {
  const u = actual.db?.usuarios.find((x) => x.id === actual.sesionId)
  if (!u || u.rol === 'movil' || posicionEnEspera || document.hidden) return
  posicionEnEspera = setTimeout(async () => {
    posicionEnEspera = undefined
    ultimaPosicion = Date.now()
    try {
      const nuevas = await leerUbicaciones()
      if (actual.db) publicar({ db: { ...actual.db, moviles: actual.db.moviles.map((m) => ({ ...m, ubicacion: nuevas[m.id] })) } })
    } catch { /* La próxima lectura completa las trae. */ }
  }, Math.max(0, 3000 - (Date.now() - ultimaPosicion)))
}

let dejarDeEscuchar: (() => void) | undefined
let enVivo = false
async function abrirSesion(id: string | null) {
  if (id === actual.sesionId && actual.db) return
  const anterior = actual.sesionId
  dejarDeEscuchar?.()
  dejarDeEscuchar = undefined
  enVivo = false
  publicar({ sesionId: id, db: null })
  // Al salir no quedan datos de clientes en el equipo. Los cambios por enviar sí se conservan.
  if (anterior && anterior !== id) await del(`db:${anterior}`, tienda)
  await recargar()
  if (id) dejarDeEscuchar = escuchar(() => void recargar().catch(console.error), recargarUbicaciones, (si) => { if (si && !enVivo) void recargar().catch(console.error); enVivo = si })
}

export async function iniciar() {
  if (conServidor) {
    try {
      alCambiarSesion((id) => void abrirSesion(id).catch(console.error))
      await abrirSesion(await sesionActual())
    } catch (e) {
      console.error(e)
      publicar({ fallo: 'No se pudo abrir la aplicación. Vuelve a cargar la página.' })
    }
    const revisar = () => void revisarConexion().catch(console.error)
    addEventListener('online', revisar)
    addEventListener('offline', revisar)
    document.addEventListener('visibilitychange', () => { if (!document.hidden) revisar() })
    canal.onmessage = revisar
    // Respaldo por si se pierde un aviso en vivo; más seguido cuando no hay canal.
    let vueltas = 0
    setInterval(() => { if (!document.hidden && (++vueltas % 6 === 0 || !enVivo || !actual.enLinea) && (actual.sesionId || !actual.db)) revisar() }, 10_000)
    return
  }
  try {
    await update<Db>('db', (previa) => (previa?.version === VERSION_DB ? previa : crearSemilla(Date.now())), tienda)
    await recargar()
    canal.onmessage = () => void recargar()
    addEventListener('online', () => void revisarConexion())
    addEventListener('offline', () => void revisarConexion())
    await revisarConexion()
  } catch {
    publicar({ fallo: 'El navegador no permite guardar datos. Sal del modo privado o habilita el almacenamiento.' })
  }
}

export async function restablecerDemo() {
  localStorage.removeItem('domi-pasados')
  await Promise.all([set('db', crearSemilla(Date.now()), tienda), set('cola', [], tienda)])
  await recargar()
  canal.postMessage('cambio')
}

// ---------------------------------------------------------------- Escritura
async function enviar(comando: Comando, actorId: string | null): Promise<string | null> {
  if (conServidor) {
    const resultado = await ejecutarEnServidor(comando)
    if (comando.tipo === 'enviarUbicacion') {
      const u = comando.datos as Comandos['enviarUbicacion']
      if (actual.db) publicar({ db: { ...actual.db, moviles: actual.db.moviles.map((m) => (m.id === actorId ? { ...m, ubicacion: { ...u, recibida: Date.now() + actual.desfase } } : m)) } })
      // Las distancias a los servicios disponibles se piden de nuevo solo si el móvil avanzó.
      if (actual.db?.alcance?.ofertables.length && (!leidaDesde || distanciaKm(leidaDesde, u) >= 0.15)) void recargar().catch(console.error)
    } else await recargar()
    return resultado
  }
  let resultado: string | null = null
  let error: unknown = null
  await update<Db>('db', (previa) => {
    try {
      const r = ejecutar(previa!, comando, { actorId, ahora: Date.now(), nuevoId: () => crypto.randomUUID() })
      resultado = r.resultado
      return r.db
    } catch (e) {
      error = e
      return previa!
    }
  }, tienda)
  if (error) throw error
  await recargar()
  canal.postMessage('cambio')
  return resultado
}

/** Acciones del móvil que se pueden guardar y enviar al volver la señal (RO10). */
const ENCOLABLES: TipoComando[] = ['completarEntrega', 'recoger', 'entregar', 'reportarNovedad', 'confirmarDevolucion', 'enviarNota']

export async function despachar<K extends TipoComando>(
  actorId: string | null, tipo: K, datos: Comandos[K],
): Promise<{ resultado: string | null; enCola: boolean }> {
  // Las horas del equipo se corrigen con el reloj del servidor.
  const corregidos = tipo === 'enviarUbicacion' ? { ...datos, capturada: (datos as Comandos['enviarUbicacion']).capturada + actual.desfase } : datos
  const comando = { id: crypto.randomUUID(), tipo, datos: corregidos } as Comando
  const encolable = !!actorId && ENCOLABLES.includes(tipo)
  const capturado = Date.now() + actual.desfase
  if (hayConexion()) {
    try {
      return { resultado: await enviar(comando, actorId), enCola: false }
    } catch (e) {
      // Pudo llegar o no. Se guarda con el mismo identificador, así el servidor no lo repite.
      if (!(e instanceof SinRespuesta) || !encolable) throw e
      publicar({ enLinea: false })
    }
  }
  if (!encolable) throw new ErrorDominio('Sin conexión. Inténtalo cuando vuelva la señal.')
  await update<EnCola[]>('cola', (c = []) => [...c, { comando: { ...comando, capturado }, actorId: actorId! }], tienda)
  publicar({ cola: await leerCola() })
  canal.postMessage('cambio')
  return { resultado: null, enCola: true }
}

let sincronizando = false
async function sincronizar() {
  if (sincronizando) return
  sincronizando = true
  try {
    for (const item of await leerCola()) {
      if (item.error || (conServidor && item.actorId !== actual.sesionId)) continue
      let error: string | undefined
      try {
        await enviar(item.comando, item.actorId)
      } catch (e) {
        if (e instanceof SinRespuesta) return
        if (!(e instanceof ErrorDominio)) throw e
        error = e.message
      }
      await update<EnCola[]>('cola', (c = []) =>
        error
          ? c.map((x) => (x.comando.id === item.comando.id ? { ...x, error } : x))
          : c.filter((x) => x.comando.id !== item.comando.id), tienda)
    }
    publicar({ cola: await leerCola() })
    if (!conServidor) canal.postMessage('cambio')
  } finally {
    sincronizando = false
  }
}

export async function descartarDeCola(comandoId: string) {
  await update<EnCola[]>('cola', (c = []) => c.filter((x) => x.comando.id !== comandoId), tienda)
  publicar({ cola: await leerCola() })
  canal.postMessage('cambio')
}
