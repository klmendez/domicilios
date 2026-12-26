// Una pantalla, un propósito. Ocupa el alto disponible: cabecera, cuerpo y acción siempre a la vista.
// El cuerpo solo se desplaza como respaldo, con letra ampliada, teclado abierto o pantallas muy bajas.
import { ArrowLeft, Bell, ChevronLeft, ChevronRight, Inbox, type LucideIcon } from 'lucide-react'
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate, useNavigationType } from 'react-router-dom'
import { BotonIcono, Vacio, useEscritorio } from './base'

/** Lo que el armazón presta a las pantallas para que cada una dibuje su cabecera en el celular. */
export const Marco = createContext<{ identidad: ReactNode; quien: string; sinLeer: number; raices: string[] }>({ identidad: null, quien: '', sinLeer: 0, raices: [] })

/** Regresa a donde se venía; si se entró directo, a la pantalla superior. */
export function useVolver(arriba: string) {
  const navegar = useNavigate()
  return () => ((history.state as { idx?: number } | null)?.idx ? navegar(-1) : navegar(arriba, { replace: true }))
}

let anterior = ''
/** Avanzar entra por la derecha, regresar por la izquierda y cambiar de pestaña solo aparece. */
function useEntrada() {
  const { pathname } = useLocation()
  const tipo = useNavigationType()
  const { raices } = useContext(Marco)
  const clase = useRef({ ruta: '', valor: '' })
  if (clase.current.ruta !== pathname) {
    const lateral = !anterior || anterior === pathname || (raices.includes(pathname) && raices.includes(anterior))
    clase.current = { ruta: pathname, valor: lateral ? 'animate-vista' : tipo === 'POP' ? 'animate-regresa' : 'animate-avanza' }
  }
  useEffect(() => { anterior = pathname }, [pathname])
  return { clave: pathname, clase: clase.current.valor }
}

export const Campana = ({ n }: { n: number }) => (
  <Link to="/avisos" aria-label={n ? `Avisos, ${n} sin leer` : 'Avisos'} title="Avisos" className="relative grid size-11 shrink-0 place-items-center rounded-full transition-colors hover:bg-borde/60 active:scale-95">
    <Bell size={22} strokeWidth={1.8} aria-hidden />{n > 0 && <span aria-hidden className="absolute right-2 top-2 size-3 rounded-full border-2 border-fondo bg-naranja" />}
  </Link>
)

