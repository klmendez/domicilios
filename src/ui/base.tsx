import { ChevronLeft, CircleAlert, Clock, Inbox, Info, Motorbike, WifiOff, X, type LucideIcon } from 'lucide-react'
import {
  createContext, useContext, useEffect, useId, useRef, useState, useSyncExternalStore,
  type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes,
} from 'react'
import { Link } from 'react-router-dom'
import type { EstadoDomicilio } from '../dominio/tipos'
import type { EstadoMovil } from '../dominio/consultas'
import { ESTADOS, ESTADOS_MOVIL } from './formato'
import { ICONO_ESTADO } from './iconos'

const consulta = matchMedia('(min-width: 64rem)')
/** Computador y celular tienen composiciones distintas, no solo tamaños distintos. */
export const useEscritorio = () =>
  useSyncExternalStore((f) => { consulta.addEventListener('change', f); return () => consulta.removeEventListener('change', f) }, () => consulta.matches)

// ---------------------------------------------------------------- Botones
type Variante = 'primario' | 'accion' | 'secundario' | 'peligro' | 'texto'
const VARIANTES: Record<Variante, string> = {
  primario: 'bg-azul text-white hover:bg-vivo',
  accion: 'bg-azul-claro text-azul hover:bg-azul hover:text-white',
  secundario: 'border border-borde bg-white text-tinta hover:border-control hover:bg-fondo',
  peligro: 'bg-rojo-claro text-rojo-texto hover:bg-rojo hover:text-white',
  texto: 'text-azul hover:bg-azul-claro',
}
export const claseBoton = (v: Variante = 'primario') =>
  `inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-md px-4 text-sm font-semibold transition-[background-color,color,border-color,scale] duration-120 active:scale-[0.97] disabled:scale-100 disabled:border-transparent disabled:bg-borde disabled:text-suave lg:min-h-9 lg:px-3 ${VARIANTES[v]}`

