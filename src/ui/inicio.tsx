import { ArrowUpRight, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Cabecera } from './cabecera'

/** Los inicios comparten la composición, la acción dominante y los accesos secundarios. */
type CabeceraInicio = { nombre: string; detalle: string; titulo: string } | { encabezado: ReactNode }

export function InicioApp({ children, ...cabecera }: CabeceraInicio & { children: ReactNode }) {
  return (
    <div className="inicio-app h-full overflow-y-auto overscroll-contain">
      <Cabecera titulo="" />
      <div className="inicio-app-contenido mx-auto flex min-h-full w-full max-w-xl flex-col px-5 py-5 sm:px-8 lg:max-w-3xl lg:px-12 lg:py-8">
        {'encabezado' in cabecera ? cabecera.encabezado : <div className="shrink-0">
          <p className="truncate text-sm font-semibold text-tinta lg:text-base">{cabecera.nombre}</p>
          <p className="text-[0.8125rem] text-suave lg:text-sm">{cabecera.detalle}</p>
          <h1 className="mt-4 text-[1.875rem] font-bold leading-[1.15] tracking-[-0.045em] text-noche lg:mt-6 lg:text-[2.5rem]">{cabecera.titulo}</h1>
        </div>}
        {children}
      </div>
    </div>
  )
}

export function AccionCircular({ a, icono: Icono, titulo, numero, compacta = false }: { a: string; icono: LucideIcon; titulo: ReactNode; numero?: number; compacta?: boolean }) {
  return (
    <div className={`inicio-app-accion flex flex-1 items-center justify-center py-5 ${compacta ? 'inicio-app-accion-compacta' : ''}`}>
      <div className="inicio-app-orbita relative grid aspect-square place-items-center rounded-full">
        <Link to={a} className="inicio-app-burbuja group relative z-10 flex aspect-square w-[83%] flex-col items-center justify-center gap-2 rounded-full text-center text-white transition-transform duration-250 hover:scale-[1.035] active:scale-95">
          {numero === undefined ? <Icono className="size-10 lg:size-12" strokeWidth={1.7} aria-hidden /> : <><Icono size={25} strokeWidth={1.7} aria-hidden /><span className="text-4xl font-bold leading-none tabular-nums">{numero}</span></>}
          <span className="max-w-[90%] text-lg font-bold leading-[1.15] tracking-tight lg:text-2xl">{titulo}</span>
          <ArrowUpRight className="absolute bottom-[13%] right-[17%] size-4 text-white/75 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden />
        </Link>
        <span aria-hidden className="absolute right-[14%] top-[7%] size-4 rounded-full border-[3px] border-white bg-naranja shadow-sm" />
        <span aria-hidden className="absolute bottom-[13%] left-[8%] size-2.5 rounded-full bg-azul/30" />
      </div>
    </div>
  )
}

type Destino = { a: string; alTocar?: never } | { a?: never; alTocar: () => void }
export function AccesoCircular({ a, alTocar, icono: Icono, titulo, detalle, numero, aviso = false }: Destino & { icono: LucideIcon; titulo: string; detalle?: ReactNode; numero?: number; aviso?: boolean }) {
  const clase = 'group flex min-w-0 flex-col items-center justify-start gap-2 rounded-2xl px-1 py-2 text-center font-semibold text-tinta transition-colors hover:text-azul active:bg-azul-claro/50'
  const dentro = <>
    <span className={`relative grid size-15 shrink-0 place-items-center rounded-full border border-white shadow-[0_2px_8px_rgb(21_83_183/0.06)] transition-transform group-active:scale-90 ${aviso ? 'bg-naranja-claro text-naranja-texto' : 'bg-white text-azul ring-1 ring-azul/10'}`}>
      <Icono size={25} strokeWidth={1.75} aria-hidden />
      {numero !== undefined && <span className={`absolute -right-1 -top-1 grid h-6 min-w-6 place-items-center rounded-full border-2 border-fondo px-1 text-xs font-bold tabular-nums ${aviso ? 'bg-naranja text-noche' : 'bg-azul text-white'}`}>{numero > 99 ? '99+' : numero}</span>}
    </span>
    <span className="text-sm leading-5">{titulo}{detalle && <span className="mt-0.5 block text-xs font-normal leading-4 text-suave">{detalle}</span>}</span>
  </>
  return a !== undefined ? <Link to={a} className={clase}>{dentro}</Link> : <button type="button" onClick={alTocar} className={clase}>{dentro}</button>
}

export function AccesoAncho({ a, icono: Icono, titulo, detalle }: { a: string; icono: LucideIcon; titulo: string; detalle: ReactNode }) {
  return (
    <Link to={a} className="inicio-app-acceso-ancho group flex shrink-0 items-center gap-3 rounded-[1.25rem] border border-azul/10 bg-white p-3.5 shadow-[0_3px_16px_rgb(21_83_183/0.04)] transition-colors hover:border-azul/25 active:bg-azul-claro/60 lg:p-4">
      <span className="grid size-12 shrink-0 place-items-center rounded-full bg-azul-claro text-azul transition-transform group-active:scale-90"><Icono size={25} strokeWidth={1.9} aria-hidden /></span>
      <span className="min-w-0 flex-1"><span className="block text-base font-bold tracking-tight">{titulo}</span><span className="block text-xs leading-4 text-suave sm:text-sm">{detalle}</span></span>
      <ArrowUpRight size={19} strokeWidth={1.8} className="shrink-0 text-azul transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden />
    </Link>
  )
}
