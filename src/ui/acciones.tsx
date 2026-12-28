// Diálogos de operación sobre un domicilio, compartidos por la central y el emprendimiento.
import { ChevronRight } from 'lucide-react'
import { Fragment, useState, type ReactNode } from 'react'
import {
  asignacionVigente, categoriaSolicitud, cotizacionActual, cuposUsados, delEnvio, distanciaKm, esInvitado, estadoMovil, impedimentoMovil, nombreMovil, nombreZona, porDecidirJuntas, productoAdelantado, saldoDestinatario, saldoProducto, tienePermiso,
} from '../dominio/consultas'
import type { Domicilio, Medio, Receptor } from '../dominio/tipos'
import { useCuenta } from '../datos/sesion'
import { Boton, CONTROL, Casilla, Dialogo, Dinero, EstadoDeMovil, FormPasos, Insignia, Lista, Nota, Opciones, Texto } from './base'
import { MEDIOS, MOTIVOS, hace, km as enKm, pagador, pesos, tramo } from './formato'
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
export function accionPendiente(d: Domicilio, rol: 'central' | 'emprendimiento', ofertas: number, ahora: number): { accion: Accion; texto: string } | null {
  if (rol === 'emprendimiento') return d.estado === 'cotizado' ? { accion: 'responder', texto: 'Responder cotización' } : null
  if (categoriaSolicitud(d, ahora) === 'por-cotizar') return { accion: 'cotizar', texto: d.estado === 'solicitado' ? 'Cotizar' : 'Recotizar' }
  if (d.estado === 'aceptado') return { accion: 'asignar', texto: ofertas ? `Ver ofertas (${ofertas})` : 'Asignar' }
  if (d.estado === 'novedad') return { accion: 'novedad', texto: 'Resolver' }
  return null
}

/** Un renglón por entrega, con el valor al lado: hasta cinco caben sin desplazarse. */
const Valor = ({ etiqueta, valor, alCambiar, autoFocus }: { etiqueta: string; valor: number | null; alCambiar: (v: number | null) => void; autoFocus?: boolean }) => (
  <span className="relative block w-30 shrink-0"><span aria-hidden className="absolute left-3 top-1/2 -translate-y-1/2 text-suave">$</span>
    <input aria-label={etiqueta} autoFocus={autoFocus} inputMode="numeric" autoComplete="off" value={valor === null ? '' : valor.toLocaleString('es-CO')} onChange={(e) => { const n = e.target.value.replace(/\D/g, '').slice(0, 10); alCambiar(n ? Number(n) : null) }} className={`${CONTROL} pl-7! font-semibold tabular-nums`} /></span>
)
const Renglon = ({ titulo, detalle, children }: { titulo: string; detalle: string; children: ReactNode }) => (
  <li className="flex min-h-15 items-center gap-3 py-1.5"><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{titulo}</span><span className="block truncate text-sm text-suave">{detalle}</span></span>{children}</li>
)

