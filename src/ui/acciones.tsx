// Diálogos de operación sobre un domicilio, compartidos por la central y el emprendimiento.
import { useState } from 'react'
import {
  asignacionVigente, cotizacionActual, distanciaKm, estadoMovil, impedimentoMovil, nombreMovil, saldoDestinatario, serviciosActivos, tienePermiso,
} from '../dominio/consultas'
import type { Domicilio, Medio } from '../dominio/tipos'
import { useCuenta } from '../datos/sesion'
import { Boton, Casilla, Dialogo, Dinero, EstadoDeMovil, Insignia, Lista, Nota, Opciones, Texto, Vacio } from './base'
import { MEDIOS, MOTIVOS, PAGADORES, hace, pesos } from './formato'
import { ICONO } from './iconos'

export type Accion = 'cotizar' | 'responder' | 'asignar' | 'novedad' | 'cancelar' | 'pago'
export interface PropsAccion { d: Domicilio; alCerrar: () => void }

export function DialogoAccion({ accion, ...p }: PropsAccion & { accion: Accion }) {
  const Componente = { cotizar: Cotizar, responder: Responder, asignar: Asignar, novedad: ResolverNovedad, cancelar: Cancelar, pago: RegistrarPago }[accion]
  return <Componente {...p} />
}

/** La acción principal que espera cada estado, según quién mira. */
export function accionPendiente(d: Domicilio, rol: 'central' | 'emprendimiento', ofertas = 0): { accion: Accion; texto: string } | null {
  if (rol === 'emprendimiento') return d.estado === 'cotizado' ? { accion: 'responder', texto: 'Responder' } : null
  if (d.estado === 'solicitado') return { accion: 'cotizar', texto: 'Cotizar' }
  if (d.estado === 'rechazado') return { accion: 'cotizar', texto: 'Recotizar' }
  if (d.estado === 'aceptado') return { accion: 'asignar', texto: ofertas ? `Ver ofertas (${ofertas})` : 'Asignar' }
  if (d.estado === 'novedad') return { accion: 'novedad', texto: 'Resolver' }
  return null
}

function Cotizar({ d, alCerrar }: PropsAccion) {
  const { db, hacer } = useCuenta()
  const zona = db.zonas.find((z) => z.id === d.zonaId)
  const [importe, setImporte] = useState<number | null>(cotizacionActual(d)?.importe ?? zona?.tarifa ?? null)
  return (
    <Dialogo titulo={`Cotizar ${d.codigo}`} alCerrar={alCerrar}>
      <form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); if (importe && (await hacer('cotizar', { domicilioId: d.id, importe }, 'Cotización enviada.'))) alCerrar() }}>
        <p>{d.recogida.direccion} → {d.entrega.direccion}<span className="block text-suave">{distanciaKm(d.recogida, d.entrega).toFixed(1)} km en línea recta · paga: {PAGADORES[d.quienPaga].toLowerCase()}</span></p>
        <Dinero etiqueta="Valor del domicilio" valor={importe} alCambiar={setImporte} autoFocus
          ayuda={zona && `Tarifa sugerida para ${zona.nombre}: ${pesos(zona.tarifa)}. Vigencia: ${db.configuracion.vigenciaCotizacionMin} min.`} />
        {d.estado === 'aceptado' && <Nota tono="ambar">El emprendimiento ya aceptó un precio. Al cambiarlo tendrá que aceptarlo de nuevo.</Nota>}
        <Boton type="submit" disabled={!importe}>Enviar cotización</Boton>
      </form>
    </Dialogo>
  )
}

