import { Plus } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ESTADOS_CERRADOS, cotizacionActual, domiciliosVisibles, saldoContraparte } from '../../dominio/consultas'
import { useCuenta } from '../../datos/sesion'
import { Estado, Pagina, Superficie, claseBoton } from '../../ui/base'
import { Saldo } from '../../ui/Cuentas'
import { pesos } from '../../ui/formato'
import { ListaDomicilios } from '../../ui/ListaDomicilios'
import { Progreso } from '../../ui/Trayecto'

export function Inicio() {
  const { db, usuario } = useCuenta()
  const mios = [...domiciliosVisibles(db, usuario)].sort((a, b) => b.creado - a.creado)
  const activos = mios.filter((d) => !ESTADOS_CERRADOS.includes(d.estado) && d.estado !== 'cotizado')
  const porResponder = mios.filter((d) => d.estado === 'cotizado')
  const cerrados = mios.filter((d) => ESTADOS_CERRADOS.includes(d.estado)).slice(0, 5)
  const saldo = saldoContraparte(db, 'emprendimiento', usuario.id)
  return (
    <Pagina titulo={db.emprendimientos.find((e) => e.id === usuario.id)!.nombre} acciones={<Link to="/nuevo" className={`${claseBoton()} max-lg:min-h-12 max-lg:text-base`}><Plus size={20} aria-hidden />Solicitar domicilio</Link>}>
      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-5">
        <div className="grid min-w-0 gap-3 lg:gap-5">
          {porResponder.length > 0 && (
            <Superficie titulo="Cotizaciones por responder"><ListaDomicilios domicilios={porResponder} vacio="" /></Superficie>
          )}
          <Superficie titulo="En curso">
            {!activos.length && <p className="py-3 text-suave">Ningún domicilio en curso.</p>}
            <ul className="divide-y divide-borde">
              {activos.map((d) => (
                <li key={d.id}><Link to={`/domicilio/${d.id}`} className="grid items-center gap-x-8 gap-y-2 py-3 md:grid-cols-[minmax(0,1fr)_16rem]">
                  <span className="min-w-0"><span className="flex items-center gap-2 font-semibold">{d.codigo}<Estado de={d.estado} /></span><span className="block truncate text-sm">{d.destinatario.nombre} · {d.entrega.direccion}</span>{cotizacionActual(d) && <span className="text-sm text-suave">Domicilio {pesos(cotizacionActual(d)!.importe)}</span>}</span>
                  <Progreso estado={d.estado} />
                </Link></li>
              ))}
            </ul>
          </Superficie>
          {cerrados.length > 0 && <Superficie titulo="Terminados hace poco"><ListaDomicilios domicilios={cerrados} vacio="" /></Superficie>}
        </div>
        <Superficie className="max-lg:order-first"><div className="flex items-end justify-between gap-3 lg:grid"><Saldo saldo={saldo} /><Link to="/recaudos" className={claseBoton('secundario')}>Ver recaudos</Link></div></Superficie>
      </div>
    </Pagina>
  )
}