/** Se bloquea mientras la acción termina, para evitar envíos dobles. */
export function Boton({ variante, icono: Icono, className = '', onClick, disabled, type = 'button', children, ...p }:
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> & { variante?: Variante; icono?: LucideIcon; onClick?: () => unknown }) {
  const [ocupado, setOcupado] = useState(false)
  return (
    <button {...p} type={type} disabled={disabled || ocupado} aria-busy={ocupado || undefined} className={`${claseBoton(variante)} ${className}`}
      onClick={onClick && (async () => { setOcupado(true); try { await onClick() } finally { setOcupado(false) } })}>
      {Icono && <Icono size={18} strokeWidth={1.9} aria-hidden />}{children}
    </button>
  )
}
export const BotonIcono = ({ icono: Icono, texto, className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { icono: LucideIcon; texto: string }) => (
  <button type="button" {...p} aria-label={texto} title={texto} className={`grid size-11 shrink-0 place-items-center rounded-md transition-colors hover:bg-borde/60 active:scale-95 lg:size-9 ${className}`}><Icono size={20} strokeWidth={1.8} aria-hidden /></button>
)

// ------------------------------------------------------------ Composición
/** Página con desplazamiento propio. En celular las superficies van de borde a borde. */
export function Pagina({ titulo, detalle, acciones, volver, children, estrecha }: {
  titulo: ReactNode; detalle?: ReactNode; acciones?: ReactNode; volver?: string; children: ReactNode; estrecha?: boolean
}) {
  return (
    <div className="h-full overflow-y-auto">
      <div className={`animate-vista px-4 pb-8 pt-4 sm:px-5 lg:px-8 lg:pt-6 ${estrecha ? 'mx-auto max-w-5xl' : 'max-w-[96rem]'}`}>
        {volver && <Link to={volver} className="-ml-2 mb-1 inline-flex min-h-11 items-center gap-1 rounded-md pr-3 text-sm font-semibold text-azul lg:min-h-9"><ChevronLeft size={18} aria-hidden />Volver</Link>}
        <header className="mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 lg:mb-5">
          <div className="min-w-0"><h1 className="text-2xl font-semibold leading-8 lg:text-[1.75rem] lg:leading-9">{titulo}</h1>{detalle && <p className="mt-0.5 text-suave">{detalle}</p>}</div>
          {acciones && <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:*:flex-1">{acciones}</div>}
        </header>
        {children}
      </div>
    </div>
  )
}
export const Superficie = ({ titulo, accion, children, className = '' }: { titulo?: ReactNode; accion?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={`min-w-0 bg-white px-4 py-4 max-sm:-mx-4 max-sm:border-y max-sm:border-borde sm:rounded-lg sm:px-5 sm:ring-1 sm:ring-borde ${className}`}>
    {(titulo || accion) && <div className="mb-1 flex min-h-8 items-center justify-between gap-3">{titulo && <h2 className="text-base font-semibold">{titulo}</h2>}{accion}</div>}
    {children}
  </section>
)
export const Rotulo = ({ children, className = '' }: { children: ReactNode; className?: string }) => <p className={`text-xs font-medium text-suave ${className}`}>{children}</p>
export function Vacio({ icono: Icono = Inbox, children, accion }: { icono?: LucideIcon; children: ReactNode; accion?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-5 text-center text-suave">
      <span className="grid size-11 place-items-center rounded-full bg-azul-claro text-azul"><Icono size={20} strokeWidth={1.8} aria-hidden /></span>
      <p className="max-w-[34ch]">{children}</p>{accion}
    </div>
  )
}
export const Cifras = ({ datos }: { datos: [string, ReactNode][] }) => (
  <dl className="flex flex-wrap gap-x-8 gap-y-3">
    {datos.map(([t, v]) => <div key={t}><dt className="text-xs font-medium text-suave">{t}</dt><dd className="importe text-xl">{v}</dd></div>)}
  </dl>
)

// ---------------------------------------------------------------- Estados
export type Tono = 'azul' | 'verde' | 'naranja' | 'ambar' | 'rojo' | 'gris'
export const TONOS: Record<Tono, string> = {
  azul: 'bg-azul-claro text-azul', verde: 'bg-verde-claro text-verde-texto', naranja: 'bg-naranja-claro text-naranja-texto',
  ambar: 'bg-ambar-claro text-ambar-texto', rojo: 'bg-rojo-claro text-rojo-texto', gris: 'bg-[#eef1f5] text-[#505c70]',
}
export const Insignia = ({ tono = 'gris', icono: Icono, children }: { tono?: Tono; icono?: LucideIcon; children: ReactNode }) => (
  <span className={`inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-sm px-1.5 text-xs font-semibold transition-colors duration-250 ${TONOS[tono]}`}>
    {Icono && <Icono size={14} strokeWidth={2.1} aria-hidden />}{children}
  </span>
)
/** Naranja: espera una acción. Azul: en curso. Verde: cumplido. Rojo: problema. Ámbar: atención. */
export const TONO_ESTADO: Record<EstadoDomicilio, Tono> = {
  solicitado: 'naranja', cotizado: 'naranja', aceptado: 'naranja', asignado: 'azul', recogido: 'azul', entregado: 'verde',
  rechazado: 'rojo', cancelado: 'gris', novedad: 'rojo', devolucion_en_curso: 'ambar', devuelto: 'gris',
}
export const Estado = ({ de }: { de: EstadoDomicilio }) => <Insignia key={de} tono={TONO_ESTADO[de]} icono={ICONO_ESTADO[de]}>{ESTADOS[de]}</Insignia>
const MOVIL: Record<EstadoMovil, [Tono, LucideIcon]> = { disponible: ['azul', Motorbike], ocupado: ['naranja', Motorbike], sin_senal: ['ambar', Clock], desconectado: ['gris', WifiOff] }
/** Mismos colores que en el mapa: con servicios es naranja aunque aún tenga cupo. */
export function EstadoDeMovil({ de, activos }: { de: EstadoMovil; activos: number }) {
  const e = de === 'disponible' && activos > 0 ? 'ocupado' : de
  return <Insignia tono={MOVIL[e][0]} icono={MOVIL[e][1]}>{ESTADOS_MOVIL[e]}</Insignia>
}
export function Nota({ tono = 'azul', icono, children }: { tono?: Tono; icono?: LucideIcon; children: ReactNode }) {
  const Icono = icono ?? (tono === 'rojo' || tono === 'ambar' ? CircleAlert : Info)
  return <div className={`flex gap-2.5 rounded-md px-3 py-2.5 text-sm ${TONOS[tono]}`}><Icono size={18} strokeWidth={1.9} className="mt-px shrink-0" aria-hidden /><div className="min-w-0">{children}</div></div>
}

// ------------------------------------------------------------- Formularios
export const CONTROL = 'min-h-11 w-full rounded-md border border-control bg-white px-3 text-base transition-[border-color,box-shadow] hover:border-suave focus:border-vivo focus:shadow-[0_0_0_3px_rgb(37_99_235/0.16)] focus:outline-none disabled:border-borde disabled:bg-fondo aria-invalid:border-rojo lg:min-h-10 lg:text-sm'
interface Comun { etiqueta: string; ayuda?: ReactNode; error?: string }
export function Campo({ etiqueta, ayuda, error, children }: Comun & { children: (id: string, a: { 'aria-describedby'?: string; 'aria-invalid'?: true }) => ReactNode }) {
  const id = useId()
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">{etiqueta}</label>
      {children(id, { 'aria-describedby': error || ayuda ? `${id}-a` : undefined, 'aria-invalid': error ? true : undefined })}
      {(error || ayuda) && <p id={`${id}-a`} className={`mt-1.5 text-sm ${error ? 'font-medium text-rojo-texto' : 'text-suave'}`}>{error || ayuda}</p>}
    </div>
  )
}
type Entrada = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>
/** `validar` se comprueba al salir del campo y luego mientras se corrige. */
export function Texto({ etiqueta, ayuda, valor, alCambiar, validar, onBlur, ...p }: Omit<Comun, 'error'> & Entrada & { valor: string; alCambiar: (v: string) => void; validar?: (v: string) => string | false }) {
  const [tocado, setTocado] = useState(false)
  const error = tocado ? (validar?.(valor) || undefined) : undefined
  return (
    <Campo etiqueta={etiqueta} ayuda={ayuda} error={error}>
      {(id, a) => <input {...p} {...a} id={id} value={valor} onBlur={(e) => { setTocado(!!valor); onBlur?.(e) }} onChange={(e) => alCambiar(e.target.value)} className={CONTROL} />}
    </Campo>
  )
}
/** Valor en pesos: solo dígitos, con separador de miles mientras se escribe. */
export function Dinero({ etiqueta, ayuda, error, valor, alCambiar, ...p }: Comun & Entrada & { valor: number | null; alCambiar: (v: number | null) => void }) {
  return (
    <Campo etiqueta={etiqueta} ayuda={ayuda} error={error}>
      {(id, a) => (
        <div className="relative">
          <span aria-hidden className="absolute left-3 top-1/2 -translate-y-1/2 text-suave">$</span>
          <input {...p} {...a} id={id} inputMode="numeric" autoComplete="off" className={`${CONTROL} pl-7! font-semibold tabular-nums`}
            value={valor === null ? '' : valor.toLocaleString('es-CO')}
            onChange={(e) => { const d = e.target.value.replace(/\D/g, '').slice(0, 10); alCambiar(d ? Number(d) : null) }} />
        </div>
      )}
    </Campo>
  )
}
export function Lista<T extends string>({ etiqueta, ayuda, error, valor, alCambiar, opciones, ...p }:
  Comun & { valor: T; alCambiar: (v: T) => void; opciones: Record<string, string> | [string, string][] } & Omit<SelectHTMLAttributes<HTMLSelectElement>, 'value' | 'onChange'>) {
  const pares = Array.isArray(opciones) ? opciones : Object.entries(opciones)
  return (
    <Campo etiqueta={etiqueta} ayuda={ayuda} error={error}>
      {(id, a) => <select {...p} {...a} id={id} value={valor} onChange={(e) => alCambiar(e.target.value as T)} className={CONTROL}>{pares.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>}
    </Campo>
  )
}
/** Pocas opciones a la vista: se elige con un toque. */
export function Opciones<T extends string>({ etiqueta, valor, alCambiar, opciones, columnas }: {
  etiqueta: string; valor: T; alCambiar: (v: T) => void; opciones: { v: T; t: string; detalle?: string; icono?: LucideIcon }[]; columnas?: boolean
}) {
  const nombre = useId()
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-sm font-medium">{etiqueta}</legend>
      <div className={`grid gap-2 ${columnas ? 'grid-cols-[repeat(auto-fit,minmax(6.5rem,1fr))]' : ''}`}>
        {opciones.map(({ v, t, detalle, icono: Icono }) => (
          <label key={v} className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-md border px-3 py-2 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-vivo ${columnas ? 'justify-center text-center' : ''} ${v === valor ? 'border-azul bg-azul-claro text-azul' : 'border-borde bg-white hover:border-control'}`}>
            <input type="radio" name={nombre} checked={v === valor} onChange={() => alCambiar(v)} className="sr-only" />
            {Icono && <Icono size={18} strokeWidth={1.9} className="shrink-0" aria-hidden />}
            <span className="min-w-0"><span className="block text-sm font-semibold">{t}</span>{detalle && <span className="block truncate text-sm text-suave">{detalle}</span>}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
export function Casilla({ etiqueta, valor, alCambiar }: { etiqueta: ReactNode; valor: boolean; alCambiar: (v: boolean) => void }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm lg:min-h-9">
      <input type="checkbox" checked={valor} onChange={(e) => alCambiar(e.target.checked)} className="size-5 shrink-0 accent-azul" /><span>{etiqueta}</span>
    </label>
  )
}
export function Interruptor({ etiqueta, activo, alCambiar }: { etiqueta: string; activo: boolean; alCambiar: () => unknown }) {
  const [ocupado, setOcupado] = useState(false)
  return (
    <button type="button" role="switch" aria-checked={activo} aria-label={etiqueta} disabled={ocupado} onClick={async () => { setOcupado(true); try { await alCambiar() } finally { setOcupado(false) } }}
      className="group -m-1.5 grid h-11 w-16 shrink-0 place-items-center">
      <span className={`flex h-8 w-14 items-center rounded-full p-1 transition-colors duration-200 ${activo ? 'bg-vivo' : 'bg-control'}`}>
        <span className={`grid size-6 place-items-center rounded-full bg-white shadow transition-transform duration-200 group-active:scale-90 ${activo ? 'translate-x-6 text-azul' : 'text-suave'}`}><Motorbike size={14} strokeWidth={2.2} aria-hidden /></span>
      </span>
    </button>
  )
}
export function Segmentos<T extends string>({ etiqueta, valor, alCambiar, opciones }: { etiqueta: string; valor: T; alCambiar: (v: T) => void; opciones: { v: T; t: string; n?: number }[] }) {
  return (
    <div role="group" aria-label={etiqueta} className="flex rounded-md bg-[#eaeef4] p-1">
      {opciones.map(({ v, t, n }) => (
        <button key={v} type="button" aria-pressed={v === valor} onClick={() => alCambiar(v)}
          className={`flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-[7px] px-2 text-sm transition-[background-color,box-shadow] duration-200 lg:min-h-8 ${v === valor ? 'bg-white font-semibold text-tinta shadow-sm' : 'font-medium text-[#505c70] hover:text-tinta'}`}>
          {t}{n !== undefined && <span className={`text-xs tabular-nums ${v === valor ? 'text-azul' : ''}`}>{n}</span>}
        </button>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------- Diálogos
/** Dentro de un panel contextual, los formularios se abren en el mismo lugar en vez de tapar la pantalla. */
export const Incrustado = createContext(false)
export function Dialogo({ titulo, alCerrar, children }: { titulo: string; alCerrar: () => void; children: ReactNode }) {
  const enPanel = useContext(Incrustado)
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    if (enPanel) return
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [enPanel])
  if (enPanel)
    return (
      <section aria-labelledby={id} className="animate-panel p-4 pt-2">
        <div className="mb-3 flex items-center gap-1"><BotonIcono icono={ChevronLeft} texto="Volver al detalle" onClick={alCerrar} className="-ml-2" /><h2 id={id} className="text-base font-semibold">{titulo}</h2></div>
        {children}
      </section>
    )
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); alCerrar() }}
      className="m-0 mt-auto max-h-[92dvh] w-full max-w-none animate-hoja overflow-y-auto overscroll-contain rounded-t-xl bg-white pb-[env(safe-area-inset-bottom)] shadow-hoja sm:m-auto sm:w-[34rem] sm:animate-sube sm:rounded-xl">
      <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-borde bg-white py-2 pl-5 pr-3">
        <h2 id={id} className="text-lg font-semibold leading-6">{titulo}</h2>
        <BotonIcono icono={X} texto="Cerrar" onClick={alCerrar} />
      </div>
      <div className="p-5">{children}</div>
    </dialog>
  )
}

// ------------------------------------------------------------------- Datos
export const Telefono = ({ n }: { n: string }) => <a className="font-medium text-azul underline-offset-4 hover:underline" href={`tel:${n.replace(/\s/g, '')}`}>{n}</a>
export function Datos({ filas }: { filas: [string, ReactNode][] }) {
  return <dl className="grid gap-y-2.5">{filas.map(([k, v]) => <div key={k} className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3"><dt className="text-suave">{k}</dt><dd className="break-words font-medium">{v}</dd></div>)}</dl>
}
/** Tabla en computador. En celular cada fila es un bloque con sus datos rotulados. */
export function Tabla({ columnas, filas, total }: { columnas: { t: string; num?: boolean }[]; filas: { id: string; celdas: ReactNode[] }[]; total?: ReactNode[] }) {
  const fila = (id: string, celdas: ReactNode[], clase = '') => (
    <tr key={id} className={`border-t border-borde max-md:grid max-md:gap-1 max-md:py-3 md:hover:bg-fondo ${clase}`}>
      {celdas.map((c, i) => c === null || c === false || c === '' ? <td key={i} className="max-md:hidden" /> : (
        <td key={i} data-t={i ? columnas[i].t : ''} className={`max-md:flex max-md:justify-between max-md:gap-4 md:py-2.5 md:pr-4 md:last:pr-0 max-md:not-first:before:shrink-0 max-md:not-first:before:text-suave max-md:not-first:before:content-[attr(data-t)] ${columnas[i].num ? 'text-right tabular-nums' : ''}`}><div>{c}</div></td>
      ))}
    </tr>
  )
  return (
    <table className="w-full text-left text-sm max-md:block">
      <thead className="max-md:sr-only"><tr>{columnas.map((c) => <th key={c.t} scope="col" className={`whitespace-nowrap pb-2 pr-4 text-xs font-medium text-suave last:pr-0 ${c.num ? 'text-right' : ''}`}>{c.t}</th>)}</tr></thead>
      <tbody className="max-md:block">{filas.map((f) => fila(f.id, f.celdas))}{total && fila('total', total, 'font-semibold')}</tbody>
    </table>
  )
}
export function Desplegable({ titulo, abierto, children }: { titulo: ReactNode; abierto?: boolean; children: ReactNode }) {
  const [ver, setVer] = useState(!!abierto)
  const id = useId()
  return (
    <section className="border-t border-borde">
      <h3><button type="button" aria-expanded={ver} aria-controls={id} onClick={() => setVer(!ver)} className="flex min-h-12 w-full items-center justify-between gap-3 text-left text-sm font-semibold">
        {titulo}<ChevronLeft size={18} aria-hidden className={`text-suave transition-transform duration-250 ${ver ? 'rotate-90' : '-rotate-90'}`} />
      </button></h3>
      <div id={id} className={`grid transition-[grid-template-rows] duration-250 ease-natural ${ver ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}><div className="min-h-0 overflow-hidden" inert={!ver}><div className="pb-4">{children}</div></div></div>
    </section>
  )
}
