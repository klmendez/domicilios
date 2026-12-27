// La entrada a DOMI, con la misma identidad visual que el resto de la aplicación.
import type { ReactNode } from 'react'
import { useEscritorio } from './base'
import { ConCabecera } from './cabecera'
import { Marca } from './iconos'

const LEMA = 'Domicilios en Popayán, a un toque'

function PresentacionMarca() {
  return <div className="flex flex-col items-center justify-center gap-5 text-center">
    <Marca grande />
    <p className="max-w-[24ch] text-balance text-lg font-bold tracking-tight text-noche lg:text-3xl">{LEMA}</p>
  </div>
}

const Lado = () => (
  <div className="inicio-app grid min-w-0 flex-1 content-center justify-items-center px-8">
    <PresentacionMarca />
  </div>
)
const PANEL = 'h-full w-[max(28rem,42%)] shrink-0 bg-white'

/** La marca cede el alto que necesite el formulario. */
export function Portada({ children }: { children: ReactNode }) {
  const escritorio = useEscritorio()
  if (escritorio) return <main className="flex h-dvh"><Lado /><div className={`${PANEL} overflow-y-auto`}><div className="mx-auto grid min-h-full max-w-sm content-center px-4 py-8">{children}</div></div></main>
  return (
    <main className="inicio-app flex h-dvh flex-col overflow-y-auto">
      <div className="grid min-h-fit flex-1 content-center justify-items-center px-5 pb-5 pt-[calc(env(safe-area-inset-top)+1.25rem)]">
        <PresentacionMarca />
      </div>
      <div className="relative z-10 shrink-0 animate-sube rounded-t-[28px] bg-white px-5 pb-[calc(env(safe-area-inset-bottom)+1rem)] pt-5 shadow-hoja"><div className="mx-auto max-w-md">{children}</div></div>
    </main>
  )
}

/** Registro y recuperación: la cabecera compartida. */
export function MarcoAcceso({ children }: { children: ReactNode }) {
  const escritorio = useEscritorio()
  const cuerpo = <ConCabecera><div className="min-h-0 flex-1">{children}</div></ConCabecera>
  if (escritorio) return <main className="flex h-dvh"><Lado /><div className={`${PANEL} plana flex flex-col`}>{cuerpo}</div></main>
  return <main className="flex h-dvh flex-col pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]">{cuerpo}</main>
}