const ANCHO = { forma: 'lg:max-w-xl', medio: 'lg:max-w-3xl', todo: 'lg:max-w-[88rem]' }
export function Pantalla({ titulo, detalle, volver, alVolver, inicio, acciones, pestanas, encabezado, progreso, pie, alEnviar, ancho = 'medio', lateral, children }: {
  /** Título corto. En pantallas interiores va junto a la flecha. */
  titulo: ReactNode; detalle?: ReactNode
  /** Pantalla superior: muestra la flecha. */
  volver?: string; alVolver?: () => void
  /** Cabecera de inicio, con marca e identidad, en el celular. */
  inicio?: boolean
  acciones?: ReactNode; pestanas?: ReactNode
  /** Pregunta principal de un paso. */
  encabezado?: ReactNode; progreso?: { paso: number; de: number }
  pie?: ReactNode; alEnviar?: () => unknown; ancho?: keyof typeof ANCHO
  /** Panel de apoyo, solo en computador. */
  lateral?: ReactNode; children?: ReactNode
}) {
  const { clave, clase } = useEntrada()
  const { identidad, quien, sinLeer } = useContext(Marco)
  const escritorio = useEscritorio()
  const regresar = useVolver(volver ?? '/')
  const interior = !!volver || !!alVolver
  const flecha = interior && <BotonIcono icono={ArrowLeft} texto="Volver" onClick={alVolver ?? regresar} className="-ml-2.5" />
  const Caja = alEnviar ? 'form' : 'div'
  const caja = useRef<HTMLElement>(null)
  // Al cambiar de pantalla el foco pasa a la nueva, para el teclado y los lectores.
  useEffect(() => { if (document.activeElement === document.body) caja.current?.focus({ preventScroll: true }) }, [clave])
  const debajo = detalle ?? (!interior && !inicio && !escritorio ? quien : null)
  return (
    <div className="flex h-full justify-center overflow-hidden lg:gap-10 lg:px-8 lg:py-6">
      <Caja key={clave} ref={caja as never} tabIndex={-1} {...(alEnviar && { onSubmit: (e: FormEvent) => { e.preventDefault(); void alEnviar() } })}
        className={`flex h-full w-full min-w-0 flex-col outline-none ${clase} ${ANCHO[ancho]} ${ancho === 'forma' || lateral ? '' : 'lg:mr-auto'}`}>
        <header className="shrink-0 px-4 pt-1.5 lg:px-0 lg:pt-0">
          {inicio && !escritorio && <div className="pb-2 pt-1.5">{identidad}</div>}
          <div className={`flex items-center gap-2 ${interior ? 'min-h-12' : inicio ? 'min-h-10' : 'min-h-13'}`}>
            {flecha}
            <div className="min-w-0 flex-1">
              <h1 className={`${typeof titulo === 'string' ? 'truncate' : ''} font-bold tracking-tight ${interior ? 'text-lg leading-6 lg:text-[1.625rem] lg:leading-8' : 'text-2xl leading-8 lg:text-[1.75rem] lg:leading-9'}`}>{titulo}</h1>
              {debajo && <p className="truncate text-sm text-suave">{debajo}</p>}
            </div>
            {progreso && <span className="shrink-0 text-sm font-medium tabular-nums text-suave">Paso {progreso.paso} de {progreso.de}</span>}
            {acciones && <div className="flex shrink-0 items-center gap-1 lg:gap-2">{acciones}</div>}
            {!interior && !inicio && !escritorio && identidad && <Campana n={sinLeer} />}
          </div>
          {progreso && <div role="progressbar" aria-label="Avance" aria-valuemin={1} aria-valuemax={progreso.de} aria-valuenow={progreso.paso} className="mt-1 h-1 overflow-hidden rounded-full bg-borde"><span className="block h-full rounded-full bg-azul transition-[width] duration-250" style={{ width: `${(progreso.paso / progreso.de) * 100}%` }} /></div>}
          {encabezado && <h2 className="mt-4 text-[1.375rem] font-bold leading-7 tracking-tight">{encabezado}</h2>}
          {pestanas && <div className="mt-2">{pestanas}</div>}
        </header>
        <div data-cuerpo className="min-h-0 flex-1 overflow-auto overscroll-contain px-4 pb-3 pt-3 lg:-mx-1 lg:px-1"><div className="flex h-full flex-col gap-3 *:shrink-0">{children}</div></div>
        {pie && <footer className="shrink-0 border-t border-borde px-4 py-3 lg:px-0">{pie}</footer>}
      </Caja>
      {lateral && escritorio && <aside className="w-80 shrink-0">{lateral}</aside>}
    </div>
  )
}

/** Botones del pie: el principal ocupa el ancho. */
export const Acciones = ({ children }: { children: ReactNode }) => <div className="flex gap-2 *:min-h-12 *:first:flex-1 lg:*:min-h-11">{children}</div>

