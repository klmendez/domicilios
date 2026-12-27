// Diálogos de operación sobre un domicilio, compartidos por la central y el emprendimiento.
import { ChevronRight } from 'lucide-react'
import { Fragment, useState } from 'react'
import {
  asignacionVigente, cotizacionActual, distanciaKm, estadoMovil, impedimentoMovil, nombreMovil, saldoDestinatario, serviciosActivos, tienePermiso,
} from '../dominio/consultas'
import type { Domicilio, Medio } from '../dominio/tipos'
import { useCuenta } from '../datos/sesion'
import { Boton, Casilla, Dialogo, Dinero, EstadoDeMovil, FormPasos, Insignia, Lista, Nota, Opciones, Texto } from './base'
import { MEDIOS, MOTIVOS, PAGADORES, hace, km as enKm, pesos, tramo } from './formato'
import { ICONO } from './iconos'
import { Paginas } from './pantalla'
import { Trayecto } from './Trayecto'

export type Accion = 'cotizar' | 'responder' | 'asignar' | 'novedad' | 'cancelar' | 'pago'
export interface PropsAccion { d: Domicilio; alCerrar: () => void }

export function DialogoAccion({ accion, ...p }: PropsAccion & { accion: Accion }) {
  const Componente = { cotizar: Cotizar, responder: Responder, asignar: Asignar, novedad: ResolverNovedad, cancelar: Cancelar, pago: RegistrarPago }[accion]
  return <Componente {...p} />
}

/** La acción principal que espera cada estado, según quién mira. */
export function accionPendiente(d: Domicilio, rol: 'central' | 'emprendimiento', ofertas = 0): { accion: Accion; texto: string } | null {
  if (rol === 'emprendimiento') return d.estado === 'cotizado' ? { accion: 'responder', texto: 'Responder cotización' } : null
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
        <p>{d.recogida.direccion} → {d.entrega.direccion}<span className="block text-suave">{enKm(distanciaKm(d.recogida, d.entrega))} en línea recta · paga: {PAGADORES[d.quienPaga].toLowerCase()}</span></p>
        <Dinero etiqueta="Valor del domicilio" valor={importe} alCambiar={setImporte} autoFocus
          ayuda={zona && `Tarifa sugerida para ${zona.nombre}: ${pesos(zona.tarifa)}. Vigencia: ${db.configuracion.vigenciaCotizacionMin} min.`} />
        {d.estado === 'aceptado' && <Nota tono="ambar">El emprendimiento ya aceptó un precio. Al cambiarlo tendrá que aceptarlo de nuevo.</Nota>}
        <Boton type="submit" disabled={!importe}>Enviar cotización</Boton>
      </form>
    </Dialogo>
  )
}

