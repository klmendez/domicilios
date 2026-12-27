import { Search } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ESTADOS_CERRADOS, nombreEmprendimiento, nombreZona, tarifa, tienePermiso, zonaDe } from '../dominio/consultas'
import type { Domicilio, EstadoDomicilio } from '../dominio/tipos'
import { useCuenta } from '../datos/sesion'
import { DialogoAccion, accionPendiente, type Accion } from './acciones'
import { Boton, CONTROL, Estado, TONOS, TONO_ESTADO, useEscritorio } from './base'
import { ESTADOS, hace, pesos } from './formato'
import { ICONO, ICONO_ESTADO } from './iconos'
import { Fila, Paginas } from './pantalla'

export function useAccionPendiente() {
  const { db, usuario } = useCuenta()
  const rol = usuario.rol === 'central' ? 'central' : 'emprendimiento'
  const puede = rol === 'emprendimiento' || tienePermiso(usuario, 'despacho')
  return (d: Domicilio) => (puede ? accionPendiente(d, rol, db.ofertas.filter((o) => o.domicilioId === d.id).length) : null)
}
export const rutaCorta = (db: Parameters<typeof zonaDe>[0], d: Domicilio) => `${zonaDe(db, d.recogida)?.nombre ?? 'Sin zona'} → ${nombreZona(db, d.zonaId)}`

/** Fila de un domicilio: icono, código y persona, estado. */
export function FilaDomicilio({ d, compacta }: { d: Domicilio; compacta?: boolean }) {
  const { db, usuario } = useCuenta()
  const esCentral = usuario.rol === 'central'
  return <Fila a={`/domicilio/${d.id}`} icono={ICONO_ESTADO[d.estado]} tono={TONO_ESTADO[d.estado]} titulo={`${d.codigo} · ${esCentral ? nombreEmprendimiento(db, d.emprendimientoId) : d.destinatario.nombre}`}
    detalle={compacta ? undefined : esCentral ? rutaCorta(db, d) : d.entrega.direccion} despues={<Estado de={d.estado} solo />} />
}

const COLUMNAS = 'grid grid-cols-[4.5rem_10.5rem_minmax(0,1.2fr)_minmax(0,1fr)_5.5rem_5rem_8rem] items-center gap-x-3 xl:gap-x-4'
/** Junto a un panel lateral: sin recorrido, que ya está en el detalle. */
const BREVES = 'grid grid-cols-[5rem_11rem_minmax(0,1fr)_6rem_5.5rem_7rem] items-center gap-x-4'
/** En computador, columnas con la acción al lado. En celular, filas que abren el detalle. */
export function ListaDomicilios({ domicilios, vacio, accionVacio, clave, breve }: { domicilios: Domicilio[]; vacio: string; accionVacio?: ReactNode; clave?: string; breve?: boolean }) {
  const { db, usuario, ahora } = useCuenta()
  const escritorio = useEscritorio()
  const pendiente = useAccionPendiente()
  const [abierta, setAbierta] = useState<{ id: string; accion: Accion } | null>(null)
  const elegido = abierta && db.domicilios.find((d) => d.id === abierta.id)
  const esCentral = usuario.rol === 'central'
  const columnas = breve ? BREVES : COLUMNAS
  return (
    <>
      <Paginas items={domicilios} alto={escritorio ? 3.25 : 4.25} clave={clave} etiqueta="Domicilios" icono={ICONO.domicilios} vacio={vacio} accionVacio={accionVacio} llave={(d) => d.id}
        cabecera={escritorio && <div aria-hidden className={`${columnas} -mb-1 px-4 text-xs font-medium text-suave`}><span>Código</span><span>Estado</span>{!breve && <span>Recorrido</span>}<span>{esCentral ? 'Emprendimiento' : 'Destinatario'}</span><span>Creado</span><span className="text-right">Domicilio</span><span /></div>}>
        {(d) => {
          if (!escritorio) return <FilaDomicilio d={d} />
          const a = pendiente(d)
          return (
            <div className={`relative transition-colors hover:bg-fondo ${columnas}`}>
              <Link to={`/domicilio/${d.id}`} className="whitespace-nowrap font-semibold tabular-nums after:absolute after:inset-0 hover:text-azul">{d.codigo}</Link><span><Estado de={d.estado} /></span>
              {!breve && <p className="truncate">{rutaCorta(db, d)}</p>}<p className="truncate">{esCentral ? nombreEmprendimiento(db, d.emprendimientoId) : d.destinatario.nombre}</p>
              <p className="whitespace-nowrap text-suave tabular-nums">{hace(d.creado, ahora)}</p><p className="text-right font-medium tabular-nums">{tarifa(d) === null ? '—' : pesos(tarifa(d)!)}</p>
              <div className="relative text-right">{a && <Boton variante="accion" className="w-full" onClick={() => setAbierta({ id: d.id, accion: a.accion })} aria-label={`${a.texto} ${d.codigo}`}>{a.accion === 'responder' ? 'Responder' : a.texto}</Boton>}</div>
            </div>
          )
        }}
      </Paginas>
      {abierta && elegido && <DialogoAccion accion={abierta.accion} d={elegido} alCerrar={() => setAbierta(null)} />}
    </>
  )
}

