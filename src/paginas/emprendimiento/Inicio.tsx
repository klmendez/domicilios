import { CircleDollarSign, Plus } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ESTADOS_CERRADOS, clientesFrecuentes, domiciliosVisibles, saldoContraparte } from '../../dominio/consultas'
import { useCuenta } from '../../datos/sesion'
import { Nota, claseBoton, useEscritorio } from '../../ui/base'
import { Saldo } from '../../ui/Cuentas'
import { FilaDomicilio, ListaDomicilios } from '../../ui/ListaDomicilios'
import { Avatar, Caben, Fila, Llamado, Pantalla, Seccion } from '../../ui/pantalla'

export function Inicio() {
  const { db, usuario } = useCuenta()
  const escritorio = useEscritorio()
  const mios = domiciliosVisibles(db, usuario)
  const activos = mios.filter((d) => !ESTADOS_CERRADOS.includes(d.estado)).sort((a, b) => b.creado - a.creado)
  const porResponder = mios.filter((d) => d.estado === 'cotizado')
  const clientes = clientesFrecuentes(db, usuario.id)
  const boton = <Link to="/nuevo" className={`${claseBoton()} min-h-13 text-base lg:min-h-11 lg:px-5 lg:text-sm`}><Plus size={22} strokeWidth={2} aria-hidden />Solicitar domicilio</Link>
  const cotizaciones = porResponder.length > 0 && (
    <Llamado a={porResponder.length === 1 ? `/cotizaciones/${porResponder[0].id}` : '/cotizaciones'} icono={CircleDollarSign} accion="Revisar">{porResponder.length === 1 ? '1 cotización por responder' : `${porResponder.length} cotizaciones por responder`}</Llamado>
  )
  const deNuevo = clientes.length > 0 && <>
    <Seccion titulo="Enviar de nuevo" a={clientes.length > 1 ? '/lugares?ver=clientes' : undefined} enlace="Ver todos" />
    <Caben items={clientes} maximo={escritorio ? 5 : innerHeight < 720 ? 1 : 2} etiqueta="Clientes frecuentes" llave={(c) => c.telefono}>{(c) => <Fila a="/nuevo/producto" estado={{ telefono: c.telefono }} antes={<Avatar nombre={c.nombre} />} titulo={c.nombre} etiqueta={`Enviar de nuevo a ${c.nombre}`} />}</Caben>
  </>
  if (escritorio)
    return (
      <Pantalla inicio titulo="¿Qué enviamos hoy?" acciones={boton} ancho="todo" lateral={<div className="flex h-full flex-col gap-3 rounded-lg border border-borde bg-white p-5"><Saldo saldo={saldoContraparte(db, 'emprendimiento', usuario.id)} /><Link to="/cuentas" className={claseBoton('secundario')}>Ver mis cuentas</Link>{deNuevo}</div>}>
        {cotizaciones}
        <Seccion titulo="Domicilios activos" n={activos.length} a="/pedidos" enlace="Ver pedidos" />
        <ListaDomicilios domicilios={activos} vacio="Ningún domicilio en curso." breve />
      </Pantalla>
    )
  return (
    <Pantalla inicio titulo="¿Qué enviamos hoy?">
      {boton}
      <Seccion titulo="Domicilios activos" n={activos.length} a="/pedidos" enlace="Ver pedidos" />
      {activos.length ? (
        <Caben items={activos} alto={3.25} etiqueta="Domicilios activos" llave={(d) => d.id}>{(d) => <FilaDomicilio d={d} compacta />}</Caben>
      ) : <Nota>Ningún domicilio en curso. Pide el primero y lo verás aquí.</Nota>}
      {cotizaciones}
      {deNuevo}
    </Pantalla>
  )
}
