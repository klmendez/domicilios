import { Package, Store } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Domicilio, EstadoDomicilio } from '../dominio/tipos'

const AVANCE: Partial<Record<EstadoDomicilio, number>> = { asignado: 12, recogido: 60, entregado: 100, novedad: 40 }

/** Seña propia de la plataforma: el servicio se lee como una línea entre la tienda y la puerta. */
export function Trayecto({ d, recogida, entrega }: { d: Pick<Domicilio, 'recogida' | 'entrega' | 'estado'>; recogida?: ReactNode; entrega?: ReactNode }) {
  const avance = AVANCE[d.estado] ?? 0
  return (
    <div className="relative grid gap-4 pl-9">
      <span aria-hidden className="absolute bottom-6 left-[11px] top-6 w-0.5 bg-borde"><span className="block w-full origin-top bg-vivo transition-[height] duration-700 ease-natural" style={{ height: `${avance}%` }} /></span>
      <div className="relative">
        <span aria-hidden className={`absolute -left-9 top-0 grid size-6 place-items-center rounded-sm ring-2 ring-white transition-colors duration-300 ${avance ? 'bg-vivo text-white' : 'bg-azul-claro text-azul'}`}><Store size={14} strokeWidth={2} /></span>
        <p className="text-xs font-medium text-suave">Recogida</p><p className="font-medium">{d.recogida.direccion}</p>{recogida}
      </div>
      <div className="relative">
        <span aria-hidden className={`absolute -left-9 top-0 grid size-6 place-items-center rounded-full ring-2 ring-white transition-colors duration-300 ${avance === 100 ? 'bg-verde text-white' : 'bg-noche text-white'}`}><Package size={13} strokeWidth={2} /></span>
        <p className="text-xs font-medium text-suave">Entrega</p><p className="font-medium">{d.entrega.direccion}</p>{entrega}
      </div>
    </div>
  )
}

const FASES: [string, EstadoDomicilio[]][] = [
  ['Cotización', ['solicitado', 'cotizado', 'rechazado']], ['Asignación', ['aceptado']], ['Recogida', ['asignado']], ['En camino', ['recogido', 'novedad', 'devolucion_en_curso']], ['Entregado', ['entregado']],
]
export function Progreso({ estado, corto }: { estado: EstadoDomicilio; corto?: boolean }) {
  const fases = corto ? FASES.slice(1) : FASES
  const paso = fases.findIndex(([, e]) => e.includes(estado))
  if (paso < 0) return null
  const problema = estado === 'novedad' || estado === 'rechazado'
  return (
    <div>
      <div role="img" aria-label={`Paso ${paso + 1} de ${fases.length}: ${fases[paso][0]}`} className="flex gap-1">
        {fases.map(([n], i) => (
          <span key={n} className="h-1.5 flex-1 overflow-hidden rounded-full bg-borde">
            <span className={`block h-full origin-left rounded-full transition-transform duration-500 ease-natural ${i > paso ? 'scale-x-0' : ''} ${estado === 'entregado' ? 'bg-verde' : i === paso ? (problema ? 'bg-rojo' : 'bg-naranja') : 'bg-vivo'}`} />
          </span>
        ))}
      </div>
      <p aria-hidden className="mt-1.5 flex justify-between text-xs text-suave"><span className="font-semibold text-tinta">{fases[paso][0]}</span><span>{paso + 1} de {fases.length}</span></p>
    </div>
  )
}
