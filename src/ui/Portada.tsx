// La entrada a DOMI: la ilustración de la marca y, sobre una hoja blanca, lo que hay que hacer.
import type { ReactNode } from 'react'
import { useEscritorio } from './base'
import { ConCabecera } from './cabecera'
import { Escena } from './Escena'
import { Marca } from './iconos'

const CIELO = 'relative overflow-hidden bg-linear-to-b from-azul to-[#3f7fe4]'
const LEMA = 'Domicilios en Popayán, a un toque'

/** Mitad ilustrada del computador. */
const Lado = () => (
  <div className={`${CIELO} min-w-0 flex-1`}>
    <Escena className="absolute bottom-0 left-0" />
    <div className="absolute left-10 top-9 max-w-md text-white"><Marca clara grande /><p className="mt-5 text-balance text-[1.875rem] font-bold leading-9 tracking-tight">{LEMA}</p></div>
  </div>
)
const PANEL = 'h-full w-[max(28rem,42%)] shrink-0 bg-white'

/** Ingreso. La ilustración cede el alto que necesite el formulario. */
export function Portada({ children }: { children: ReactNode }) {
  const escritorio = useEscritorio()
  if (escritorio) return <main className="flex h-dvh"><Lado /><div className={`${PANEL} overflow-y-auto`}><div className="mx-auto grid min-h-full max-w-sm content-center px-4 py-8">{children}</div></div></main>
  return (
    <main className="flex h-dvh flex-col overflow-y-auto bg-white">
      <div className={`${CIELO} min-h-32 flex-1`}>
        <Escena className="absolute bottom-4 left-0" />
        <div className="absolute left-4 top-[calc(env(safe-area-inset-top)+1.25rem)] text-white"><Marca clara grande /><p className="mt-3 hidden max-w-[16ch] text-xl font-bold leading-6 tracking-tight [@media(min-height:760px)]:block">{LEMA}</p></div>
      </div>
      <div className="relative z-10 -mt-5 shrink-0 animate-sube rounded-t-xl bg-white px-4 pb-[calc(env(safe-area-inset-bottom)+0.5rem)] pt-5"><div className="mx-auto max-w-md">{children}</div></div>
    </main>
  )
}

/** Registro y recuperación: la cabecera de siempre; en computador, junto a la ilustración. */
export function MarcoAcceso({ children }: { children: ReactNode }) {
  const escritorio = useEscritorio()
  const cuerpo = <ConCabecera><div className="min-h-0 flex-1">{children}</div></ConCabecera>
  if (escritorio) return <main className="flex h-dvh"><Lado /><div className={`${PANEL} plana flex flex-col`}>{cuerpo}</div></main>
  return <main className="flex h-dvh flex-col pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]">{cuerpo}</main>
}