export type Filtro = 'activos' | 'terminados' | 'todos' | EstadoDomicilio
const normal = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
/** Caja de búsqueda corta, con el nombre solo para lectores. */
export const Buscar = ({ etiqueta, valor, alCambiar }: { etiqueta: string; valor: string; alCambiar: (v: string) => void }) => (
  <label className="relative block min-w-0 flex-1"><span className="sr-only">{etiqueta}</span><Search size={18} strokeWidth={2} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-suave" />
    <input type="search" value={valor} onChange={(e) => alCambiar(e.target.value)} placeholder={etiqueta} autoComplete="off" className={`${CONTROL} pl-10!`} /></label>
)
/** Selector corto para filtrar, junto a la búsqueda. */
export const Filtrar = <T extends string>({ etiqueta, valor, alCambiar, opciones, className = 'max-w-40' }: { etiqueta: string; valor: T; alCambiar: (v: T) => void; opciones: Record<string, string> | [string, string][]; className?: string }) => (
  <label className={`block shrink-0 ${className}`}><span className="sr-only">{etiqueta}</span><select value={valor} onChange={(e) => alCambiar(e.target.value as T)} className={CONTROL}>{(Array.isArray(opciones) ? opciones : Object.entries(opciones)).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
)
export function BuscadorDomicilios({ domicilios, accionVacio }: { domicilios: Domicilio[]; accionVacio?: ReactNode }) {
  const [texto, setTexto] = useState('')
  const [parametros, setParametros] = useSearchParams()
  const filtro = (parametros.get('ver') ?? 'activos') as Filtro
  const q = normal(texto.trim())
  const lista = domicilios
    .filter((d) => filtro === 'todos' || (filtro === 'activos' ? !ESTADOS_CERRADOS.includes(d.estado) : filtro === 'terminados' ? ESTADOS_CERRADOS.includes(d.estado) : d.estado === filtro))
    .filter((d) => !q || normal([d.codigo, d.referencia, d.producto, d.destinatario.nombre, d.entrega.direccion].join(' ')).includes(q))
    .sort((a, b) => b.creado - a.creado)
  return (
    <>
      <div className="flex gap-2 lg:max-w-2xl">
        <Buscar etiqueta="Buscar un domicilio" valor={texto} alCambiar={setTexto} />
        <Filtrar etiqueta="Estado" valor={filtro} alCambiar={(ver) => setParametros({ ver }, { replace: true })} opciones={{ activos: 'Activos', terminados: 'Terminados', todos: 'Todos', ...ESTADOS }} className="w-36" />
      </div>
      <ListaDomicilios domicilios={lista} clave={`${filtro}${q}`} vacio="Ningún domicilio coincide. Prueba con otro estado o búsqueda." accionVacio={accionVacio} />
    </>
  )
}

/** Fila de la mesa de operaciones: toca para ver el detalle al lado, sin cambiar de pantalla. */
export function FilaServicio({ d, elegido, alElegir }: { d: Domicilio; elegido?: boolean; alElegir: (accion?: Accion) => void }) {
  const { db, ahora } = useCuenta()
  const a = useAccionPendiente()(d)
  const Icono = ICONO_ESTADO[d.estado]
  return (
    <div className={`relative flex items-center gap-3 px-4 transition-colors ${elegido ? 'bg-azul-claro' : 'hover:bg-fondo'}`}>
      <span aria-hidden className={`grid size-9 shrink-0 place-items-center rounded-[10px] ${TONOS[TONO_ESTADO[d.estado]]}`}><Icono size={18} strokeWidth={1.9} /></span>
      <button type="button" aria-pressed={!!elegido} onClick={() => alElegir()} className="min-w-0 flex-1 text-left outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-vivo">
        <span className="flex items-baseline gap-2"><span className="font-semibold tabular-nums">{d.codigo}</span><span className="truncate text-xs text-suave">{hace(d.creado, ahora)}</span></span>
        <span className="block truncate text-sm">{rutaCorta(db, d)}</span>
        <span className="block truncate text-sm text-suave">{nombreEmprendimiento(db, d.emprendimientoId)}</span>
        <span className="sr-only">, ver detalle</span>
      </button>
      {a ? <Boton variante="accion" className="relative" onClick={() => alElegir(a.accion)} aria-label={`${a.texto} ${d.codigo}`}>{a.texto}</Boton> : <Estado de={d.estado} solo />}
    </div>
  )
}
