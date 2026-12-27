import { CircleDollarSign, Clock, Motorbike, TriangleAlert, type LucideIcon } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { useCuenta } from '../../datos/sesion'
import { agrupar, categoriaSolicitud, ESTADOS_ACTIVOS_MOVIL, solicitudPorAtender, type CategoriaSolicitud } from '../../dominio/consultas'
import type { Domicilio } from '../../dominio/tipos'
import { TONOS, type Tono } from '../../ui/base'
import { diaLocal, ESTADOS, inicioDia } from '../../ui/formato'
import { BuscadorDomicilios } from '../../ui/ListaDomicilios'
import { Pantalla } from '../../ui/pantalla'

const CATEGORIAS: { id: CategoriaSolicitud; texto: string; icono: LucideIcon; tono: Tono; contador: string }[] = [
  { id: 'por-cotizar', texto: 'Por cotizar', icono: CircleDollarSign, tono: 'azul', contador: 'bg-azul text-white' },
  { id: 'por-asignar', texto: 'Por asignar', icono: Motorbike, tono: 'naranja', contador: 'bg-naranja text-noche' },
  { id: 'esperando-respuesta', texto: 'Esperando respuesta', icono: Clock, tono: 'morado', contador: 'bg-[#6941c6] text-white' },
  { id: 'novedades', texto: 'Novedades', icono: TriangleAlert, tono: 'rojo', contador: 'bg-rojo text-white' },
]
const ESTADOS_FILTRO = {
  asignado: ESTADOS.asignado, recogido: ESTADOS.recogido, devolucion_en_curso: ESTADOS.devolucion_en_curso,
  entregado: ESTADOS.entregado, cancelado: ESTADOS.cancelado, devuelto: ESTADOS.devuelto,
}

export function Solicitudes() {
  const { db, ahora } = useCuenta()
  const [parametros, setParametros] = useSearchParams()
  const filtro = parametros.get('ver') ?? 'por-cotizar'
  const hoy = inicioDia(diaLocal(ahora))
  const filtrosAdicionales = {
    ...Object.fromEntries(CATEGORIAS.map((c) => [c.id, { texto: c.texto, incluye: (d: Domicilio) => categoriaSolicitud(d, ahora) === c.id }])),
    'por-atender': { texto: 'Por atender', incluye: (d: Domicilio) => solicitudPorAtender(d, ahora) },
    'en-curso': { texto: 'En curso', incluye: (d: Domicilio) => ESTADOS_ACTIVOS_MOVIL.includes(d.estado) && d.estado !== 'novedad' },
    'entregados-hoy': { texto: 'Listos hoy', incluye: (d: Domicilio) => d.estado === 'entregado' && (d.cerrado ?? 0) >= hoy },
  }
  const filtrosRapidos = (
      <nav aria-label="Categorías de solicitudes" className="grid grid-cols-4 gap-1 py-2 max-[359px]:grid-cols-2 lg:gap-2 lg:py-0">
        {CATEGORIAS.map((c) => {
          const activo = filtro === c.id
          const n = agrupar(db.domicilios.filter((d) => categoriaSolicitud(d, ahora) === c.id)).length
          return (
            <button key={c.id} type="button" aria-pressed={activo} onClick={() => setParametros({ ver: c.id }, { replace: true })} className={`flex min-w-0 flex-col items-center gap-2 rounded-2xl px-1.5 py-2 text-center transition-colors active:scale-95 lg:min-h-11 lg:flex-row lg:gap-2.5 lg:rounded-xl lg:px-2 lg:py-1 lg:text-left ${activo ? 'bg-white shadow-[0_0_0_1px_rgb(21_83_183/0.10)]' : 'hover:bg-white/70'}`}>
              <span className={`relative grid size-12 shrink-0 place-items-center rounded-full lg:size-8 ${TONOS[c.tono]} ${activo ? 'ring-2 ring-current ring-offset-2' : ''}`}>
                <c.icono className="size-[23px] lg:size-[18px]" strokeWidth={1.9} aria-hidden />
                <span className={`absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full border-2 border-white px-1 text-[0.6875rem] font-bold leading-none tabular-nums ${c.contador}`}>{n}</span>
              </span>
              <span className={`text-xs leading-4 ${activo ? 'font-bold text-noche' : 'font-medium text-suave'}`}>{c.texto}</span>
            </button>
          )
        })}
      </nav>
  )
  return (
    <Pantalla titulo="Solicitudes" ancho="todo">
      <BuscadorDomicilios domicilios={db.domicilios} filtroInicial="por-cotizar" filtrosAdicionales={filtrosAdicionales} filtrosRapidos={filtrosRapidos} estadosFiltro={ESTADOS_FILTRO} />
    </Pantalla>
  )
}
