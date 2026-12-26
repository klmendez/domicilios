import { useState } from 'react'
import { Link } from 'react-router-dom'
import { nombreEmprendimiento, nombreZona, tarifa, tienePermiso, zonaDe } from '../dominio/consultas'
import type { Domicilio } from '../dominio/tipos'
import { useCuenta } from '../datos/sesion'
import { DialogoAccion, accionPendiente, type Accion } from './acciones'
import { Boton, Estado, TONOS, TONO_ESTADO, Vacio } from './base'
import { hace, pesos } from './formato'
import { ICONO, ICONO_ESTADO } from './iconos'

export function useAccionPendiente() {
  const { db, usuario } = useCuenta()
  const rol = usuario.rol === 'central' ? 'central' : 'emprendimiento'
  const puede = rol === 'emprendimiento' || tienePermiso(usuario, 'despacho')
  return (d: Domicilio) => (puede ? accionPendiente(d, rol, db.ofertas.filter((o) => o.domicilioId === d.id).length) : null)
}

const rutaCorta = (db: Parameters<typeof zonaDe>[0], d: Domicilio) => `${zonaDe(db, d.recogida)?.nombre ?? 'Sin zona'} → ${nombreZona(db, d.zonaId)}`

const COLUMNAS = 'lg:grid-cols-[5rem_11rem_minmax(0,1fr)_minmax(0,1fr)_6rem_5.5rem_8rem]'
/** Página de lista: columnas en computador; en celular, dos líneas y la acción al lado. */
export function ListaDomicilios({ domicilios, vacio, accionVacio }: { domicilios: Domicilio[]; vacio: string; accionVacio?: React.ReactNode }) {
  const { db, usuario, ahora } = useCuenta()
  const pendiente = useAccionPendiente()
  const [abierta, setAbierta] = useState<{ id: string; accion: Accion } | null>(null)
  const elegido = abierta && db.domicilios.find((d) => d.id === abierta.id)
  const esCentral = usuario.rol === 'central'
  if (!domicilios.length) return <Vacio icono={ICONO.domicilios} accion={accionVacio}>{vacio}</Vacio>
  return (
    <>
      <div aria-hidden className={`hidden gap-x-4 pb-2 text-xs font-medium text-suave lg:grid ${COLUMNAS}`}>
        <span>Código</span><span>Estado</span><span>Recorrido</span><span>{esCentral ? 'Emprendimiento' : 'Destinatario'}</span><span>Creado</span><span className="text-right">Domicilio</span><span />
      </div>
      <ul>
        {domicilios.map((d) => {
          const a = pendiente(d)
          const quien = esCentral ? nombreEmprendimiento(db, d.emprendimientoId) : d.destinatario.nombre
          return (
            <li key={d.id} className={`relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 border-t border-borde py-3 transition-colors hover:bg-fondo lg:min-h-13 lg:py-2 ${COLUMNAS}`}>
              <p className="flex items-center gap-2.5 lg:contents">
                <Link to={`/domicilio/${d.id}`} className="whitespace-nowrap font-semibold tabular-nums after:absolute after:inset-0 hover:text-azul">{d.codigo}</Link><span><Estado de={d.estado} /></span>
              </p>
              <p className="col-start-1 truncate text-sm lg:col-start-auto">{rutaCorta(db, d)}<span className="text-suave lg:hidden"> · {quien}</span></p>
              <p className="hidden truncate lg:block">{quien}</p>
              <p className="hidden whitespace-nowrap text-suave tabular-nums lg:block">{hace(d.creado, ahora)}</p>
              <p className="hidden text-right font-medium tabular-nums lg:block">{tarifa(d) === null ? '—' : pesos(tarifa(d)!)}</p>
              <div className="relative col-start-2 row-span-2 row-start-1 text-right lg:col-start-auto lg:row-span-1 lg:row-start-auto">
                {a ? <Boton variante="accion" className="lg:w-full" onClick={() => setAbierta({ id: d.id, accion: a.accion })} aria-label={`${a.texto} ${d.codigo}`}>{a.texto}</Boton>
                  : tarifa(d) !== null && <span className="font-semibold tabular-nums lg:hidden">{pesos(tarifa(d)!)}</span>}
              </div>
            </li>
          )
        })}
      </ul>
      {abierta && elegido && <DialogoAccion accion={abierta.accion} d={elegido} alCerrar={() => setAbierta(null)} />}
    </>
  )
}

/** Fila de la mesa de operaciones: toca para ver el detalle al lado, sin cambiar de pantalla. */
export function FilaServicio({ d, elegido, alElegir }: { d: Domicilio; elegido?: boolean; alElegir: (accion?: Accion) => void }) {
  const { db, ahora } = useCuenta()
  const a = useAccionPendiente()(d)
  const Icono = ICONO_ESTADO[d.estado]
  return (
    <li className={`relative flex items-center gap-3 border-b border-borde px-4 py-3 transition-colors ${elegido ? 'bg-azul-claro' : 'hover:bg-fondo'}`}>
      <span aria-hidden className={`grid size-9 shrink-0 place-items-center rounded-md ${TONOS[TONO_ESTADO[d.estado]]}`}><Icono size={18} strokeWidth={1.9} /></span>
      <button type="button" aria-pressed={!!elegido} onClick={() => alElegir()} className="min-w-0 flex-1 text-left outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-vivo">
        <span className="flex items-baseline gap-2"><span className="font-semibold tabular-nums">{d.codigo}</span><span className="truncate text-xs text-suave">{hace(d.creado, ahora)}</span></span>
        <span className="block truncate text-sm">{rutaCorta(db, d)}</span>
        <span className="block truncate text-sm text-suave">{nombreEmprendimiento(db, d.emprendimientoId)}</span>
        <span className="sr-only">, ver detalle</span>
      </button>
      {a ? <Boton variante="accion" className="relative" onClick={() => alElegir(a.accion)} aria-label={`${a.texto} ${d.codigo}`}>{a.texto}</Boton> : <Estado de={d.estado} />}
    </li>
  )
}
