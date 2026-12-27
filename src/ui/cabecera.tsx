// La cabecera compartida: marca, pantalla y accesos de cuenta.
import { ArrowLeft, Bell } from 'lucide-react'
import { createContext, useContext, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link, NavLink } from 'react-router-dom'
import { Marca } from './iconos'

export interface Quien { nombre: string; rol: string; avisos?: number }
/** `barra` es el lugar de la cabecera donde cada pantalla escribe su nombre. */
export const Marco = createContext<{ barra: HTMLElement | null; quien: Quien | null; raices: string[] }>({ barra: null, quien: null, raices: [] })

const TINTES = ['bg-[#e0e9fd] text-azul', 'bg-[#fde4e4] text-[#8c2f3f]', 'bg-[#e9e2fc] text-[#4c2f9a]', 'bg-[#dff3e6] text-verde-texto', 'bg-[#fdebd3] text-naranja-texto']
/** Iniciales con un tinte estable para cada nombre. */
export function Avatar({ nombre, className = 'size-10 text-sm' }: { nombre: string; className?: string }) {
  const p = nombre.trim().split(/\s+/)
  const letras = /\d\d$/.test(p[p.length - 1]) ? p[p.length - 1].slice(-2) : ((p[0]?.[0] ?? '') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase()
  const i = [...nombre].reduce((s, l) => s + l.charCodeAt(0), 0) % TINTES.length
  return <span aria-hidden className={`grid shrink-0 place-items-center rounded-full font-bold ${TINTES[i]} ${className}`}>{letras}</span>
}

const BARRA = 'cabecera-app relative z-20 shrink-0 border-b border-borde bg-white'
/** Hasta dos líneas. Los nombres largos usan una letra algo menor para caber junto a la persona. */
const estiloTitulo = (t: string) => `cabecera-titulo line-clamp-2 min-w-0 text-center font-bold tracking-tight ${t.length > 24 ? 'text-xs leading-4 lg:text-base' : 'text-base leading-5 lg:text-lg'}`
const Volver = ({ alTocar }: { alTocar: () => void }) => <button type="button" aria-label="Volver" title="Volver" onClick={alTocar} className="cabecera-volver grid h-11 w-8 shrink-0 place-items-center rounded-lg text-azul transition-colors hover:bg-azul-claro active:scale-95 lg:w-11"><ArrowLeft size={21} strokeWidth={2} aria-hidden /></button>

function IdentidadMarca({ alVolver, estatica = false }: { alVolver?: () => void; estatica?: boolean }) {
  const marca = <Marca compacta={!!alVolver} />
  return <div className="cabecera-marca flex min-w-0 items-center gap-1 lg:gap-2">
    {alVolver && <Volver alTocar={alVolver} />}
    {estatica ? <span className="flex min-h-11 items-center gap-1.5">{marca}</span> : <Link to="/" aria-label="DOMI por AKORA, ir al inicio" className="flex min-h-11 items-center gap-1.5 rounded-lg lg:gap-2">{marca}</Link>}
  </div>
}

function Persona({ nombre, rol }: Quien) {
  return (
    <>
      <span className="hidden min-w-0 text-right xl:block"><span className="block truncate text-sm font-semibold leading-4.5">{nombre}</span><span className="block truncate text-xs leading-4 text-suave">{rol}</span></span>
      <Avatar nombre={nombre} className="size-9 text-sm ring-2 ring-white outline-1 outline-borde" />
    </>
  )
}
const ANCHO_PERSONA = 'flex min-h-11 min-w-11 items-center justify-end gap-2 rounded-xl px-1'

function AccesoAvisos({ avisos }: { avisos: number }) {
  return <NavLink to="/avisos" aria-label={avisos ? `Avisos, ${avisos} sin leer` : 'Avisos'} title="Avisos" className={({ isActive }) => `relative grid size-11 shrink-0 place-items-center rounded-xl border transition-colors ${isActive ? 'border-azul/20 bg-azul-claro text-azul' : 'border-transparent text-suave hover:border-borde hover:bg-fondo hover:text-azul'}`}>
    <Bell size={21} strokeWidth={1.9} aria-hidden />
    {avisos > 0 && <span aria-hidden className="absolute right-0 top-0 grid h-[17px] min-w-[17px] place-items-center rounded-full border-2 border-white bg-naranja px-0.5 text-[0.5625rem] font-bold leading-none tabular-nums text-noche">{avisos > 9 ? '9+' : avisos}</span>}
  </NavLink>
}

/** Pone la cabecera sobre su contenido. Sin `enlace`, la persona no se puede tocar. */
export function ConCabecera({ quien = null, enlace, raices = [], children }: { quien?: Quien | null; enlace?: string; raices?: string[]; children: ReactNode }) {
  const [barra, setBarra] = useState<HTMLElement | null>(null)
  return (
    <Marco.Provider value={{ barra, quien, raices }}>
      <header className={BARRA}>
        <div ref={setBarra} className="contents" />
        <div className="cabecera-cuenta flex min-w-0 items-center justify-end gap-0.5 lg:gap-3">
          {quien && (enlace
            ? <><AccesoAvisos avisos={quien.avisos ?? 0} /><NavLink to={enlace} aria-label={`${quien.rol}: ${quien.nombre}. Abrir mi cuenta`} className={({ isActive }) => `${ANCHO_PERSONA} transition-colors ${isActive ? 'bg-azul-claro' : 'hover:bg-fondo'}`}><Persona {...quien} /></NavLink></>
            : <div className={ANCHO_PERSONA}><Persona {...quien} /></div>)}
        </div>
      </header>
      {children}
    </Marco.Provider>
  )
}

/** Escribe el nombre de la pantalla en la cabecera. */
export function Cabecera({ titulo, alVolver }: { titulo: string; alVolver?: () => void }) {
  const { barra } = useContext(Marco)
  return barra && createPortal(
    <>
      <IdentidadMarca alVolver={alVolver} />
      {titulo && <h1 className={estiloTitulo(titulo)}>{titulo}</h1>}
    </>, barra)
}

/** La misma cabecera, en el celular, para una tarea que se abre encima. */
export function CabeceraDialogo({ id, titulo, alVolver }: { id: string; titulo: string; alVolver: () => void }) {
  const { quien } = useContext(Marco)
  return (
    <div className={`${BARRA} lg:hidden`}>
      <IdentidadMarca alVolver={alVolver} estatica /><h2 id={id} className={estiloTitulo(titulo)}>{titulo}</h2>
      <div className="cabecera-cuenta flex justify-end">{quien && <div className={ANCHO_PERSONA}><Persona {...quien} /></div>}</div>
    </div>
  )
}