function Cotizar({ d, alCerrar }: PropsAccion) {
  const { db, usuario, hacer } = useCuenta()
  const entregas = porDecidirJuntas(db, d)
  const zona = db.zonas.find((z) => z.id === d.zonaId)
  const [valores, setValores] = useState<Record<string, number | null>>(() => Object.fromEntries(entregas.map((x) =>
    [x.id, cotizacionActual(x)?.importe ?? db.zonas.find((z) => z.id === x.zonaId)?.tarifa ?? null])))
  const [enviando, setEnviando] = useState(false)
  const incompleta = entregas.some((x) => !valores[x.id])
  const total = entregas.reduce((s, x) => s + (valores[x.id] ?? 0), 0)
  const enviar = async () => {
    if (enviando || incompleta) return
    const [primera, ...otras] = entregas.map((x) => ({ domicilioId: x.id, importe: valores[x.id]! }))
    setEnviando(true)
    try { if (await hacer('cotizar', { ...primera, otras }, 'Cotización enviada.')) alCerrar() }
    finally { setEnviando(false) }
  }
  return (
    <Dialogo titulo={`Cotizar ${d.codigo}`} alCerrar={alCerrar}>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void enviar() }}>
        {entregas.length > 1 ? <>
          <p><b className="font-semibold">1 recogida · {entregas.length} entregas</b><span className="block truncate text-sm text-suave">Recogemos en {d.recogida.direccion}</span></p>
          <ol aria-label="Valor de cada entrega" className="divide-y divide-borde border-y border-borde">
            {entregas.map((x, i) => <Renglon key={x.id} titulo={`${i + 1}. ${nombreZona(db, x.zonaId)} · ${enKm(distanciaKm(x.recogida, x.entrega))}`} detalle={x.entrega.direccion}>
              <Valor etiqueta={`Valor de ${x.codigo}`} autoFocus={!i} valor={valores[x.id] ?? null} alCambiar={(valor) => setValores((antes) => ({ ...antes, [x.id]: valor }))} /></Renglon>)}
          </ol>
          <p className="flex items-end justify-between gap-3"><span className="text-suave">Total, sin cobrar la recogida</span><span className="importe text-2xl leading-7">{pesos(entregas.reduce((s, x) => s + (valores[x.id] ?? 0), 0))}</span></p>
        </> : entregas.map((x) => <div className="grid gap-2" key={x.id}>
          <p>{x.recogida.direccion} → {x.entrega.direccion}<span className="block text-suave">{enKm(distanciaKm(x.recogida, x.entrega))} en línea recta · paga: {pagador(db, x, usuario)}</span></p>
          {x.tipo && <Nota>{x.tipo === 'compra' ? <><b className="font-semibold">Compra, hasta {pesos(x.valorProducto)}:</b> {x.producto}. El domiciliario la paga y se la reembolsan al entregar.</> : <><b className="font-semibold">Vuelta o trámite:</b> {x.producto}</>}</Nota>}
          <Dinero etiqueta="Valor del domicilio en pesos (COP)" valor={valores[x.id] ?? null}
            alCambiar={(valor) => setValores((antes) => ({ ...antes, [x.id]: valor }))} autoFocus required
            ayuda={zona ? `Tarifa sugerida para ${zona.nombre} · ${pesos(zona.tarifa)} COP` : undefined} />
        </div>)}
        {entregas.length > 1 && <strong>Total del envío · {pesos(total)} COP</strong>}
        {incompleta && <p className="text-sm text-ambar-texto">Escribe un valor mayor que cero para cada entrega.</p>}
        <p className="text-sm text-suave">Vigencia de la cotización · {db.configuracion.vigenciaCotizacionMin} min</p>
        {d.estado === 'aceptado' && <Nota tono="ambar">El solicitante deberá aceptar el nuevo precio.</Nota>}
        {d.aceptarPrimeraCotizacion && d.estado === 'solicitado' && <Nota>El solicitante autorizó la primera cotización. Al enviarla, los móviles podrán postularse.</Nota>}
        <Boton type="submit" disabled={enviando || incompleta}>{enviando ? 'Enviando…' : 'Enviar cotización'}</Boton>
      </form>
    </Dialogo>
  )
}

