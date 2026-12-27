import { CircleDollarSign, Plus } from 'lucide-react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { agrupar, cotizacionActual, domiciliosVisibles, porDecidirJuntas } from '../../dominio/consultas'
import type { Domicilio } from '../../dominio/tipos'
import { useCuenta } from '../../datos/sesion'
import { useRespuesta } from '../../ui/acciones'
import { claseBoton, useEscritorio } from '../../ui/base'
import { pesos } from '../../ui/formato'
import { BuscadorDomicilios, paraQuien } from '../../ui/ListaDomicilios'
import { Acciones, Fila, Llamado, Paginas, Pantalla } from '../../ui/pantalla'

const usePorResponder = () => { const { db, usuario } = useCuenta(); return agrupar(domiciliosVisibles(db, usuario).filter((d) => d.estado === 'cotizado')).sort((a, b) => cotizacionActual(a)!.vence - cotizacionActual(b)!.vence) }

export function Pedidos() {
  const { db, usuario } = useCuenta()
  const escritorio = useEscritorio()
  const n = usePorResponder().length
  return (
    <Pantalla titulo="Mis pedidos" ancho="todo" acciones={escritorio && <Link to="/nuevo" className={claseBoton()}><Plus size={18} aria-hidden />Solicitar domicilio</Link>}>
      {n > 0 && <Llamado a="/cotizaciones" icono={CircleDollarSign} accion="Revisar">{n === 1 ? '1 cotización por responder' : `${n} cotizaciones por responder`}</Llamado>}
      <BuscadorDomicilios domicilios={domiciliosVisibles(db, usuario)} accionVacio={<Link to="/nuevo" className={claseBoton('accion')}>Solicitar domicilio</Link>} />
    </Pantalla>
  )
}

export function Cotizaciones() {
  const { db, ahora } = useCuenta()
  return (
    <Pantalla titulo="Cotizaciones" volver="/">
      <Paginas items={usePorResponder()} etiqueta="Cotizaciones" icono={CircleDollarSign} vacio="No tienes precios por responder." llave={(d) => d.id}>
        {(d) => {
          const c = cotizacionActual(d)!, vencida = c.vence < ahora
          return <Fila a={`/cotizaciones/${d.id}`} icono={CircleDollarSign} titulo={`${d.codigo} · ${paraQuien(db, d)}`} detalle={d.entrega.direccion}
            despues={<span className="text-right"><span className="importe block text-base">{pesos(porDecidirJuntas(db, d).reduce((s, x) => s + (cotizacionActual(x)?.importe ?? 0), 0))}</span><span className={`text-xs ${vencida ? 'font-medium text-ambar-texto' : 'text-suave'}`}>{vencida ? 'Venció' : `${Math.max(1, Math.round((c.vence - ahora) / 60_000))} min`}</span></span>} />
        }}
      </Paginas>
    </Pantalla>
  )
}
export function DetalleCotizacion() {
  const { id } = useParams()
  const d = usePorResponder().find((x) => x.id === id)
  return d ? <Responder d={d} /> : <Navigate to={`/domicilio/${id}`} replace />
}
function Responder({ d }: { d: Domicilio }) {
  const navegar = useNavigate()
  const r = useRespuesta(d, () => navegar(`/domicilio/${d.id}`, { replace: true }))!
  return <Pantalla titulo={`Cotización de ${d.codigo}`} volver="/cotizaciones" ancho="forma" pie={<Acciones>{r.botones}</Acciones>}>{r.cuerpo}</Pantalla>
}