function Responder({ d, alCerrar }: PropsAccion) {
  const { hacer, ahora } = useCuenta()
  const c = cotizacionActual(d)!
  const [parte, setParte] = useState<number | null>(d.quienPaga === 'mixto' ? Math.floor(c.importe / 2) : null)
  const vencida = c.vence < ahora
  const responder = async (acepta: boolean) => {
    if (await hacer('responderCotizacion', { domicilioId: d.id, version: c.version, acepta, parteEmprendimiento: parte ?? undefined }, acepta ? 'Cotización aceptada.' : 'Cotización rechazada.')) alCerrar()
  }
  return (
    <Dialogo titulo={`Cotización de ${d.codigo}`} alCerrar={alCerrar}>
      <div className="grid gap-4">
        <p className="importe text-[1.75rem] leading-8">{pesos(c.importe)}</p>
        {vencida ? <Nota tono="ambar">Esta cotización venció {hace(c.vence, ahora)}. La central debe enviar una nueva.</Nota>
          : <p className="text-suave">Vence en {Math.max(1, Math.round((c.vence - ahora) / 60_000))} min.</p>}
        {!vencida && (d.quienPaga === 'mixto'
          ? <Dinero etiqueta="¿Cuánto pagas tú?" valor={parte} alCambiar={setParte}
              ayuda={parte !== null && parte <= c.importe ? `El destinatario paga ${pesos(c.importe - parte)}.` : `Escribe un valor hasta ${pesos(c.importe)}.`} />
          : <p>Lo paga: <b>{PAGADORES[d.quienPaga].toLowerCase()}</b>.</p>)}
        <div className="flex gap-3">
          {!vencida && <Boton className="flex-1" disabled={d.quienPaga === 'mixto' && (parte === null || parte > c.importe)} onClick={() => responder(true)}>Aceptar</Boton>}
          <Boton variante="peligro" className="flex-1" onClick={() => responder(false)}>Rechazar</Boton>
        </div>
      </div>
    </Dialogo>
  )
}

function Asignar({ d, alCerrar }: PropsAccion) {
  const { db, hacer, ahora } = useCuenta()
  const previa = asignacionVigente(db, d.id)
  // Se fija al abrir: si otra persona asigna mientras tanto, el motor lo detecta.
  const [asignacionPrevia] = useState(previa?.id ?? null)
  const [motivo, setMotivo] = useState('')
  const lista = db.moviles
    .filter((m) => db.usuarios.find((u) => u.id === m.id)?.estado === 'aprobada' && m.id !== previa?.movilId)
    .map((m) => ({
      m, impedimento: impedimentoMovil(db, m, ahora), oferto: db.ofertas.some((o) => o.domicilioId === d.id && o.movilId === m.id),
      activos: serviciosActivos(db, m.id).length, km: m.ubicacion && distanciaKm(m.ubicacion, d.recogida),
    }))
    .sort((a, b) => Number(!!a.impedimento) - Number(!!b.impedimento) || Number(b.oferto) - Number(a.oferto) || (a.km ?? 99) - (b.km ?? 99))
  return (
    <Dialogo titulo={`${previa ? 'Reasignar' : 'Asignar'} ${d.codigo}`} alCerrar={alCerrar}>
      {previa && <div className="mb-4 grid gap-3"><p>Ahora lo tiene {nombreMovil(db, previa.movilId)}.</p><Texto etiqueta="Motivo de la reasignación" valor={motivo} alCambiar={setMotivo} /></div>}
      {lista.length === 0 && <Vacio icono={ICONO.moviles}>No hay otros móviles aprobados.</Vacio>}
      <ul>
        {lista.map(({ m, impedimento, oferto, activos, km }) => (
          <li key={m.id} className="flex items-center justify-between gap-3 border-t border-borde py-3">
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold">Móvil {m.codigo} <EstadoDeMovil de={estadoMovil(db, m, ahora)} activos={activos} />{oferto && <Insignia tono="verde">Ofertó</Insignia>}</p>
              <p className="text-sm text-suave">
                {activos} de {db.configuracion.limitePorMovil} servicios
                {m.ubicacion && km !== undefined && ` · a ${km.toFixed(1)} km de la recogida, ${hace(m.ubicacion.capturada, ahora)}`}
              </p>
              {impedimento && <p className="text-sm font-medium text-rojo-texto">{impedimento}</p>}
            </div>
            <Boton variante="accion" disabled={!!impedimento || (!!previa && !motivo.trim())} aria-label={`Asignar a Móvil ${m.codigo}`}
              onClick={async () => { if (await hacer('asignar', { domicilioId: d.id, movilId: m.id, asignacionPrevia, motivo }, `Asignado a Móvil ${m.codigo}.`)) alCerrar() }}>Asignar</Boton>
          </li>
        ))}
      </ul>
    </Dialogo>
  )
}