/** Precio, vigencia y reparto. Lo usan el diálogo y la pantalla de cotizaciones. */
export function useRespuesta(d: Domicilio, alTerminar: (acepta: boolean) => void) {
  const { hacer, ahora } = useCuenta()
  const c = cotizacionActual(d)
  const [parte, setParte] = useState<number | null>(d.quienPaga === 'mixto' && c ? Math.floor(c.importe / 2) : null)
  if (!c) return null
  const vencida = c.vence < ahora
  const responder = async (acepta: boolean) => {
    if (await hacer('responderCotizacion', { domicilioId: d.id, version: c.version, acepta, parteEmprendimiento: parte ?? undefined }, acepta ? 'Cotización aceptada.' : 'Cotización rechazada.')) alTerminar(acepta)
  }
  const cuerpo = (
    <>
      <div><p className="text-sm text-suave">Precio del domicilio</p><p className="importe text-[1.75rem] leading-9">{pesos(c.importe)}</p>
        {vencida ? <p className="text-sm font-medium text-ambar-texto">Venció {hace(c.vence, ahora)}. La central debe enviar una nueva.</p> : <p className="text-sm text-suave">Vence en {Math.max(1, Math.round((c.vence - ahora) / 60_000))} min</p>}</div>
      <Trayecto d={d} entrega={<p className="text-sm text-suave">{d.destinatario.nombre} · {enKm(distanciaKm(d.recogida, d.entrega))} en línea recta</p>} />
      {!vencida && (d.quienPaga === 'mixto'
        ? <Dinero etiqueta="¿Cuánto pagas tú?" valor={parte} alCambiar={setParte} ayuda={parte !== null && parte <= c.importe ? `El destinatario paga ${pesos(c.importe - parte)}.` : `Escribe un valor hasta ${pesos(c.importe)}.`} />
        : <p>Lo paga: <b className="font-semibold">{PAGADORES[d.quienPaga].toLowerCase()}</b>.</p>)}
    </>
  )
  const botones = (
    <>
      {!vencida && <Boton disabled={d.quienPaga === 'mixto' && (parte === null || parte > c.importe)} onClick={() => responder(true)}>Aceptar {pesos(c.importe)}</Boton>}
      <Boton variante="peligro" onClick={() => responder(false)}>Rechazar</Boton>
    </>
  )
  return { cuerpo, botones }
}
function Responder({ d, alCerrar }: PropsAccion) {
  const r = useRespuesta(d, alCerrar)
  if (!r) return null
  return <Dialogo titulo={`Cotización de ${d.codigo}`} alCerrar={alCerrar}><div className="flex min-h-full flex-col gap-4">{r.cuerpo}<div className="mt-auto flex gap-2 *:min-h-12 *:first:flex-1">{r.botones}</div></div></Dialogo>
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
  const [elegido, setElegido] = useState<string | null>(null)
  const e = lista.find((x) => x.m.id === elegido)
  const datos = ({ m, activos, km }: (typeof lista)[number]) => `${activos} de ${db.configuracion.limitePorMovil} servicios${m.ubicacion && km !== undefined ? ` · a ${tramo(km)}, visto ${hace(m.ubicacion.capturada, ahora)}` : ''}`
  if (e)
    return (
      <Dialogo titulo={previa ? 'Confirmar reasignación' : 'Confirmar asignación'} alCerrar={() => setElegido(null)}>
        <form className="grid gap-4" onSubmit={async (ev) => { ev.preventDefault(); if (await hacer('asignar', { domicilioId: d.id, movilId: e.m.id, asignacionPrevia, motivo }, `Asignado a Móvil ${e.m.codigo}.`)) alCerrar() }}>
          <div className="flex items-center gap-3 rounded-md bg-azul-claro p-3"><ICONO.moviles size={24} strokeWidth={1.8} className="shrink-0 text-azul" aria-hidden /><p className="min-w-0"><span className="block font-bold">Móvil {e.m.codigo}</span><span className="block text-sm text-suave">{datos(e)}</span></p></div>
          <Trayecto d={d} />
          {previa && <><p>Ahora lo tiene {nombreMovil(db, previa.movilId)}.</p><Texto etiqueta="Motivo de la reasignación" required valor={motivo} alCambiar={setMotivo} /></>}
          <Boton type="submit" disabled={!!e.impedimento || (!!previa && !motivo.trim())} aria-label={`Asignar a Móvil ${e.m.codigo}`}>Asignar a Móvil {e.m.codigo}</Boton>
        </form>
      </Dialogo>
    )
  return (
    <Dialogo titulo={`${previa ? 'Reasignar' : 'Asignar'} ${d.codigo}`} alCerrar={alCerrar}>
      <div className="flex h-full min-h-88 flex-col lg:h-112">
        <Paginas items={lista} alto={5} etiqueta="Móviles" icono={ICONO.moviles} vacio="No hay otros móviles aprobados." llave={(x) => x.m.id}>
          {(x) => (
            <button type="button" disabled={!!x.impedimento} onClick={() => setElegido(x.m.id)} aria-label={`Elegir Móvil ${x.m.codigo}`} className="flex w-full items-center gap-3 text-left transition-colors enabled:hover:bg-azul-claro">
              <span className="min-w-0 flex-1"><span className="flex items-center gap-2 font-semibold">Móvil {x.m.codigo} <EstadoDeMovil de={estadoMovil(db, x.m, ahora)} activos={x.activos} />{x.oferto && <Insignia tono="verde">Se ofrece</Insignia>}</span>
                <span className={`text-sm leading-4.5 text-suave ${x.impedimento ? 'block truncate' : 'line-clamp-2'}`}>{datos(x)}</span>{x.impedimento && <span className="block text-sm font-medium text-rojo-texto">{x.impedimento}</span>}</span>
              {!x.impedimento && <ChevronRight size={20} aria-hidden className="shrink-0 text-suave" />}
            </button>
          )}
        </Paginas>
      </div>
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
      <FormPasos enviar="Confirmar decisión" impedido={conCobro && importe === null} alEnviar={async () => { if (await hacer('resolverNovedad', { domicilioId: d.id, decision, importe: importe ?? 0, nota }, 'Novedad resuelta.')) alCerrar() }} pasos={[
        <Fragment key="1">
          <Nota tono="rojo"><b>{MOTIVOS[n.motivo]}</b> · intento {d.novedades.length}<br />{n.detalle}</Nota>
          <Opciones etiqueta="Decisión" valor={decision} alCambiar={setDecision}
            opciones={[{ v: 'reintentar', t: 'Autorizar un nuevo intento' }, cierre === 'devolver' ? { v: 'devolver', t: 'Devolver al emprendimiento' } : { v: 'cancelar', t: 'Cancelar el servicio' }]} />
        </Fragment>,
        <Fragment key="2">
          {conCobro && <Dinero etiqueta="Cobro total al emprendimiento por este servicio" valor={importe} alCambiar={setImporte} required
            ayuda={`Reemplaza los cobros anteriores del servicio.${d.cotizaciones.length ? ` El domicilio se cotizó en ${pesos(cotizacionActual(d)!.importe)}.` : ''} Escribe 0 si no se cobra.`} />}
          <Texto etiqueta={conCobro ? 'Nota' : 'Nota (opcional)'} valor={nota} alCambiar={setNota} required={conCobro} />
        </Fragment>,
      ]} />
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
    <Dialogo titulo={posterior ? `Pago de ${d.codigo}` : `Abono de ${d.codigo}`} alCerrar={alCerrar}>
      <FormPasos enviar="Registrar" impedido={!importe} alEnviar={async () => { if (importe && (await hacer('registrarPago', { domicilioId: d.id, importe, medio, receptor, referencia, confirmado }, 'Pago registrado.'))) alCerrar() }} pasos={[
        <Fragment key="1">
          <p>Saldo del destinatario: <b>{pesos(saldoDestinatario(db, d.id))}</b>.{!posterior && ' El abono reduce el valor del producto.'}</p>
          <Dinero etiqueta="Valor" valor={importe} alCambiar={setImporte} autoFocus required />
          <Opciones etiqueta="Medio" columnas valor={medio} alCambiar={setMedio} opciones={(Object.keys(MEDIOS) as Medio[]).map((v) => ({ v, t: MEDIOS[v] }))} />
        </Fragment>,
        <Fragment key="2">
          {posterior ? <Lista etiqueta="Quién lo recibió" valor={receptor} alCambiar={setReceptor} opciones={{ central: 'Central', emprendimiento: 'Emprendimiento' }} /> : <p>Lo recibió: <b className="font-semibold">el emprendimiento</b>.</p>}
          <Texto etiqueta={medio === 'efectivo' ? 'Referencia (opcional)' : 'Referencia'} valor={referencia} alCambiar={setReferencia} required={medio !== 'efectivo'} />
          <Casilla etiqueta="Ya verifiqué que el dinero llegó" valor={confirmado} alCambiar={setConfirmado} />
          {usuario.rol === 'central' && !tienePermiso(usuario, 'caja') && <Nota>Caja revisará los pagos sin verificar.</Nota>}
        </Fragment>,
      ]} />
    </Dialogo>
  )
}
