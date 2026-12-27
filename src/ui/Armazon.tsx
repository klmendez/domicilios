import { ChevronsLeft, ChevronsRight, CircleX, CloudOff, Hourglass, Info, X, type LucideIcon } from 'lucide-react'
import { Component, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { bandeja } from '../dominio/consultas'
import { conexionSimuladaCortada, descartarDeCola, simularCorte } from '../datos/almacen'
import { conServidor } from '../datos/servidor'
import { useCuenta, useSesion } from '../datos/sesion'
import { Boton, useEscritorio } from './base'
import { anunciar, detenerAvisos } from './sonido'
import { SUBROLES } from './formato'
import { Cabecera, ConCabecera, Marco } from './cabecera'

export interface Enlace { a: string; texto: string; icono: LucideIcon; pendientes?: number; destacado?: boolean }
const CLAVE_MENU = 'domi-menu'

const Contador = ({ n, className = '' }: { n: number; className?: string }) =>
  n > 0 ? <span className={`grid h-5 min-w-5 place-items-center rounded-full bg-naranja px-1 text-xs font-bold tabular-nums text-noche ${className}`}>{n}<span className="sr-only"> pendientes</span></span> : null

/** Quién entró y con qué tipo de usuario. */
export function useIdentidad() {
  const { db, usuario } = useCuenta()
  if (usuario.rol === 'movil') return { nombre: `Móvil ${db.moviles.find((m) => m.id === usuario.id)!.codigo}`, rol: 'Domiciliario' }
  if (usuario.rol === 'emprendimiento') return { nombre: db.emprendimientos.find((e) => e.id === usuario.id)!.nombre, rol: usuario.invitado ? 'Invitado' : 'Negocio' }
  const permiso = SUBROLES[usuario.subrol!]
  return { nombre: usuario.nombre, rol: permiso === usuario.nombre ? 'Central' : `Central · ${permiso}` }
}

/** Comienza desde la bandeja actual y anuncia cada aviso nuevo de esta sesión una vez. */
function EscucharAvisos() {
  const { db, usuario, avisar } = useCuenta()
  const vistos = useRef<Set<string> | null>(null)
  const para = bandeja(usuario)
  useEffect(() => detenerAvisos, [])
  useEffect(() => {
    const actuales = db.notificaciones.filter((n) => n.para === para)
    if (vistos.current) {
      for (const n of actuales) {
        if (n.leida || vistos.current.has(n.id)) continue
        avisar(n.texto, 'info')
        anunciar(n.texto)
      }
    }
    vistos.current = new Set(actuales.map((n) => n.id))
  }, [db.notificaciones, para, avisar])
  return null
}

/** `abajo` son las pestañas del celular: la barra solo aparece en ellas, nunca en medio de una tarea. */
export function Armazon({ enlaces, abajo, children }: { enlaces: Enlace[]; abajo: Enlace[]; children: ReactNode }) {
  const { db, usuario, enLinea, cola } = useCuenta()
  const { pathname } = useLocation()
  const escritorio = useEscritorio()
  const [abierto, setAbierto] = useState(() => (localStorage.getItem(CLAVE_MENU) ?? (innerWidth >= 1280 ? '1' : '0')) === '1')
  const contenido = useRef<HTMLElement>(null)
  const { nombre, rol } = useIdentidad()
  const sinLeer = db.notificaciones.filter((n) => n.para === bandeja(usuario) && !n.leida).length
  const conflictos = cola.filter((c) => c.actorId === usuario.id && c.error)
  const fila = 'relative flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm transition-colors'
  const visible = abierto ? 'truncate' : 'sr-only'
  const conBarra = !escritorio && abajo.some((e) => e.a === pathname)

  return (
    <div className="flex h-dvh flex-col overflow-hidden pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)]">
      <EscucharAvisos key={usuario.id} />
      <a href="#contenido" onClick={(e) => { e.preventDefault(); contenido.current?.focus() }} className="fixed left-2 top-2 z-50 -translate-y-20 rounded-md bg-white px-4 py-3 font-semibold shadow-flota focus:translate-y-0">Ir al contenido</a>

      <ConCabecera quien={{ nombre, rol, avisos: sinLeer }} enlace="/perfil" raices={(escritorio ? enlaces : abajo).map((e) => e.a)}>
      <div className="flex min-h-0 flex-1">
      {escritorio && (
        <aside className={`flex shrink-0 flex-col overflow-y-auto overflow-x-hidden border-r border-borde bg-white px-3 py-4 transition-[width] duration-250 ease-natural ${abierto ? 'w-56' : 'w-17'}`}>
          <nav aria-label="Principal" className="grid gap-1">
            {enlaces.map((e) => (
              <NavLink key={e.a} to={e.a} end={e.a === '/'} title={abierto ? undefined : e.texto} className={({ isActive }) => `${fila} ${isActive ? 'bg-azul-claro font-semibold text-azul shadow-[inset_3px_0_0_var(--color-azul)]' : 'font-medium text-[#475467] hover:bg-fondo hover:text-tinta'}`}>
                <e.icono size={20} strokeWidth={1.8} className="shrink-0" aria-hidden /><span className={visible}>{e.texto}</span>
                <Contador n={e.pendientes ?? 0} className={abierto ? 'ml-auto' : 'absolute -right-1 -top-1'} />
              </NavLink>
            ))}
          </nav>
          <button type="button" title={abierto ? undefined : 'Ampliar el menú'} aria-expanded={abierto} className={`${fila} mt-auto w-full text-suave hover:bg-fondo hover:text-tinta`} onClick={() => { setAbierto(!abierto); localStorage.setItem(CLAVE_MENU, abierto ? '0' : '1') }}>
            {abierto ? <ChevronsLeft size={20} className="shrink-0" aria-hidden /> : <ChevronsRight size={20} className="shrink-0" aria-hidden />}<span className={visible}>{abierto ? 'Reducir el menú' : 'Ampliar el menú'}</span>
          </button>
        </aside>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {!enLinea && (
          <p role="status" className="flex shrink-0 flex-wrap items-center justify-center gap-x-2 bg-ambar-claro px-4 text-sm font-medium text-ambar-texto">
            <CloudOff size={16} aria-hidden /><span className="py-2.5">Sin conexión.{cola.length > 0 && ` ${cola.length === 1 ? '1 cambio' : `${cola.length} cambios`} por enviar.`}</span>
            {conexionSimuladaCortada() && <button type="button" className="min-h-11 px-1 font-semibold underline underline-offset-4" onClick={() => simularCorte(false)}>Recuperar señal</button>}
          </p>
        )}
        {conflictos.map((c) => (
          <div key={c.comando.id} role="alert" className="flex shrink-0 flex-wrap items-center justify-center gap-x-3 bg-rojo-claro px-4 py-1 text-sm text-rojo-texto">
            <span>Un cambio guardado sin conexión no se aplicó: {c.error} Avisa a la central.</span>
            <button type="button" className="min-h-11 font-semibold underline underline-offset-4" onClick={() => descartarDeCola(c.comando.id)}>Entendido</button>
          </div>
        ))}

        <main ref={contenido} tabIndex={-1} id="contenido" className={`relative min-h-0 flex-1 overflow-hidden outline-none ${conBarra ? '' : 'pb-[env(safe-area-inset-bottom)]'}`}><Contencion key={pathname.split('/')[1]}>{children}</Contencion></main>

        {conBarra && (
          <nav aria-label="Principal" className="relative z-10 flex shrink-0 gap-0.5 border-t border-borde bg-white px-1.5 pb-[env(safe-area-inset-bottom)] pt-1 shadow-[0_-3px_16px_-10px_rgb(16_24_40/0.2)]">
            {abajo.map((e) => (
              <NavLink key={e.a} to={e.a} end className={({ isActive }) => `relative flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl text-xs leading-4 transition-colors active:bg-fondo ${isActive ? 'font-bold text-azul' : 'font-medium text-suave'}`}>
                {({ isActive }) => <>
                  <span className={`relative grid place-items-center transition-colors duration-200 ${e.destacado && pathname !== '/' ? 'size-9 rounded-xl bg-azul text-white shadow-[0_2px_6px_rgb(21_83_183/0.25)]' : `h-8 w-11 rounded-full ${isActive ? 'bg-azul-claro' : ''}`}`}><e.icono size={22} strokeWidth={1.9} aria-hidden /><Contador n={e.pendientes ?? 0} className="absolute -right-1 -top-1" /></span>
                  <span className="max-w-full truncate px-0.5">{e.texto}</span>
                </>}
              </NavLink>
            ))}
          </nav>
        )}
      </div>
      </div>
      </ConCabecera>
    </div>
  )
}

export function PantallaEstado({ icono: Icono, titulo, children, accion }: { icono: LucideIcon; titulo: string; children: ReactNode; accion?: ReactNode }) {
  const { barra } = useContext(Marco)
  return (
    <main className="mx-auto grid min-h-full max-w-sm content-center justify-items-center gap-3 p-6 text-center">
      <span className="grid size-14 place-items-center rounded-full bg-azul-claro text-azul"><Icono size={26} strokeWidth={1.8} aria-hidden /></span>
      {barra ? <Cabecera titulo={titulo} /> : <h1 className="text-[1.375rem] font-bold leading-7 tracking-tight">{titulo}</h1>}<div className="text-suave">{children}</div>{accion}
    </main>
  )
}

/** Un fallo en una pantalla no debe dejar la aplicación en blanco. */
export class Contencion extends Component<{ children: ReactNode }, { fallo: boolean }> {
  state = { fallo: false }
  static getDerivedStateFromError() { return { fallo: true } }
  render() {
    return this.state.fallo
      ? <PantallaEstado icono={CircleX} titulo="Esta pantalla falló" accion={<Boton onClick={() => location.reload()}>Volver a cargar</Boton>}>Tus datos siguen guardados.</PantallaEstado>
      : this.props.children
  }
}

export function CuentaInactiva() {
  const { usuario, salir } = useSesion()
  const texto = { pendiente: 'La central debe aprobar tu cuenta antes de que puedas operar.', rechazada: 'La central rechazó tu solicitud.', suspendida: 'La central suspendió tu cuenta.', aprobada: '' }[usuario!.estado]
  return (
    <div className="h-dvh"><PantallaEstado icono={usuario!.estado === 'pendiente' ? Hourglass : CircleX} titulo={`Cuenta ${usuario!.estado}`} accion={<Boton variante="secundario" onClick={salir}>{conServidor ? 'Cerrar sesión' : 'Cambiar de perfil'}</Boton>}>
      {texto}{usuario!.motivoEstado && ` Motivo: ${usuario!.motivoEstado}.`}
    </PantallaEstado></div>
  )
}

export function Mensajes() {
  const { avisos, cerrarAviso } = useSesion()
  // Popover: queda por encima de los diálogos abiertos.
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const n = ref.current!
    if (avisos.length) { if (n.matches(':popover-open')) n.hidePopover(); n.showPopover() } else if (n.matches(':popover-open')) n.hidePopover()
  }, [avisos])
  return (
    <div ref={ref} popover="manual" className="pointer-events-none fixed inset-x-3 bottom-auto top-[calc(3.5rem+env(safe-area-inset-top))] m-0 mx-auto w-auto max-w-sm bg-transparent p-1 lg:bottom-6 lg:left-auto lg:right-6 lg:top-auto lg:mx-0 lg:w-96">
      <div className="grid gap-2">
        {avisos.map((a) => (
          <div key={a.id} role={a.tono === 'error' ? 'alert' : 'status'} className="pointer-events-auto flex animate-sube items-center gap-3 rounded-md border border-borde bg-white py-1 pl-3 pr-1 text-sm font-medium shadow-flota">
            {a.tono === 'error' ? <CircleX size={22} className="shrink-0 text-rojo" aria-hidden /> : a.tono === 'info' ? <Info size={22} className="shrink-0 text-azul" aria-hidden /> : (
              <svg viewBox="0 0 24 24" className="size-7 shrink-0" aria-hidden fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="12" fill="#16a34a" stroke="none" /><path pathLength="1" className="trazo" d="m7 12.5 3.4 3.4L17.2 9" /></svg>
            )}
            <span className="flex-1">{a.texto}</span>
            <button type="button" aria-label="Cerrar mensaje" onClick={() => cerrarAviso(a.id)} className="grid size-11 shrink-0 place-items-center rounded-md text-suave hover:bg-fondo"><X size={16} aria-hidden /></button>
          </div>
        ))}
      </div>
    </div>
  )
}
