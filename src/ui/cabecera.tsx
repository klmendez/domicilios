// La única cabecera de la aplicación, igual para todos: icono (o volver), pantalla y usuario.
import { ArrowLeft } from 'lucide-react'
import { createContext, useContext, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { Logo } from './iconos'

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

const BARRA = 'flex h-14 shrink-0 items-center gap-3 border-b border-borde bg-white px-4'
/** Hasta dos líneas. Los nombres largos usan una letra algo menor para caber junto a la persona. */
const estiloTitulo = (t: string) => `line-clamp-2 min-w-0 flex-1 font-bold tracking-tight lg:text-lg ${t.length > 24 ? 'text-[0.9375rem] leading-4.5' : 'text-[1.0625rem] leading-5'}`
const Volver = ({ alTocar }: { alTocar: () => void }) => <button type="button" aria-label="Volver" title="Volver" onClick={alTocar} className="-ml-2.5 grid size-11 shrink-0 place-items-center rounded-md transition-colors hover:bg-fondo active:scale-95"><ArrowLeft size={22} strokeWidth={1.9} aria-hidden /></button>

function Persona({ nombre, rol, avisos = 0 }: Quien) {
  return (
    <>
      <span className="min-w-0 text-right"><span className="block truncate text-sm font-semibold leading-4.5">{nombre}</span><span className="block truncate text-xs leading-4 text-suave">{rol}</span></span>
      <span className="relative shrink-0"><Avatar nombre={nombre} className="size-9 text-sm" />{avisos > 0 && <span aria-hidden className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full border-2 border-white bg-naranja px-1 text-[0.6875rem] font-bold tabular-nums text-noche">{avisos > 9 ? '9+' : avisos}</span>}</span>
    </>
  )
}
const ANCHO_PERSONA = 'flex min-h-11 max-w-38 shrink-0 items-center gap-2 lg:max-w-72'

/** Pone la cabecera sobre su contenido. Sin `enlace`, la persona no se puede tocar. */
export function ConCabecera({ quien = null, enlace, raices = [], children }: { quien?: Quien | null; enlace?: string; raices?: string[]; children: ReactNode }) {
  const [barra, setBarra] = useState<HTMLElement | null>(null)
  return (
    <Marco.Provider value={{ barra, quien, raices }}>
      <header className={BARRA}>
        <div ref={setBarra} className="flex min-w-0 flex-1 items-center gap-2.5" />
        {quien && (enlace
          ? <Link to={enlace} aria-label={`${quien.rol}: ${quien.nombre}. Abrir mi cuenta${quien.avisos ? `, ${quien.avisos} ${quien.avisos === 1 ? 'aviso' : 'avisos'} sin leer` : ''}`} className={`${ANCHO_PERSONA} rounded-md`}><Persona {...quien} /></Link>
          : <div className={ANCHO_PERSONA}><Persona {...quien} /></div>)}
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
      {alVolver ? <Volver alTocar={alVolver} /> : <Link to="/" aria-label="DOMI, ir al inicio" className="grid size-11 shrink-0 place-items-center -ml-1"><Logo className="size-9" /></Link>}
      <h1 className={estiloTitulo(titulo)}>{titulo}</h1>
    </>, barra)
}

/** La misma cabecera, en el celular, para una tarea que se abre encima. */
export function CabeceraDialogo({ id, titulo, alVolver }: { id: string; titulo: string; alVolver: () => void }) {
  const { quien } = useContext(Marco)
  return (
    <div className={`${BARRA} lg:hidden`}>
      <Volver alTocar={alVolver} /><h2 id={id} className={estiloTitulo(titulo)}>{titulo}</h2>
      {quien && <div className={ANCHO_PERSONA}><Persona {...quien} /></div>}
    </div>
  )
}
