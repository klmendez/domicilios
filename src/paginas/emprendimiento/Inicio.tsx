import { PencilLine } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ESTADOS_CERRADOS, clientesFrecuentes, cotizacionActual, domiciliosVisibles, saldoContraparte } from '../../dominio/consultas'
import type { Domicilio } from '../../dominio/tipos'
import { useCuenta } from '../../datos/sesion'
import { DialogoAccion } from '../../ui/acciones'
import { Boton, Estado, Pagina, Superficie, claseBoton } from '../../ui/base'
import { Saldo } from '../../ui/Cuentas'
import { EntradaRapida } from '../../ui/EntradaRapida'
import { pesos } from '../../ui/formato'
import { ListaDomicilios } from '../../ui/ListaDomicilios'
import { Progreso } from '../../ui/Trayecto'
import { Frecuentes } from './Frecuentes'
import type { Arranque } from './NuevoDomicilio'

export function Inicio() {
  const { db, usuario } = useCuenta()
  const navegar = useNavigate()
  const e = db.emprendimientos.find((x) => x.id === usuario.id)!
  const mios = [...domiciliosVisibles(db, usuario)].sort((a, b) => b.creado - a.creado)
  const activos = mios.filter((d) => !ESTADOS_CERRADOS.includes(d.estado) && d.estado !== 'cotizado')
  const porResponder = mios.filter((d) => d.estado === 'cotizado')
  const cerrados = mios.filter((d) => ESTADOS_CERRADOS.includes(d.estado)).slice(0, 5)
  const empezar = (state: Arranque) => navegar('/nuevo', { state })
  return (
    <Pagina titulo="¿Qué enviamos hoy?" acciones={<Link to="/nuevo" className={`${claseBoton('secundario')} max-lg:hidden`}><PencilLine size={18} aria-hidden />Llenar a mano</Link>}>
      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-5">
        <div className="grid min-w-0 gap-3 lg:gap-4">
          <EntradaRapida alLeer={(texto) => empezar({ texto })} className="max-sm:-mx-4" />
          <Frecuentes clientes={clientesFrecuentes(db, usuario.id)} direcciones={e.direcciones} alElegirCliente={(c) => empezar({ telefono: c.telefono })} alElegirDireccion={(d) => empezar({ direccionId: d.id })} />
        </div>
        <div className="grid min-w-0 gap-3 lg:row-span-2 lg:gap-4">
          {porResponder.length > 0 && <Superficie titulo="Aceptar el precio del domicilio"><ul className="divide-y divide-borde">{porResponder.map((d) => <Cotizacion key={d.id} d={d} />)}</ul></Superficie>}
          <Superficie titulo="En curso" accion={<Link to="/pedidos" className="inline-flex min-h-11 items-center text-sm font-semibold text-azul underline-offset-4 hover:underline">Ver todos</Link>}>
            {!activos.length && <p className="py-3 text-suave">Ningún domicilio en curso.</p>}
            <ul className="divide-y divide-borde">
              {activos.map((d) => (
                <li key={d.id}><Link to={`/domicilio/${d.id}`} className="grid grid-cols-[minmax(0,1fr)] gap-y-2 py-3">
                  <span className="flex items-start justify-between gap-3"><span className="min-w-0"><span className="block truncate font-semibold">{d.destinatario.nombre}</span><span className="block truncate text-sm text-suave">{d.codigo} · {d.entrega.direccion}</span></span><Estado de={d.estado} /></span>
                  <Progreso estado={d.estado} />
                </Link></li>
              ))}
            </ul>
          </Superficie>
          <Superficie><div className="flex items-end justify-between gap-3"><Saldo saldo={saldoContraparte(db, 'emprendimiento', usuario.id)} /><Link to="/recaudos" className={claseBoton('secundario')}>Ver recaudos</Link></div></Superficie>
        </div>
        {cerrados.length > 0 && <Superficie titulo="Terminados hace poco"><ListaDomicilios domicilios={cerrados} vacio="" /></Superficie>}
      </div>
    </Pagina>
  )
}

/** Se acepta desde aquí con un toque. Rechazar o repartir el pago abre el detalle. */
function Cotizacion({ d }: { d: Domicilio }) {
  const { hacer, ahora } = useCuenta()
  const [abierta, setAbierta] = useState(false)
  const c = cotizacionActual(d)!
  const vencida = c.vence < ahora
  const directa = !vencida && d.quienPaga !== 'mixto'
  return (
    <li className="py-2.5">
      <div className="flex items-start justify-between gap-3">
        <Link to={`/domicilio/${d.id}`} className="min-h-11 min-w-0"><span className="block truncate font-semibold">{d.destinatario.nombre}</span><span className="block truncate text-sm text-suave">{d.codigo} · {d.entrega.direccion}</span></Link>
        <p className="shrink-0 text-right"><span className="importe block text-xl leading-6">{pesos(c.importe)}</span><span className={`text-xs ${vencida ? 'font-medium text-ambar-texto' : 'text-suave'}`}>{vencida ? 'Venció' : `Vence en ${Math.max(1, Math.round((c.vence - ahora) / 60_000))} min`}</span></p>
      </div>
      <div className="mt-2.5 flex gap-2">
        {directa && <Boton className="grow" aria-label={`Aceptar ${pesos(c.importe)} de ${d.codigo}`} onClick={() => hacer('responderCotizacion', { domicilioId: d.id, version: c.version, acepta: true }, 'Cotización aceptada.')}>Aceptar</Boton>}
        <Boton variante={directa ? 'secundario' : 'primario'} className={directa ? '' : 'grow'} aria-label={`Responder ${d.codigo}`} onClick={() => setAbierta(true)}>{directa ? 'Rechazar' : vencida ? 'Ver' : 'Responder'}</Boton>
      </div>
      {abierta && <DialogoAccion accion="responder" d={d} alCerrar={() => setAbierta(false)} />}
    </li>
  )
}
