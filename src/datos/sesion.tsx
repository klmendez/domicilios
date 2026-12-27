import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { ErrorDominio } from '../dominio/motor'
import type { Comandos, Db, TipoComando, Usuario } from '../dominio/tipos'
import { despachar, useAlmacen, type EnCola } from './almacen'
import { cerrarSesion, conServidor } from './servidor'
import { Marca } from '../ui/iconos'

// En la demo la sesión vive por pestaña: así se puede abrir la central en una y el móvil en otra.
// Con servidor, la guarda Supabase y es una por navegador.
const CLAVE = 'domi-sesion'

interface Aviso { id: number; texto: string; tono: 'ok' | 'info' | 'error' }
interface Sesion {
  db: Db
  usuario: Usuario | null
  ahora: number
  enLinea: boolean
  cola: EnCola[]
  avisos: Aviso[]
  cerrarAviso: (id: number) => void
  avisar: (texto: string, tono: Aviso['tono']) => void
  /** Solo en la demo: elige un perfil sin contraseña. */
  entrar: (usuarioId: string) => void
  salir: () => void
  /** Ejecuta un comando y muestra el resultado. Devuelve null si falló. */
  hacer: <K extends TipoComando>(tipo: K, datos: Comandos[K], exito?: string) => Promise<{ resultado: string | null } | null>
  /** Lo mismo para acciones de la cuenta. Devuelve si salió bien. */
  intentar: (accion: () => Promise<unknown>, exito?: string) => Promise<boolean>
}
const Contexto = createContext<Sesion | null>(null)

export function ProveedorSesion({ children }: { children: ReactNode }) {
  const { db, cola, enLinea, fallo, sesionId, desfase } = useAlmacen()
  const [elegido, setUsuarioId] = useState(() => sessionStorage.getItem(CLAVE))
  const usuarioId = conServidor ? sesionId : elegido
  const [reloj, setAhora] = useState(Date.now)
  const ahora = reloj + desfase
  const [avisos, setAvisos] = useState<Aviso[]>([])

  useEffect(() => {
    const t = setInterval(() => setAhora(Date.now()), 5000)
    return () => clearInterval(t)
  }, [])

  const cerrarAviso = useCallback((id: number) => setAvisos((a) => a.filter((x) => x.id !== id)), [])
  const avisar = useCallback((texto: string, tono: Aviso['tono']) => {
    const id = Math.random()
    setAvisos((a) => [...a.slice(-2), { id, texto, tono }])
    setTimeout(() => cerrarAviso(id), tono === 'error' ? 7000 : 4000)
  }, [cerrarAviso])

  const hacer = useCallback<Sesion['hacer']>(async (tipo, datos, exito) => {
    try {
      const { resultado, enCola } = await despachar(usuarioId, tipo, datos)
      setAhora(Date.now())
      if (enCola) avisar('Sin conexión: se guardó y se enviará al volver la señal.', 'ok')
      else if (exito) avisar(exito, 'ok')
      return { resultado }
    } catch (e) {
      if (!(e instanceof ErrorDominio)) console.error(e)
      avisar(e instanceof ErrorDominio ? e.message : 'No se pudo guardar el cambio. Inténtalo de nuevo.', 'error')
      return null
    }
  }, [usuarioId, avisar])

  const intentar = useCallback<Sesion['intentar']>(async (accion, exito) => {
    try {
      await accion()
      if (exito) avisar(exito, 'ok')
      return true
    } catch (e) {
      if (!(e instanceof ErrorDominio)) console.error(e)
      avisar(e instanceof ErrorDominio ? e.message : 'No se pudo completar. Inténtalo de nuevo.', 'error')
      return false
    }
  }, [avisar])

  const entrar = useCallback((id: string) => { sessionStorage.setItem(CLAVE, id); setUsuarioId(id) }, [])
  const salir = useCallback(() => { sessionStorage.removeItem(`domi-pedido:${usuarioId}`); if (conServidor) return void cerrarSesion(); sessionStorage.removeItem(CLAVE); setUsuarioId(null) }, [usuarioId])

  const valor = useMemo(
    () => db && { db, usuario: db.usuarios.find((u) => u.id === usuarioId) ?? null, ahora, enLinea, cola, avisos, cerrarAviso, avisar, entrar, salir, hacer, intentar },
    [db, usuarioId, ahora, enLinea, cola, avisos, cerrarAviso, avisar, entrar, salir, hacer, intentar],
  )
  if (fallo) return <p role="alert" className="p-8 text-center">{fallo}</p>
  if (!valor) return <div role="status" className="inicio-app grid h-dvh place-content-center justify-items-center gap-4"><span className="animate-surge"><Marca grande /></span><span className="sr-only">Cargando…</span></div>
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>
}

export function useSesion(): Sesion {
  return useContext(Contexto)!
}
/** Para pantallas que solo existen con sesión iniciada. */
export function useCuenta(): Sesion & { usuario: Usuario } {
  return useSesion() as Sesion & { usuario: Usuario }
}