/** Precio, vigencia y reparto. Lo usan el diálogo y la pantalla de cotizaciones. */
export function useRespuesta(d: Domicilio, alTerminar: (acepta: boolean) => void) {
  const { db, usuario, hacer, ahora } = useCuenta()
  const entregas = porDecidirJuntas(db, d)
  const [partes, setPartes] = useState<Record<string, number | null>>(() => Object.fromEntries(entregas.map((x) => [x.id, Math.floor((cotizacionActual(x)?.importe ?? 0) / 2)])))
  if (entregas.some((x) => !cotizacionActual(x))) return null
  const vence = Math.min(...entregas.map((x) => cotizacionActual(x)!.vence))
  const total = entregas.reduce((s, x) => s + cotizacionActual(x)!.importe, 0)
  const vencida = vence < ahora
  const responder = async (acepta: boolean) => {
    const [primera, ...otras] = entregas.map((x) => ({ domicilioId: x.id, version: cotizacionActual(x)!.version, parteEmprendimiento: partes[x.id] ?? undefined }))
    if (await hacer('responderCotizacion', { ...primera, otras, acepta }, acepta ? 'Cotización aceptada.' : 'Cotización rechazada.')) alTerminar(acepta)
  }
  const cuerpo = (
    <>
      <div><p className="text-sm text-suave">{entregas.length > 1 ? `Precio de las ${entregas.length} entregas` : 'Precio del domicilio en pesos (COP)'}</p><p className="importe text-[1.75rem] leading-9">{pesos(total)}</p>
        {vencida ? <p className="text-sm font-medium text-ambar-texto">Venció {hace(vence, ahora)}. La central debe enviar una nueva.</p> : <p className="text-sm text-suave">Vence en {Math.max(1, Math.round((vence - ahora) / 60_000))} min</p>}</div>
      {entregas.length > 1 ? <>
        <ol aria-label="Precio de cada entrega" className="lista">
          {entregas.map((x) => <Renglon key={x.id} titulo={`${x.destinatario.nombre} · ${pesos(cotizacionActual(x)!.importe)}`} detalle={x.quienPaga === 'mixto' && !vencida ? '¿Cuánto pagas tú?' : `Paga: ${pagador(db, x, usuario)}`}>
            {x.quienPaga === 'mixto' && !vencida && <Valor etiqueta={`Lo que pagas tú de ${x.codigo}`} valor={partes[x.id] ?? null} alCambiar={(valor) => setPartes((antes) => ({ ...antes, [x.id]: valor }))} />}</Renglon>)}
        </ol>
        <p className="text-sm text-suave">Una sola recogida, en {d.recogida.direccion}. No se cobra.</p>
      </> : entregas.map((x) => <div className="grid gap-4" key={x.id}>
        <Trayecto d={x} entrega={<p className="text-sm text-suave">{x.destinatario.nombre} · {enKm(distanciaKm(x.recogida, x.entrega))} en línea recta</p>} />
        {!vencida && (x.quienPaga === 'mixto' ? <Dinero etiqueta="¿Cuánto pagas tú?" valor={partes[x.id] ?? null}
          alCambiar={(valor) => setPartes((antes) => ({ ...antes, [x.id]: valor }))}
          ayuda={partes[x.id] != null && partes[x.id]! <= cotizacionActual(x)!.importe ? `El destinatario paga ${pesos(cotizacionActual(x)!.importe - partes[x.id]!)}.` : `Escribe un valor hasta ${pesos(cotizacionActual(x)!.importe)}.`} />
          : x.tipo !== 'compra' && <p>Lo paga: <b className="font-semibold">{pagador(db, x, usuario)}</b>.</p>)}
        {x.tipo === 'compra' && <p className="text-sm text-suave">Al recibir pagas este valor y la compra: lo que cueste, hasta {pesos(x.valorProducto)}.</p>}
      </div>)}
    </>
  )
  const botones = (
    <>
      {!vencida && <Boton disabled={entregas.some((x) => x.quienPaga === 'mixto' && (partes[x.id] == null || partes[x.id]! > cotizacionActual(x)!.importe))} onClick={() => responder(true)}>Aceptar {pesos(total)}</Boton>}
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
  const juntas = delEnvio(db, d).filter((x) => x.estado === d.estado).length
  // Se fija al abrir: si otra persona asigna mientras tanto, el motor lo detecta.
  const [asignacionPrevia] = useState(previa?.id ?? null)
  const [motivo, setMotivo] = useState('')
  const lista = db.moviles
    .filter((m) => db.usuarios.find((u) => u.id === m.id)?.estado === 'aprobada' && m.id !== previa?.movilId)
    .map((m) => ({
      m, impedimento: impedimentoMovil(db, m, ahora), oferto: db.ofertas.some((o) => o.domicilioId === d.id && o.movilId === m.id),
      activos: cuposUsados(db, m.id), km: m.ubicacion && distanciaKm(m.ubicacion, d.recogida),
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
          {juntas > 1 && <p className="font-semibold">Lleva las {juntas} entregas de este envío.</p>}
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
            opciones={[{ v: 'reintentar', t: 'Autorizar un nuevo intento' }, cierre === 'devolver' ? { v: 'devolver', t: 'Devolver a quien lo envió' } : { v: 'cancelar', t: 'Cancelar el servicio' }]} />
        </Fragment>,
        <Fragment key="2">
          {conCobro && <Dinero etiqueta="Lo que el negocio le paga al domiciliario" valor={importe} alCambiar={setImporte} required
            ayuda={`Reemplaza los cobros anteriores del servicio.${d.cotizaciones.length ? ` El domicilio se cotizó en ${pesos(cotizacionActual(d)!.importe)}.` : ''} Escribe 0 si no se cobra.`} />}
          <Texto etiqueta={conCobro ? 'Nota' : 'Nota (opcional)'} valor={nota} alCambiar={setNota} required={conCobro} />
        </Fragment>,
      ]} />
    </Dialogo>
  )
}

function Cancelar({ d, alCerrar }: PropsAccion) {
  const { db, hacer, usuario } = useCuenta()
  const [motivo, setMotivo] = useState('')
  const [importe, setImporte] = useState<number | null>(null)
  return (
    <Dialogo titulo={`Cancelar ${d.codigo}`} alCerrar={alCerrar}>
      <form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); if (await hacer('cancelar', { domicilioId: d.id, motivo, importe: importe ?? 0 }, 'Domicilio cancelado.')) alCerrar() }}>
        {delEnvio(db, d).length > 1 && <Nota>Solo se cancela la entrega para {d.destinatario.nombre}. Las demás siguen.</Nota>}
        <Texto etiqueta="Motivo" required valor={motivo} alCambiar={setMotivo} autoFocus />
        {usuario.rol === 'central' && asignacionVigente(db, d.id) && <Dinero etiqueta={`Lo que ${esInvitado(db, d.emprendimientoId) ? 'el invitado' : 'el negocio'} le paga al domiciliario (opcional)`} valor={importe} alCambiar={setImporte} />}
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
  // El negocio solo anota lo que le llega a él. Si el móvil ya le pagó el producto, lo que falta es del móvil.
  const opciones = { ...(usuario.rol === 'central' && { movil: 'El domiciliario' }), ...(saldoProducto(db, d.id) > 0 && !productoAdelantado(db, d.id) && { emprendimiento: 'El negocio' }) }
  const [receptor, setReceptor] = useState<Receptor>(posterior && usuario.rol === 'central' ? 'movil' : 'emprendimiento')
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
          {posterior && usuario.rol === 'central' ? <Lista etiqueta="Quién lo recibió" valor={receptor} alCambiar={setReceptor} opciones={opciones} /> : <p>Lo recibió: <b className="font-semibold">{usuario.rol === 'central' ? 'el negocio' : 'tu negocio'}</b>.</p>}
          <Texto etiqueta={medio === 'efectivo' ? 'Referencia (opcional)' : 'Referencia'} valor={referencia} alCambiar={setReferencia} required={medio !== 'efectivo'} />
          <Casilla etiqueta="Ya verifiqué que el dinero llegó" valor={confirmado} alCambiar={setConfirmado} />
          {usuario.rol === 'central' && !tienePermiso(usuario, 'caja') && <Nota>El negocio confirma los pagos sin verificar.</Nota>}
        </Fragment>,
      ]} />
    </Dialogo>
  )
}
