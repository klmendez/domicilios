import { CircleDollarSign, Plus } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ESTADOS_CERRADOS, clientesFrecuentes, domiciliosVisibles, saldoContraparte } from '../../dominio/consultas'
import { useCuenta } from '../../datos/sesion'
import { Nota, claseBoton, useEscritorio } from '../../ui/base'
import { Saldo } from '../../ui/Cuentas'
import { Moto } from '../../ui/Escena'
import { FilaDomicilio, ListaDomicilios } from '../../ui/ListaDomicilios'
import { Avatar, Caben, Fila, Llamado, Pantalla, Seccion } from '../../ui/pantalla'

export function Inicio() {
  const { db, usuario } = useCuenta()
  const escritorio = useEscritorio()
  const mios = domiciliosVisibles(db, usuario)
  const activos = mios.filter((d) => !ESTADOS_CERRADOS.includes(d.estado)).sort((a, b) => b.creado - a.creado)
  const porResponder = mios.filter((d) => d.estado === 'cotizado')
  const clientes = clientesFrecuentes(db, usuario.id)
  const pedir = (
    <Link to="/nuevo" className="relative block shrink-0 overflow-hidden rounded-lg bg-azul p-4 text-white transition-[scale,background-color] duration-120 hover:bg-[#0f479f] active:scale-[0.99] lg:p-6">
      <svg viewBox="0 0 220 150" aria-hidden className="absolute bottom-0 right-0 h-full max-w-[47%]" preserveAspectRatio="xMaxYMax meet">
        <circle cx="128" cy="92" r="84" fill="#2f6bd4" /><path d="M0 138h220v5H0z" fill="#ff8a1f" /><Moto x={82} y={138} escala={0.84} clara />
      </svg>
      <span className="relative block max-w-[11ch] text-xl font-bold leading-6 tracking-tight lg:max-w-none lg:text-2xl">¿Qué enviamos hoy?</span>
      <span className="relative mt-3 inline-flex min-h-11 items-center gap-2 rounded-md bg-white px-3.5 text-[0.9375rem] font-bold text-azul lg:mt-4"><Plus size={20} strokeWidth={2.4} aria-hidden />Solicitar domicilio</span>
    </Link>
  )
  const cotizaciones = porResponder.length > 0 && (
    <Llamado a={porResponder.length === 1 ? `/cotizaciones/${porResponder[0].id}` : '/cotizaciones'} icono={CircleDollarSign} accion="Revisar">{porResponder.length === 1 ? '1 cotización por responder' : `${porResponder.length} cotizaciones por responder`}</Llamado>
  )
  const deNuevo = clientes.length > 0 && <>
    <Seccion titulo="Enviar de nuevo" a={clientes.length > 1 ? '/lugares?ver=clientes' : undefined} enlace="Ver todos" />
    <Caben items={clientes} maximo={escritorio ? 5 : innerHeight < 720 ? 1 : 2} etiqueta="Clientes frecuentes" llave={(c) => c.telefono}>{(c) => <Fila a="/nuevo/producto" estado={{ telefono: c.telefono }} antes={<Avatar nombre={c.nombre} />} titulo={c.nombre} etiqueta={`Enviar de nuevo a ${c.nombre}`} />}</Caben>
  </>
  if (escritorio)
    return (
      <Pantalla titulo="Inicio" ancho="todo" lateral={<div className="flex h-full flex-col gap-3 plana rounded-lg border border-borde bg-white p-5"><Saldo saldo={saldoContraparte(db, 'emprendimiento', usuario.id)} /><Link to="/cuentas" className={claseBoton('secundario')}>Ver mis cuentas</Link>{deNuevo}</div>}>
        {pedir}
        {cotizaciones}
        <Seccion titulo="Domicilios activos" n={activos.length} a="/pedidos" enlace="Ver pedidos" />
        <ListaDomicilios domicilios={activos} vacio="Ningún domicilio en curso." breve />
      </Pantalla>
    )
  return (
    <Pantalla titulo="Inicio">
      {pedir}
      <Seccion titulo="Domicilios activos" n={activos.length} a="/pedidos" enlace="Ver pedidos" />
      {activos.length ? (
        <Caben items={activos} alto={3.25} etiqueta="Domicilios activos" llave={(d) => d.id}>{(d) => <FilaDomicilio d={d} compacta />}</Caben>
      ) : <Nota>Ningún domicilio en curso. Pide el primero y lo verás aquí.</Nota>}
      {cotizaciones}
      {deNuevo}
    </Pantalla>
  )
}