// ------------------------------------------------------------------- Listas
/** Reparte la lista en páginas según el alto que haya: nunca obliga a desplazarse. `alto` va en rem. */
export function Paginas<T>({ items, alto = 4.25, minimo = 2, clave = '', etiqueta, vacio, icono, accionVacio, cabecera, llave, children }: {
  items: T[]; alto?: number; minimo?: number
  /** Al cambiar, la lista vuelve a la primera página. */
  clave?: string
  etiqueta: string; vacio?: ReactNode; icono?: LucideIcon; accionVacio?: ReactNode; cabecera?: ReactNode
  llave: (x: T) => string; children: (x: T) => ReactNode
}) {
  const caja = useRef<HTMLDivElement>(null)
  const [cabe, setCabe] = useState(minimo)
  const [pagina, setPagina] = useState(0)
  const n = items.length
  useLayoutEffect(() => {
    const medir = () => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize)
      const libre = caja.current!.clientHeight
      const enteras = Math.floor(libre / (alto * rem) + 0.02)
      setCabe(n <= enteras ? Math.max(1, enteras) : Math.max(minimo, Math.floor((libre - 3 * rem) / (alto * rem) + 0.02)))
    }
    medir()
    const o = new ResizeObserver(medir)
    o.observe(caja.current!)
    return () => o.disconnect()
  }, [n, alto, minimo])
  useEffect(() => setPagina(0), [clave])
  const paginas = Math.max(1, Math.ceil(n / cabe))
  const actual = Math.min(pagina, paginas - 1)
  const desde = actual * cabe
  return (
    <>
      {n > 0 && cabecera}
      <div ref={caja} className="flex grow basis-0 flex-col" style={{ minHeight: `${Math.min(n || minimo, minimo) * alto + (n > minimo ? 3 : 0)}rem` }}>
        {n === 0 ? <div className="grid flex-1 content-center"><Vacio icono={icono ?? Inbox} accion={accionVacio}>{vacio}</Vacio></div> : (
          <ul key={`${clave}${actual}`} aria-label={etiqueta} className="animate-vista">
            {items.slice(desde, desde + cabe).map((x) => <li key={llave(x)} className="grid border-b border-borde *:min-h-0 *:min-w-0" style={{ height: `${alto}rem` }}>{children(x)}</li>)}
          </ul>
        )}
        {paginas > 1 && (
          <nav aria-label={`Páginas de ${etiqueta.toLowerCase()}`} className="mt-auto flex h-12 shrink-0 items-center justify-between">
            <p role="status" className="text-sm tabular-nums text-suave">{desde + 1}–{Math.min(n, desde + cabe)} de {n}</p>
            <div className="-mr-2 flex">
              <BotonIcono icono={ChevronLeft} texto="Página anterior" disabled={!actual} onClick={() => setPagina(actual - 1)} className="disabled:text-control" />
              <BotonIcono icono={ChevronRight} texto="Página siguiente" disabled={actual >= paginas - 1} onClick={() => setPagina(actual + 1)} className="disabled:text-control" />
            </div>
          </nav>
        )}
      </div>
    </>
  )
}

/** Muestra las filas que quepan, sin páginas: el resto se abre con su propio enlace. */
export function Caben<T>({ items, alto = 3.75, maximo = 3, llave, etiqueta, children }: { items: T[]; alto?: number; maximo?: number; llave: (x: T) => string; etiqueta: string; children: (x: T) => ReactNode }) {
  const caja = useRef<HTMLDivElement>(null)
  const n = Math.min(items.length, maximo)
  const [cabe, setCabe] = useState(1)
  useLayoutEffect(() => {
    const medir = () => setCabe(Math.max(1, Math.floor(caja.current!.clientHeight / (alto * parseFloat(getComputedStyle(document.documentElement).fontSize)) + 0.02)))
    medir()
    const o = new ResizeObserver(medir)
    o.observe(caja.current!)
    return () => o.disconnect()
  }, [alto])
  return (
    <div ref={caja} className="-mt-3 border-t border-borde" style={{ flex: `${n} 1 0`, minHeight: `${alto}rem`, maxHeight: `${n * alto + 0.07}rem` }}>
      <ul aria-label={etiqueta}>{items.slice(0, Math.min(n, cabe)).map((x) => <li key={llave(x)} className="grid border-b border-borde *:min-h-0 *:min-w-0" style={{ height: `${alto}rem` }}>{children(x)}</li>)}</ul>
    </div>
  )
}

