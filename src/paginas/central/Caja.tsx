import { CircleCheck } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { movimientosPendientes, nombreContraparte, nombreMovil } from '../../dominio/consultas'
import type { TipoContraparte } from '../../dominio/tipos'
import { useCuenta } from '../../datos/sesion'
import { Boton, Dialogo, Dinero, Nota, Opciones, Pagina, Superficie, Texto, Vacio } from '../../ui/base'
import { Liquidaciones, Movimientos, textoSaldo } from '../../ui/Cuentas'
import { MEDIOS, RECEPTORES, diaLocal, fechaHora, finDia, inicioDia, pesos } from '../../ui/formato'
import { ICONO } from '../../ui/iconos'

interface Cuenta { tipo: TipoContraparte; id: string }

export function Caja() {
  const { db, hacer } = useCuenta()
  const [abierta, setAbierta] = useState<{ cuenta: Cuenta; modo: 'liquidar' | 'ajustar' } | null>(null)
  const pagos = db.pagos.filter((p) => p.estado === 'informado')
  const entregas = db.entregas.filter((e) => e.estado === 'informado')
  const cuentas: Cuenta[] = [
    ...db.moviles.map((m): Cuenta => ({ tipo: 'movil', id: m.id })),
    ...db.emprendimientos.map((e): Cuenta => ({ tipo: 'emprendimiento', id: e.id })),
  ].filter((c) => db.usuarios.find((u) => u.id === c.id)?.estado !== 'pendiente')

  return (
    <Pagina titulo="Caja y liquidaciones">
      <div className="grid items-start gap-3 lg:gap-5 xl:grid-cols-[1.25fr_1fr]">
        <Superficie titulo="Saldos">
          <ul className="divide-y divide-borde">
            {cuentas.map((c) => {
              const movimientos = movimientosPendientes(db, c.tipo, c.id)
              const saldo = movimientos.reduce((s, m) => s + m.importe, 0)
              const nombre = nombreContraparte(db, c.tipo, c.id)
              const Icono = c.tipo === 'movil' ? ICONO.moviles : ICONO.emprendimientos
              return (
                <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
                  <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-md bg-azul-claro text-azul"><Icono size={18} strokeWidth={1.9} /></span>
                  <div className="min-w-0 flex-1"><p className="font-semibold">{nombre}</p><p className="text-sm text-suave">{saldo === 0 ? 'Al día' : saldo > 0 ? 'Debe a la central' : 'La central le debe'}</p></div>
                  <p className="importe text-xl">{pesos(Math.abs(saldo))}</p>
                  <div className="flex gap-2 max-sm:w-full max-sm:*:flex-1">
                    <Boton variante="secundario" onClick={() => setAbierta({ cuenta: c, modo: 'ajustar' })} aria-label={`Ajuste para ${nombre}`}>Ajuste</Boton>
                    <Boton variante="accion" disabled={!movimientos.length} onClick={() => setAbierta({ cuenta: c, modo: 'liquidar' })} aria-label={`Liquidar a ${nombre}`}>Liquidar</Boton>
                  </div>
                </li>
              )
            })}
          </ul>
        </Superficie>
        <div className="grid gap-3 max-xl:order-first lg:gap-5">
          <Superficie titulo="Por verificar">
            {pagos.length + entregas.length === 0 && <Vacio icono={CircleCheck}>Todo el dinero informado está revisado.</Vacio>}
            <ul className="divide-y divide-borde">
              {pagos.map((p) => {
                const d = db.domicilios.find((x) => x.id === p.domicilioId)!
                return (
                  <Pendiente key={p.id} titulo={<><span className="font-semibold tabular-nums">{pesos(p.importe)}</span> de <Link className="font-medium text-azul underline-offset-4 hover:underline" to={`/domicilio/${d.id}`}>{d.codigo}</Link></>}
                    detalle={`${MEDIOS[p.medio]} ${p.referencia} · a cuenta de: ${RECEPTORES[p.receptor].toLowerCase()} · ${fechaHora(p.fecha)}`}
                    revisar={(verificar) => hacer('revisarPago', { pagoId: p.id, verificar }, verificar ? 'Pago verificado.' : 'Pago rechazado.')} />
                )
              })}
              {entregas.map((e) => (
                <Pendiente key={e.id} titulo={<><span className="font-semibold tabular-nums">{pesos(e.importe)}</span> que entrega {nombreMovil(db, e.movilId)}</>} detalle={`${MEDIOS[e.medio]} ${e.referencia} · ${fechaHora(e.fecha)}`}
                  revisar={(verificar) => hacer('revisarEntregaDinero', { entregaId: e.id, verificar }, verificar ? 'Entrega verificada.' : 'Entrega rechazada.')} />
              ))}
            </ul>
          </Superficie>
          <Superficie titulo="Liquidaciones emitidas"><Liquidaciones conNombre lista={db.liquidaciones} /></Superficie>
        </div>
      </div>
      {abierta && (abierta.modo === 'liquidar' ? <Liquidar c={abierta.cuenta} alCerrar={() => setAbierta(null)} /> : <Ajustar c={abierta.cuenta} alCerrar={() => setAbierta(null)} />)}
    </Pagina>
  )
}

