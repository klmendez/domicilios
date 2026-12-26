import { Bell, CheckCheck, ChevronDown, ChevronsLeft, ChevronsRight, CircleX, CloudOff, KeyRound, LogOut, Menu, SignalZero, X, type LucideIcon } from 'lucide-react'
import { Component, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { bandeja, domiciliosVisibles } from '../dominio/consultas'
import type { Rol } from '../dominio/tipos'
import { conexionSimuladaCortada, descartarDeCola, simularCorte } from '../datos/almacen'
import { conServidor } from '../datos/servidor'
import { useCuenta, useSesion } from '../datos/sesion'
import { CambiarMiClave } from './Acceso'
import { Boton, BotonIcono, Casilla, Dialogo, Vacio } from './base'
import { SUBROLES, hace } from './formato'
import { ICONO_ROL, Logo, Marca } from './iconos'
import { aplicarMovimiento, movimientoElegido } from './movimiento'

export interface Enlace { a: string; texto: string; corto?: string; icono: LucideIcon; pendientes?: number; destacado?: boolean }
const CLAVE_MENU = 'domi-menu'

const Contador = ({ n, className = '' }: { n: number; className?: string }) =>
  n > 0 ? <span className={`grid h-5 min-w-5 place-items-center rounded-full bg-naranja px-1 text-xs font-bold tabular-nums text-noche ${className}`}>{n}<span className="sr-only"> pendientes</span></span> : null

export function Armazon({ enlaces, maximoAbajo = 5, children }: { enlaces: Enlace[]; maximoAbajo?: number; children: ReactNode }) {
  const { db, usuario, enLinea, cola } = useCuenta()
  const { pathname } = useLocation()
  const [abierto, setAbierto] = useState(() => (localStorage.getItem(CLAVE_MENU) ?? (innerWidth >= 1536 ? '1' : '0')) === '1')
  const [menu, setMenu] = useState(false)
  const [avisos, setAvisos] = useState(false)
  const contenido = useRef<HTMLElement>(null)
  useEffect(() => setMenu(false), [pathname])

  const { nombre, rol } = useIdentidad()
  const IconoRol = ICONO_ROL[usuario.rol]
  const sinLeer = db.notificaciones.filter((n) => n.para === bandeja(usuario) && !n.leida).length
  const conflictos = cola.filter((c) => c.actorId === usuario.id && c.error)
  const sobran = enlaces.length > maximoAbajo
  const abajo = sobran ? enlaces.slice(0, maximoAbajo - 1) : enlaces
  const fila = 'relative flex min-h-10 items-center gap-3 rounded-md px-3 text-sm transition-colors'
  const lateral = `${fila} w-full text-white/75 hover:bg-white/10 hover:text-white`
  const visible = abierto ? 'truncate' : 'sr-only'

  return (
    <div className="flex h-dvh overflow-hidden">
      <a href="#contenido" onClick={(e) => { e.preventDefault(); contenido.current?.focus() }} className="fixed left-2 top-2 z-50 -translate-y-20 rounded-md bg-white px-4 py-3 font-semibold shadow-flota focus:translate-y-0">Ir al contenido</a>

      <aside className={`hidden shrink-0 flex-col overflow-y-auto overflow-x-hidden bg-noche px-3 py-4 transition-[width] duration-250 ease-natural lg:flex ${abierto ? 'w-58' : 'w-17'}`}>
        <Link to="/" aria-label="DOMI, ir al inicio" className="mb-5 flex h-9 items-center gap-3 px-1"><Logo className="size-9 shrink-0" />{abierto && <Marca claro />}</Link>
        <nav aria-label="Principal" className="grid gap-1">
          {enlaces.map((e) => (
            <NavLink key={e.a} to={e.a} end title={abierto ? undefined : e.texto} className={({ isActive }) => `${fila} ${isActive ? 'bg-vivo font-semibold text-white' : 'text-white/75 hover:bg-white/10 hover:text-white'}`}>
              <e.icono size={20} strokeWidth={1.8} className="shrink-0" aria-hidden /><span className={visible}>{e.texto}</span>
              <Contador n={e.pendientes ?? 0} className={abierto ? 'ml-auto' : 'absolute -right-1 -top-1'} />
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto grid gap-1 pt-4">
          <button type="button" title={abierto ? undefined : 'Ampliar el menú'} aria-expanded={abierto} className={lateral} onClick={() => { setAbierto(!abierto); localStorage.setItem(CLAVE_MENU, abierto ? '0' : '1') }}>
            {abierto ? <ChevronsLeft size={20} className="shrink-0" aria-hidden /> : <ChevronsRight size={20} className="shrink-0" aria-hidden />}<span className={visible}>{abierto ? 'Reducir el menú' : 'Ampliar el menú'}</span>
          </button>
          {abierto && !conServidor && <p className="px-3 pt-2 text-xs text-white/60">Datos de demostración</p>}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-[calc(3.5rem+env(safe-area-inset-top))] shrink-0 items-center gap-2 border-b border-borde bg-white pl-3 pr-1.5 pt-[env(safe-area-inset-top)] lg:h-13 lg:pl-6 lg:pr-4">
          <Link to="/" className="grid size-11 shrink-0 place-items-center lg:hidden" aria-label="DOMI, ir al inicio"><Logo className="size-8" /></Link>
          <button type="button" onClick={() => setMenu(true)} aria-label={`${rol}: ${nombre}. Abrir mi cuenta`} className="flex min-h-11 min-w-0 items-center gap-2.5 rounded-md px-1.5 text-left transition-colors hover:bg-fondo">
            <span aria-hidden className={`grid size-9 shrink-0 place-items-center rounded-md lg:size-8 ${COLOR_ROL[usuario.rol]}`}><IconoRol size={19} strokeWidth={1.9} /></span>
            <span className="min-w-0 lg:flex lg:items-center lg:gap-2.5">
              <span className="block truncate text-sm font-semibold leading-5">{nombre}</span>
              <span className={`block truncate text-xs font-semibold leading-4 lg:rounded-sm lg:px-1.5 lg:py-1 ${TEXTO_ROL[usuario.rol]}`}>{rol}</span>
            </span>
            <ChevronDown size={16} className="shrink-0 text-suave" aria-hidden />
          </button>
          {!conServidor && <span className="ml-auto rounded-sm bg-fondo px-1.5 py-0.5 text-xs text-suave">Demo</span>}
          <span className={`relative ${conServidor ? 'ml-auto' : ''}`}><BotonIcono icono={Bell} texto={sinLeer ? `Avisos, ${sinLeer} sin leer` : 'Avisos'} onClick={() => setAvisos(true)} />{sinLeer > 0 && <span aria-hidden className="pointer-events-none absolute right-0 top-0"><Contador n={sinLeer} /></span>}</span>
        </header>

        {!enLinea && (
          <p role="status" className="flex shrink-0 flex-wrap items-center justify-center gap-x-2 bg-ambar-claro px-4 text-sm font-medium text-ambar-texto">
            <CloudOff size={16} aria-hidden /><span className="py-2.5">Sin conexión.{cola.length > 0 && ` ${cola.length === 1 ? '1 cambio' : `${cola.length} cambios`} por enviar.`}</span>
            {conexionSimuladaCortada() && <button type="button" className="min-h-10 px-1 font-semibold underline underline-offset-4" onClick={() => simularCorte(false)}>Recuperar señal</button>}
          </p>
        )}
        {conflictos.map((c) => (
          <div key={c.comando.id} role="alert" className="flex shrink-0 flex-wrap items-center justify-center gap-x-3 bg-rojo-claro px-4 py-1 text-sm text-rojo-texto">
            <span>Un cambio guardado sin conexión no se aplicó: {c.error} Avisa a la central.</span>
            <button type="button" className="min-h-10 font-semibold underline underline-offset-4" onClick={() => descartarDeCola(c.comando.id)}>Entendido</button>
          </div>
        ))}

        <main ref={contenido} key={pathname} tabIndex={-1} id="contenido" className="relative min-h-0 flex-1 outline-none"><Contencion>{children}</Contencion></main>

        <nav aria-label="Principal" className="flex shrink-0 border-t border-borde bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
          {abajo.map((e) => (
            <NavLink key={e.a} to={e.a} end className={({ isActive }) => `relative flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-xs transition-colors ${isActive ? 'font-semibold text-azul' : 'font-medium text-suave'}`}>
              {({ isActive }) => <>
                <span className={`relative grid h-7 place-items-center rounded-full transition-colors duration-200 ${e.destacado ? 'w-11 bg-azul text-white' : `w-12 ${isActive ? 'bg-azul-claro' : ''}`}`}><e.icono size={e.destacado ? 21 : 20} strokeWidth={isActive ? 2.1 : 1.8} aria-hidden /><Contador n={e.pendientes ?? 0} className="absolute -right-1 -top-1" /></span>
                <span className="max-w-full truncate px-0.5">{e.corto ?? e.texto}</span>
              </>}
            </NavLink>
          ))}
          {sobran && <button type="button" onClick={() => setMenu(true)} className="flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium text-suave"><span className="grid h-7 place-items-center"><Menu size={20} strokeWidth={1.8} aria-hidden /></span>Más</button>}
        </nav>
      </div>

      {menu && (
        <Dialogo titulo={nombre} alCerrar={() => setMenu(false)}>
          <p className="mb-3 text-sm text-suave">Entraste como <b className="font-semibold text-tinta">{rol}</b>{usuario.usuario && <>, con el usuario <b className="font-semibold text-tinta">{usuario.usuario}</b></>}.</p>
          <nav aria-label="Más opciones" className="mb-2 grid lg:hidden">
            {enlaces.slice(abajo.length).map((e) => <Link key={e.a} to={e.a} onClick={() => setMenu(false)} className="flex min-h-12 items-center gap-3 border-b border-borde font-medium"><e.icono size={20} strokeWidth={1.8} className="text-azul" aria-hidden />{e.texto}</Link>)}
          </nav>
          <Preferencias />
        </Dialogo>
      )}
      {avisos && <Bandeja alCerrar={() => setAvisos(false)} />}
    </div>
  )
}

const COLOR_ROL: Record<Rol, string> = { emprendimiento: 'bg-naranja-claro text-naranja-texto', movil: 'bg-azul-claro text-azul', central: 'bg-noche text-white' }
const TEXTO_ROL: Record<Rol, string> = { emprendimiento: 'text-naranja-texto lg:bg-naranja-claro', movil: 'text-azul lg:bg-azul-claro', central: 'text-[#505c70] lg:bg-[#eef1f5]' }
/** Quién entró y con qué tipo de usuario. */
function useIdentidad() {
  const { db, usuario } = useCuenta()
  if (usuario.rol === 'movil') return { nombre: `Móvil ${db.moviles.find((m) => m.id === usuario.id)!.codigo}`, rol: 'Domiciliario' }
  if (usuario.rol === 'emprendimiento') return { nombre: db.emprendimientos.find((e) => e.id === usuario.id)!.nombre, rol: 'Negocio' }
  const permiso = SUBROLES[usuario.subrol!]
  return { nombre: usuario.nombre, rol: permiso === usuario.nombre ? 'Central' : `Central · ${permiso}` }
}

export function Preferencias() {
  const { usuario, salir, enLinea } = useCuenta()
  const navegar = useNavigate()
  const [reducido, setReducido] = useState(movimientoElegido)
  const [clave, setClave] = useState(false)
  return (
    <div className="grid gap-2">
      <Casilla etiqueta="Reducir las animaciones" valor={reducido} alCambiar={(v) => { aplicarMovimiento(v); setReducido(v) }} />
      {usuario.rol === 'movil' && enLinea && !conServidor && <Boton variante="secundario" icono={SignalZero} onClick={() => simularCorte(true)}>Simular pérdida de señal</Boton>}
      {conServidor && <Boton variante="secundario" icono={KeyRound} onClick={() => setClave(true)}>Cambiar mi contraseña</Boton>}
      <Boton variante="secundario" icono={LogOut} onClick={() => { salir(); navegar('/') }}>{conServidor ? 'Cerrar sesión' : 'Cambiar de perfil'}</Boton>
      {clave && <CambiarMiClave alCerrar={() => setClave(false)} />}
    </div>
  )
}

function Bandeja({ alCerrar }: { alCerrar: () => void }) {
  const { db, usuario, ahora, hacer } = useCuenta()
  const lista = db.notificaciones.filter((n) => n.para === bandeja(usuario)).reverse().slice(0, 40)
  const visibles = new Set(domiciliosVisibles(db, usuario).map((d) => d.id))
  return (
    <Dialogo titulo="Avisos" alCerrar={alCerrar}>
      {lista.length === 0 && <Vacio icono={Bell}>No tienes avisos.</Vacio>}
      {lista.some((n) => !n.leida) && <Boton variante="accion" icono={CheckCheck} className="mb-2 w-full" onClick={() => hacer('marcarLeidas', {})}>Marcar como leídos</Boton>}
      <ul className="divide-y divide-borde">
        {lista.map((n) => (
          <li key={n.id} className="flex gap-3 py-3">
            <span aria-hidden className={`mt-1.5 size-2 shrink-0 rounded-full ${n.leida ? 'bg-borde' : 'bg-naranja'}`} />
            <div className="min-w-0">
              {n.domicilioId && visibles.has(n.domicilioId)
                ? <Link to={`/domicilio/${n.domicilioId}`} onClick={alCerrar} className={`text-azul underline-offset-4 hover:underline ${n.leida ? '' : 'font-semibold'}`}>{n.texto}</Link>
                : <span className={n.leida ? '' : 'font-semibold'}>{n.texto}</span>}
              <span className="block text-sm text-suave">{hace(n.fecha, ahora)}{!n.leida && ' · sin leer'}</span>
            </div>
          </li>
        ))}
      </ul>
    </Dialogo>
  )
}

export function PantallaEstado({ icono: Icono, titulo, children, accion }: { icono: LucideIcon; titulo: string; children: ReactNode; accion?: ReactNode }) {
  return (
    <main className="mx-auto grid min-h-full max-w-sm content-center justify-items-center gap-3 p-6 text-center">
      <span className="grid size-14 place-items-center rounded-full bg-azul-claro text-azul"><Icono size={26} strokeWidth={1.8} aria-hidden /></span>
      <h1 className="text-2xl font-semibold">{titulo}</h1><div className="text-suave">{children}</div>{accion}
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
    <div className="h-dvh"><PantallaEstado icono={usuario!.estado === 'pendiente' ? CheckCheck : CircleX} titulo={`Cuenta ${usuario!.estado}`} accion={<Boton variante="secundario" onClick={salir}>{conServidor ? 'Cerrar sesión' : 'Cambiar de perfil'}</Boton>}>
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
    <div ref={ref} popover="manual" className="pointer-events-none fixed inset-x-3 bottom-auto top-[calc(3.75rem+env(safe-area-inset-top))] m-0 mx-auto w-auto max-w-sm bg-transparent p-1 lg:bottom-6 lg:left-auto lg:right-6 lg:top-auto lg:mx-0 lg:w-96">
      <div className="grid gap-2">
        {avisos.map((a) => (
          <div key={a.id} role={a.tono === 'error' ? 'alert' : 'status'} className="pointer-events-auto flex animate-sube items-center gap-3 rounded-lg bg-noche py-2 pl-3 pr-1 text-sm font-medium text-white shadow-flota">
            {a.tono === 'error' ? <CircleX size={22} className="shrink-0 text-[#ff9d9d]" aria-hidden /> : (
              <svg viewBox="0 0 24 24" className="size-7 shrink-0" aria-hidden fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="12" fill="#16a34a" stroke="none" /><path pathLength="1" className="trazo" d="m7 12.5 3.4 3.4L17.2 9" /></svg>
            )}
            <span className="flex-1">{a.texto}</span>
            <button type="button" aria-label="Cerrar mensaje" onClick={() => cerrarAviso(a.id)} className="grid size-10 shrink-0 place-items-center rounded-md hover:bg-white/10"><X size={16} aria-hidden /></button>
          </div>
        ))}
      </div>
    </div>
  )
}