function ResolverNovedad({ d, alCerrar }: PropsAccion) {
  const { hacer } = useCuenta()
  const n = d.novedades[d.novedades.length - 1]
  const cierre = n.estadoPrevio === 'recogido' ? 'devolver' : 'cancelar'
  const [decision, setDecision] = useState<'reintentar' | 'devolver' | 'cancelar'>('reintentar')
  const [importe, setImporte] = useState<number | null>(null)
  const [nota, setNota] = useState('')
  const conCobro = decision !== 'reintentar'
  return (
    <Dialogo titulo={`Novedad en ${d.codigo}`} alCerrar={alCerrar}>
      <form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); if (await hacer('resolverNovedad', { domicilioId: d.id, decision, importe: importe ?? 0, nota }, 'Novedad resuelta.')) alCerrar() }}>
        <Nota tono="rojo"><b>{MOTIVOS[n.motivo]}</b> · intento {d.novedades.length}<br />{n.detalle}</Nota>
        <Opciones etiqueta="Decisión" valor={decision} alCambiar={setDecision}
          opciones={[{ v: 'reintentar', t: 'Autorizar un nuevo intento' }, cierre === 'devolver' ? { v: 'devolver', t: 'Devolver al emprendimiento' } : { v: 'cancelar', t: 'Cancelar el servicio' }]} />
        {conCobro && <Dinero etiqueta="Cobro total al emprendimiento por este servicio" valor={importe} alCambiar={setImporte} required
          ayuda={`Reemplaza los cobros anteriores del servicio.${d.cotizaciones.length ? ` El domicilio se cotizó en ${pesos(cotizacionActual(d)!.importe)}.` : ''} Escribe 0 si no se cobra.`} />}
        <Texto etiqueta={conCobro ? 'Nota' : 'Nota (opcional)'} valor={nota} alCambiar={setNota} required={conCobro} />
        <Boton type="submit" disabled={conCobro && importe === null}>Confirmar decisión</Boton>
      </form>
    </Dialogo>
  )
}

function Cancelar({ d, alCerrar }: PropsAccion) {
  const { hacer, usuario } = useCuenta()
  const [motivo, setMotivo] = useState('')
  const [importe, setImporte] = useState<number | null>(null)
  return (
    <Dialogo titulo={`Cancelar ${d.codigo}`} alCerrar={alCerrar}>
      <form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); if (await hacer('cancelar', { domicilioId: d.id, motivo, importe: importe ?? 0 }, 'Domicilio cancelado.')) alCerrar() }}>
        <Texto etiqueta="Motivo" required valor={motivo} alCambiar={setMotivo} autoFocus />
        {usuario.rol === 'central' && <Dinero etiqueta="Cobro al emprendimiento (opcional)" valor={importe} alCambiar={setImporte} />}
        <Boton type="submit" variante="peligro">Cancelar el domicilio</Boton>
      </form>
    </Dialogo>
  )
}

function RegistrarPago({ d, alCerrar }: PropsAccion) {
  const { db, hacer, usuario } = useCuenta()
  const posterior = d.estado === 'entregado'
  const [importe, setImporte] = useState<number | null>(null)
  const [medio, setMedio] = useState<Medio>('nequi')
  const [receptor, setReceptor] = useState<'central' | 'emprendimiento'>(posterior ? 'central' : 'emprendimiento')
  const [referencia, setReferencia] = useState('')
  const [confirmado, setConfirmado] = useState(false)
  return (
    <Dialogo titulo={posterior ? `Registrar pago de ${d.codigo}` : `Registrar abono de ${d.codigo}`} alCerrar={alCerrar}>
      <form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); if (importe && (await hacer('registrarPago', { domicilioId: d.id, importe, medio, receptor, referencia, confirmado }, 'Pago registrado.'))) alCerrar() }}>
        <p>Saldo del destinatario: <b>{pesos(saldoDestinatario(db, d.id))}</b>.{!posterior && ' El abono reduce el valor del producto.'}</p>
        <Dinero etiqueta="Valor" valor={importe} alCambiar={setImporte} autoFocus required />
        <Lista etiqueta="Medio" valor={medio} alCambiar={setMedio} opciones={MEDIOS} />
        {posterior && <Lista etiqueta="Quién lo recibió" valor={receptor} alCambiar={setReceptor} opciones={{ central: 'Central', emprendimiento: 'Emprendimiento' }} />}
        <Texto etiqueta={medio === 'efectivo' ? 'Referencia (opcional)' : 'Referencia'} valor={referencia} alCambiar={setReferencia} required={medio !== 'efectivo'} />
        <Casilla etiqueta="Ya verifiqué que el dinero llegó" valor={confirmado} alCambiar={setConfirmado} />
        {usuario.rol === 'central' && !tienePermiso(usuario, 'caja') && <Nota>Caja revisará los pagos sin verificar.</Nota>}
        <Boton type="submit" disabled={!importe}>Registrar</Boton>
      </form>
    </Dialogo>
  )
}