function Pendiente({ titulo, detalle, revisar }: { titulo: React.ReactNode; detalle: string; revisar: (v: boolean) => unknown }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
      <div className="min-w-0"><p>{titulo}</p><p className="text-sm text-suave">{detalle}</p></div>
      <div className="flex gap-2"><Boton variante="accion" onClick={() => revisar(true)}>Verificar</Boton><Boton variante="peligro" onClick={() => revisar(false)}>Rechazar</Boton></div>
    </li>
  )
}

function Liquidar({ c, alCerrar }: { c: Cuenta; alCerrar: () => void }) {
  const { db, ahora, hacer } = useCuenta()
  const pendientes = movimientosPendientes(db, c.tipo, c.id)
  const [desde, setDesde] = useState(diaLocal(Math.min(ahora, ...pendientes.map((m) => m.fecha))))
  const [hasta, setHasta] = useState(diaLocal(ahora))
  const [pagado, setPagado] = useState<number | null>(null)
  const [nota, setNota] = useState('')
  const nombre = nombreContraparte(db, c.tipo, c.id)
  const rango = desde && hasta ? ([inicioDia(desde), finDia(hasta)] as const) : null
  const movimientos = rango ? movimientosPendientes(db, c.tipo, c.id, ...rango) : []
  const esperado = movimientos.reduce((s, m) => s + m.importe, 0)
  const diferencia = pagado === null ? 0 : pagado - Math.abs(esperado)
  return (
    <Dialogo titulo={`Liquidar a ${nombre}`} alCerrar={alCerrar}>
      <form className="grid gap-4" onSubmit={async (e) => {
        e.preventDefault()
        if (rango && pagado !== null && (await hacer('liquidar', { contraparte: c.tipo, contraparteId: c.id, desde: rango[0], hasta: rango[1], esperado, pagado, nota }, 'Liquidación emitida.'))) alCerrar()
      }}>
        <div className="grid grid-cols-2 gap-3">
          <Texto etiqueta="Desde" type="date" required valor={desde} alCambiar={setDesde} />
          <Texto etiqueta="Hasta" type="date" required valor={hasta} alCambiar={setHasta} />
        </div>
        <Movimientos db={{ ...db, movimientos }} tipo={c.tipo} id={c.id} />
        <div className="border-t border-borde pt-3"><p className="text-sm text-suave">{textoSaldo(esperado, nombre)}</p><p className="importe text-[1.75rem] leading-9">{pesos(Math.abs(esperado))}</p></div>
        <Dinero etiqueta={esperado >= 0 ? `Dinero que entrega ${nombre}` : 'Dinero que paga la central'} valor={pagado} alCambiar={setPagado} required />
        {diferencia !== 0 && <>
          <Nota tono="ambar">{diferencia < 0 ? 'Faltan' : 'Sobran'} <b>{pesos(Math.abs(diferencia))}</b>. Quedarán como saldo pendiente, sin descuento automático.</Nota>
          <Texto etiqueta="Explicación de la diferencia" required valor={nota} alCambiar={setNota} />
        </>}
        <Boton type="submit" disabled={!movimientos.length || pagado === null}>Confirmar y emitir comprobante</Boton>
      </form>
    </Dialogo>
  )
}

function Ajustar({ c, alCerrar }: { c: Cuenta; alCerrar: () => void }) {
  const { db, hacer } = useCuenta()
  const nombre = nombreContraparte(db, c.tipo, c.id)
  const [sentido, setSentido] = useState<'debe' | 'favor'>('debe')
  const [importe, setImporte] = useState<number | null>(null)
  const [motivo, setMotivo] = useState('')
  return (
    <Dialogo titulo={`Ajuste para ${nombre}`} alCerrar={alCerrar}>
      <form className="grid gap-4" onSubmit={async (e) => {
        e.preventDefault()
        if (importe && (await hacer('registrarAjuste', { contraparte: c.tipo, contraparteId: c.id, importe: sentido === 'debe' ? importe : -importe, motivo }, 'Ajuste registrado.'))) alCerrar()
      }}>
        <p>Los movimientos confirmados no se borran: se corrigen con un ajuste que queda en auditoría.</p>
        <Opciones etiqueta="Efecto" valor={sentido} alCambiar={setSentido} opciones={[{ v: 'debe', t: `Aumenta lo que ${nombre} debe a la central` }, { v: 'favor', t: `Aumenta lo que la central debe a ${nombre}` }]} />
        <Dinero etiqueta="Valor" valor={importe} alCambiar={setImporte} required />
        <Texto etiqueta="Motivo" required valor={motivo} alCambiar={setMotivo} />
        <Boton type="submit" disabled={!importe}>Registrar ajuste</Boton>
      </form>
    </Dialogo>
  )
}