const TINTES = ['bg-[#e0e9fd] text-azul', 'bg-[#fde4e4] text-[#8c2f3f]', 'bg-[#e9e2fc] text-[#4c2f9a]', 'bg-[#dff3e6] text-verde-texto', 'bg-[#fdebd3] text-naranja-texto']
/** Iniciales con un tinte estable para cada nombre. */
export function Avatar({ nombre, className = 'size-10 text-sm' }: { nombre: string; className?: string }) {
  const p = nombre.trim().split(/\s+/)
  const letras = /^\d+$/.test(p[p.length - 1]) ? p[p.length - 1].slice(-2) : ((p[0]?.[0] ?? '') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase()
  const i = [...nombre].reduce((s, l) => s + l.charCodeAt(0), 0) % TINTES.length
  return <span aria-hidden className={`grid shrink-0 place-items-center rounded-full font-bold ${TINTES[i]} ${className}`}>{letras}</span>
}
export const Redondo = ({ icono: Icono, className = 'bg-azul-claro text-azul' }: { icono: LucideIcon; className?: string }) => <span aria-hidden className={`grid size-10 shrink-0 place-items-center rounded-full ${className}`}><Icono size={20} strokeWidth={1.8} /></span>

interface PropsFila { a?: string; estado?: unknown; alTocar?: () => void; icono?: LucideIcon; antes?: ReactNode; titulo: ReactNode; detalle?: ReactNode; despues?: ReactNode; etiqueta?: string; elegida?: boolean; externo?: boolean }
/** Fila que se toca entera. Los botones propios van fuera, junto a ella. */
export function Fila({ a, estado, alTocar, icono: Icono, antes, titulo, detalle, despues, etiqueta, elegida, externo }: PropsFila) {
  const activa = a !== undefined || !!alTocar
  const dentro = (
    <>
      {antes ?? (Icono && <Icono size={22} strokeWidth={1.7} aria-hidden className="mx-1 shrink-0 text-[#475467]" />)}
      <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{titulo}</span>{detalle && <span className="mt-0.5 block truncate text-sm text-suave">{detalle}</span>}</span>
      {despues}{activa && <ChevronRight size={20} strokeWidth={1.8} aria-hidden className={`shrink-0 text-suave ${despues ? 'max-[379px]:hidden' : ''}`} />}
    </>
  )
  const clase = `flex min-h-14 w-full min-w-0 items-center gap-3 text-left transition-colors duration-120 focus-visible:-outline-offset-2 ${elegida ? 'bg-azul-claro' : activa ? 'hover:bg-azul-claro/60 active:bg-azul-claro' : ''}`
  if (externo) return <a href={a} aria-label={etiqueta} className={clase}>{dentro}</a>
  if (a !== undefined) return <Link to={a} state={estado} aria-label={etiqueta} className={clase}>{dentro}</Link>
  return alTocar ? <button type="button" onClick={alTocar} aria-label={etiqueta} aria-pressed={elegida} className={clase}>{dentro}</button> : <div className={clase}>{dentro}</div>
}
export const Filas = ({ children, etiqueta }: { children: ReactNode; etiqueta?: string }) => <div role={etiqueta ? 'group' : undefined} aria-label={etiqueta} className="divide-y divide-borde border-y border-borde empty:hidden">{children}</div>

/** Aviso que lleva a resolver algo. Naranja: espera a la persona. */
export function Llamado({ a, icono: Icono, children, accion, tono = 'naranja' }: { a: string; icono: LucideIcon; children: ReactNode; accion: string; tono?: 'naranja' | 'rojo' | 'azul' }) {
  const color = { naranja: 'bg-naranja-claro text-naranja-texto', rojo: 'bg-rojo-claro text-rojo-texto', azul: 'bg-azul-claro text-azul' }[tono]
  return (
    <Link to={a} className={`flex min-h-13 items-center gap-3 rounded-md px-3.5 py-2 transition-[scale] duration-120 active:scale-[0.99] ${color}`}>
      <Icono size={22} strokeWidth={1.8} aria-hidden className="shrink-0" /><span className="min-w-0 flex-1 text-sm font-semibold leading-5 text-tinta">{children}</span>
      <span className="flex shrink-0 items-center gap-1 text-sm font-semibold">{accion}<ChevronRight size={18} aria-hidden /></span>
    </Link>
  )
}
export const Seccion = ({ titulo, n, a, enlace }: { titulo: string; n?: number; a?: string; enlace?: string }) => (
  <div className="flex min-h-11 items-center justify-between gap-3">
    <h2 className="flex items-center gap-2 text-[1.0625rem] font-bold tracking-tight">{titulo}{n !== undefined && <span className="grid h-6 min-w-8 place-items-center rounded-full bg-azul-claro px-2 text-sm tabular-nums text-azul">{n}</span>}</h2>
    {a && <Link to={a} className="flex min-h-11 items-center gap-1 text-sm font-semibold text-azul">{enlace}<ChevronRight size={18} aria-hidden /></Link>}
  </div>
)

/** Confirmación a pantalla completa. */
export function Exito({ titulo, children, tono = 'verde' }: { titulo: string; children?: ReactNode; tono?: 'verde' | 'ambar' }) {
  return (
    <div className="flex grow basis-auto flex-col items-center justify-center gap-3 py-4 text-center">
      <svg viewBox="0 0 96 96" aria-hidden className="size-24 animate-surge" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="48" cy="48" r="48" fill={tono === 'verde' ? '#e9f8ef' : '#fef6e4'} /><circle cx="48" cy="48" r="33" fill={tono === 'verde' ? '#16a34a' : '#d97706'} />
        <path pathLength="1" className="trazo" d={tono === 'verde' ? 'm34 49 10 10 19-21' : 'M48 32v19l11 7'} stroke="#fff" strokeWidth="6" />
      </svg>
      <h2 className="text-[1.375rem] font-bold leading-7 tracking-tight">{titulo}</h2>
      {children && <div className="max-w-[34ch] text-suave">{children}</div>}
    </div>
  )
}

// ----------------------------------------------------------------- Secciones
export interface ParteSeccion { ruta: string; texto: string; detalle?: ReactNode; icono: LucideIcon; n?: number; pie?: ReactNode; elemento: ReactNode; ancho?: keyof typeof ANCHO }
/** En celular, un menú que abre cada parte en su pantalla. En computador, pestañas sin salir de la página. */
export function Secciones({ titulo, base, partes, resumen, volver, acciones }: { titulo: string; base: string; partes: ParteSeccion[]; resumen?: ReactNode; volver?: string; acciones?: ReactNode }) {
  const escritorio = useEscritorio()
  const pestanas = (
    <nav aria-label={titulo} className="flex flex-wrap gap-x-6 border-b border-borde">
      {partes.map((p) => <NavLink key={p.ruta} to={`${base}/${p.ruta}`} replace className={({ isActive }) => `-mb-px flex min-h-10 items-center gap-2 border-b-2 text-sm font-semibold transition-colors ${isActive ? 'border-azul text-azul' : 'border-transparent text-suave hover:text-tinta'}`}>{p.texto}{!!p.n && <Numero n={p.n} />}</NavLink>)}
    </nav>
  )
  return (
    <Routes>
      <Route index element={escritorio ? <Navigate to={`${base}/${partes[0].ruta}`} replace /> : (
        <Pantalla titulo={titulo} volver={volver} acciones={acciones}>
          {resumen}
          <Filas etiqueta={titulo}>{partes.map((p) => <Fila key={p.ruta} a={`${base}/${p.ruta}`} antes={<Redondo icono={p.icono} />} titulo={p.texto} detalle={p.detalle} despues={!!p.n && <Numero n={p.n} />} />)}</Filas>
        </Pantalla>
      )} />
      {partes.map((p) => <Route key={p.ruta} path={p.ruta} element={<Pantalla titulo={escritorio ? titulo : p.texto} volver={escritorio ? volver : base} pestanas={escritorio && pestanas} pie={p.pie} acciones={escritorio && acciones} ancho={p.ancho}>{p.elemento}</Pantalla>} />)}
      <Route path="*" element={<Navigate to={base} replace />} />
    </Routes>
  )
}
export const Numero = ({ n }: { n: number }) => <span className="grid h-5 min-w-5 place-items-center rounded-full bg-naranja px-1.5 text-xs font-bold tabular-nums text-noche">{n}<span className="sr-only"> pendientes</span></span>
