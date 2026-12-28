// Todo lo que se puede saber y hacer con un domicilio: panel en computador, pantallas en el celular.
import { Check, Copy, ExternalLink, Link2, Link2Off, Mic, Phone, ShieldCheck, Star, X, type LucideIcon } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import {
  ESTADOS_CERRADOS, asignacionVigente, compraPorRegistrar, cotizacionActual, delEnvio, esInvitado, estadoMovil, faltante, nombreMovil, notasDeVoz, porDecidirJuntas, porRendirDe, productoAdelantado, quienPide, saldoCargo, saldoDestinatario, saldoProducto, sinDestino, tienePermiso, ubicacionVigente,
} from '../dominio/consultas'
import type { Domicilio } from '../dominio/tipos'
import { conServidor, leerPrueba } from '../datos/servidor'
import { useCuenta } from '../datos/sesion'
import { marcaPunto, useRutasServicios } from '../mapa/servicios'
import { marcaMovil, type Marca } from '../mapa/tipos'
import { DialogoAccion, accionPendiente, type Accion } from './acciones'
import { Boton, BotonIcono, Datos, Estado, EstadoDeMovil, EstadoSolicitud, Insignia, Nota, Opciones, TONO_ESTADO, Telefono, Texto, claseBoton } from './base'
import { ESTADOS, MEDIOS, MOTIVOS, RECEPTORES, SERVICIOS, entreTarifas, fechaHora, hace, pagador, pesos } from './formato'
import { ICONO, ICONO_ESTADO } from './iconos'
import { FilaNota } from './notas'
import { Fila, Paginas } from './pantalla'
import { Progreso, Trayecto } from './Trayecto'

const CONCEPTOS = { producto: 'Producto', domicilio: 'Domicilio', devolucion: 'Devolución', cancelacion: 'Cancelación' }

/** Marcas y líneas del mapa para un servicio. */
export function useMapaServicio(d: Domicilio | undefined, alternativas = true) {
  const { db, ahora } = useCuenta()
  const a = d && asignacionVigente(db, d.id)
  const movil = a && db.moviles.find((m) => m.id === a.movilId)
  const { rutas, recorridos } = useRutasServicios(d && d.estado !== 'cancelado' ? [{ d, ubicacion: ubicacionVigente(movil?.ubicacion, ahora) ? movil?.ubicacion : undefined }] : [], alternativas)
  const m = movil && marcaMovil(db, movil, ahora)
  const marcas: Marca[] = d ? [marcaPunto('recogida', 'recogida', d.recogida), ...(sinDestino(d) ? [] : [marcaPunto('entrega', 'entrega', d.entrega)]), ...(m ? [m] : [])] : []
  return { marcas, rutas, movil, recorrido: d && recorridos[d.id] }
}

export interface SeccionFicha { id: string; texto: string; icono: LucideIcon; resumen?: string; elemento: ReactNode }
/** Todo lo que se puede consultar de un domicilio, en partes: pantallas en el celular y pestañas en computador. */
export function useSecciones(d: Domicilio): SeccionFicha[] {
  const { db, usuario } = useCuenta()
  const cerrado = ESTADOS_CERRADOS.includes(d.estado)
  const editable = usuario.rol !== 'central' || tienePermiso(usuario, 'despacho')
  const prueba = d.prueba ?? d.devolucion?.prueba
  const eventos = db.eventos.filter((x) => x.domicilioId === d.id)
  const envio = delEnvio(db, d)
  const notas = usuario.rol === 'central' ? notasDeVoz(db, usuario, d.id) : []
  const r: (SeccionFicha | false | undefined)[] = [
    { id: 'datos', texto: 'Datos', icono: ICONO.ubicacion, resumen: d.producto, elemento: <DatosDomicilio d={d} /> },
    envio.length > 1 && { id: 'entregas', texto: 'Entregas', icono: ICONO.recorridos, resumen: `${envio.length} con la misma recogida`, elemento: <Entregas d={d} /> },
    { id: 'cobro', texto: 'Cobro', icono: ICONO.recaudos, resumen: `Por cobrar ${pesos(saldoDestinatario(db, d.id))}`, elemento: <Cobro d={d} saldo={saldoDestinatario(db, d.id)} /> },
    notas.length > 0 && { id: 'notas', texto: 'Notas de voz', icono: Mic, resumen: String(notas.length), elemento: <Paginas items={notas} alto={4.25} etiqueta="Notas de voz" vacio="" llave={(n) => n.id}>{(n) => <FilaNota nota={n} />}</Paginas> },
    { id: 'historial', texto: 'Historial', icono: ICONO.auditoria, resumen: eventos.at(-1)?.titulo, elemento: <Historial d={d} /> },
    !!d.seguimiento && { id: 'enlace', texto: 'Enlace', icono: Link2, resumen: 'Para que el cliente siga su pedido', elemento: <Enlace d={d} cerrado={cerrado} editable={editable} /> },
    !!prueba && { id: 'prueba', texto: 'Prueba', icono: ShieldCheck, resumen: { codigo: 'Código verificado', foto: 'Foto de la entrega', firma: 'Firma de quien recibió' }[prueba.tipo], elemento: <VerPrueba prueba={prueba} domicilioId={d.id} /> },
    d.estado === 'entregado' && (usuario.rol === 'emprendimiento' || !!d.valoracion) && { id: 'calificar', texto: d.valoracion ? 'Calificación' : 'Calificar', icono: Star, resumen: d.valoracion ? `${d.valoracion.estrellas} de 5` : '¿Cómo estuvo el servicio?', elemento: <Calificacion d={d} /> },
  ]
  return r.filter((x): x is SeccionFicha => !!x)
}
/** Lo que se puede hacer con el domicilio, según quién mira. La primera es la que se espera. */
export function useAccionesDomicilio(d: Domicilio): { accion: Accion; texto: string; clase: 'principal' | 'otra' | 'peligro' }[] {
  const { db, usuario, ahora } = useCuenta()
  const esCentral = usuario.rol === 'central'
  const despacho = tienePermiso(usuario, 'despacho'), caja = tienePermiso(usuario, 'caja')
  const cerrado = ESTADOS_CERRADOS.includes(d.estado)
  const principal = !esCentral || despacho ? accionPendiente(d, esCentral ? 'central' : 'emprendimiento', db.ofertas.filter((o) => o.domicilioId === d.id).length, ahora) : null
  const puedeCancelar = ['solicitado', 'cotizado', 'aceptado', 'rechazado', ...(esCentral ? ['asignado'] : [])].includes(d.estado) && (!esCentral || despacho)
  const puedeAbonar = !cerrado && !d.tipo && d.valorProducto > 0 && !productoAdelantado(db, d.id) && (!esCentral || despacho || caja)
  return [
    ...(principal ? [{ ...principal, clase: 'principal' as const }] : []),
    ...(despacho && !sinDestino(d) && principal?.accion !== 'cotizar' && ['cotizado', 'aceptado'].includes(d.estado) ? [{ accion: 'cotizar' as const, texto: 'Cambiar precio', clase: 'otra' as const }] : []),
    ...(despacho && ['asignado', 'recogido', 'devolucion_en_curso'].includes(d.estado) ? [{ accion: 'asignar' as const, texto: 'Reasignar', clase: 'otra' as const }] : []),
    ...(puedeAbonar || (d.estado === 'entregado' && (caja ? saldoDestinatario(db, d.id) > 0 : !esCentral && saldoProducto(db, d.id) > 0 && !productoAdelantado(db, d.id))) ? [{ accion: 'pago' as const, texto: d.estado === 'entregado' ? 'Registrar pago' : 'Registrar abono', clase: 'otra' as const }] : []),
    ...(puedeCancelar ? [{ accion: 'cancelar' as const, texto: 'Cancelar', clase: 'peligro' as const }] : []),
  ]
}
export function OpcionCotizacion({ activa, cambiar, mixto }: { activa: boolean; cambiar: () => unknown; mixto: boolean }) {
  return <div className="grid gap-2 rounded-2xl border border-borde bg-white p-3">
    <Boton variante={activa ? 'accion' : 'primario'} aria-pressed={activa} className="min-w-0 whitespace-normal! py-2" onClick={cambiar}>
      {activa ? 'Aceptación automática activada' : 'Aceptar cotización de forma automática'}
    </Boton>
    <p className="text-sm text-suave">Autorizas el primer precio que envíe la central para este pedido. Los móviles podrán postularse enseguida.{mixto && ' Si comparten el pago, cada parte paga la mitad y quien recibe cubre el peso sobrante.'}{activa && ' Toca de nuevo para desactivarla.'}</p>
  </div>
}

/** Avisos del estado: problema, cancelación o diferencia de dinero. */
/** La última nota de voz del móvil, para oírla sin buscarla. */
export function UltimaNota({ d }: { d: Domicilio }) {
  const { db, usuario } = useCuenta()
  const nota = usuario.rol === 'central' && !ESTADOS_CERRADOS.includes(d.estado) && notasDeVoz(db, usuario, d.id)[0]
  return nota ? <div className="lista"><FilaNota key={nota.id} nota={nota} /></div> : null
}
export function NotaEstado({ d }: { d: Domicilio }) {
  const { db, usuario, ahora, hacer } = useCuenta()
  const saldo = saldoDestinatario(db, d.id), falta = faltante(db, d.id), novedad = d.novedades.at(-1)
  if (usuario.rol === 'emprendimiento' && d.estado === 'solicitado') return <OpcionCotizacion activa={!!d.aceptarPrimeraCotizacion}
    mixto={porDecidirJuntas(db, d).some((x) => x.quienPaga === 'mixto')} cambiar={() => hacer('preferenciaCotizacion', { domicilioId: d.id, activar: !d.aceptarPrimeraCotizacion })} />
  if (usuario.rol === 'central' && d.estado === 'cotizado') {
    const cotizacion = cotizacionActual(d)
    if (cotizacion) return cotizacion.vence < ahora
      ? <Nota tono="azul"><b>Cotización vencida.</b> Venció {hace(cotizacion.vence, ahora)}. Envía una nueva cotización.</Nota>
      : <Nota tono="morado"><b>Esperando respuesta {esInvitado(db, d.emprendimientoId) ? 'del invitado' : 'del negocio'}.</b> Vence {fechaHora(cotizacion.vence)}.</Nota>
  }
  if (sinDestino(d) && (d.estado === 'aceptado' || d.estado === 'asignado')) return <Nota>{d.estado === 'aceptado' ? 'Los domiciliarios ya pueden ofrecerse. ' : ''}La entrega la anota el domiciliario al recoger. El domicilio cuesta {entreTarifas(db)}, según la zona.</Nota>
  if (d.estado === 'novedad' && novedad) return <Nota tono="rojo" icono={ICONO.novedades}><b className="font-semibold">{MOTIVOS[novedad.motivo]}.</b> {novedad.detalle}</Nota>
  if (d.estado === 'cancelado') return <Nota tono="gris">La solicitud se canceló. {db.eventos.filter((x) => x.domicilioId === d.id).at(-1)?.detalle}</Nota>
  if (d.estado === 'entregado') return falta > 0
    ? <Nota tono="ambar" icono={ICONO.novedades}>Entregado con una diferencia: faltan <b className="font-semibold">{pesos(falta)}</b> por recaudar.</Nota>
    : saldo > 0 ? <Nota tono="ambar">Entregado. {usuario.rol === 'emprendimiento' ? 'Confirma en Cobro si te llegaron' : 'El negocio debe confirmar que le llegaron'} <b className="font-semibold">{pesos(saldo)}</b>.</Nota>
    : <Nota tono="verde" icono={Check}>Entregado y cobrado por completo.</Nota>
  return null
}
export function LineaMovil({ d }: { d: Domicilio }) {
  const { db, ahora } = useCuenta()
  const { movil } = useMapaServicio(d)
  const contacto = movil && db.usuarios.find((u) => u.id === movil.id)
  const ultima = db.asignaciones.filter((a) => a.domicilioId === d.id).at(-1)
  return (
    <div className="flex min-h-14 items-center gap-3">
      <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-azul-claro text-azul"><ICONO.moviles size={20} strokeWidth={1.8} /></span>
      {movil && contacto ? <>
        <div className="min-w-0 flex-1"><p className="flex items-center gap-2 font-semibold"><span className="truncate">{nombreMovil(db, movil.id)}</span><EstadoDeMovil de={estadoMovil(db, movil, ahora)} activos={1} /></p>
          <p className={`truncate text-sm ${movil.ubicacion && !ubicacionVigente(movil.ubicacion, ahora) ? 'font-medium text-ambar-texto' : 'text-suave'}`}>{movil.ubicacion ? `Ubicación ${hace(movil.ubicacion.capturada, ahora)}${movil.ubicacion.simulada ? ' (simulada)' : ''} · ±${Math.round(movil.ubicacion.precision)} m` : 'Sin ubicación'}</p></div>
        <a href={`tel:${contacto.telefono.replace(/\s/g, '')}`} aria-label={`Llamar a ${nombreMovil(db, movil.id)}`} className="grid size-11 shrink-0 place-items-center rounded-full bg-azul-claro text-azul"><Phone size={19} strokeWidth={2} aria-hidden /></a>
      </> : <p className="text-suave">{ultima ? `Lo llevó ${nombreMovil(db, ultima.movilId)}` : 'Sin móvil asignado'}</p>}
    </div>
  )
}

/** Panel de la mesa de operaciones y del detalle en computador. */
export function Ficha({ d, accionInicial = null, alCerrar, pagina }: { d: Domicilio; accionInicial?: Accion | null; alCerrar?: () => void; pagina?: boolean }) {
  const { db, usuario, ahora } = useCuenta()
  const [accion, setAccion] = useState<Accion | null>(accionInicial)
  const secciones = useSecciones(d)
  const acciones = useAccionesDomicilio(d)
  const [ver, setVer] = useState('datos')
  const actual = secciones.find((s) => s.id === ver) ?? secciones[0]
  const estado = usuario.rol === 'central' ? <EstadoSolicitud d={d} ahora={ahora} /> : <Estado de={d.estado} />
  if (accion && !pagina) return <DialogoAccion accion={accion} d={d} alCerrar={() => setAccion(null)} />
  return (
    <article className="flex h-full animate-vista flex-col px-5 *:shrink-0">
      <header className="flex items-start justify-between gap-3 pb-3 pt-4">
        <div className="min-w-0">
          {pagina ? estado : <h2 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-lg font-bold tabular-nums tracking-tight">{d.codigo}{estado}</h2>}
          <p className="mt-0.5 text-sm text-suave">{usuario.rol === 'central' && `${quienPide(db, d.emprendimientoId)} · `}{d.referencia && `Ref. ${d.referencia} · `}{fechaHora(d.creado)}</p>
        </div>
        {alCerrar && <BotonIcono icono={X} texto="Cerrar el detalle" onClick={alCerrar} className="-mr-2" />}
      </header>
      <Progreso estado={d.estado} />
      <div className="mt-3 grid gap-3 empty:hidden"><NotaEstado d={d} /><UltimaNota d={d} /></div>
      <div className="mt-3 flex flex-wrap gap-2 empty:hidden">
        {acciones.map((a) => <Boton key={a.accion} variante={a.clase === 'principal' ? 'primario' : a.clase === 'peligro' ? 'peligro' : 'secundario'} className={a.clase === 'principal' ? 'grow' : ''} onClick={() => setAccion(a.accion)}>{a.texto}</Boton>)}
      </div>
      <div role="tablist" aria-label="Partes del domicilio" className="mt-3 flex flex-wrap gap-x-4 border-b border-borde">
        {secciones.map((s) => <button key={s.id} type="button" role="tab" aria-selected={s === actual} onClick={() => setVer(s.id)} className={`-mb-px min-h-10 border-b-2 text-sm font-semibold transition-colors ${s === actual ? 'border-azul text-azul' : 'border-transparent text-suave hover:text-tinta'}`}>{s.texto}</button>)}
      </div>
      <div role="tabpanel" aria-label={actual.texto} className="min-h-0 shrink! grow basis-0 overflow-y-auto py-4"><div key={actual.id} className="flex h-full animate-vista flex-col gap-4 *:shrink-0">{actual.elemento}</div></div>
      {accion && <DialogoAccion accion={accion} d={d} alCerrar={() => setAccion(null)} />}
    </article>
  )
}

/** Las entregas que salieron de la misma recogida, cada una con su estado y su cobro. */
function Entregas({ d }: { d: Domicilio }) {
  const { db } = useCuenta()
  return (
    <Paginas items={delEnvio(db, d)} etiqueta="Entregas del envío" llave={(x) => x.id}>
      {(x) => <Fila a={x.id === d.id ? undefined : `/domicilio/${x.id}`} elegida={x.id === d.id} icono={ICONO_ESTADO[x.estado]} tono={TONO_ESTADO[x.estado]} titulo={`${x.codigo} · ${x.destinatario.nombre}`} detalle={`${ESTADOS[x.estado]} · ${x.entrega.direccion}`} />}
    </Paginas>
  )
}
function DatosDomicilio({ d }: { d: Domicilio }) {
  const { db, usuario } = useCuenta()
  const { recorrido } = useMapaServicio(d)
  return (
    <>
      <div className="superficie grid gap-2.5"><Trayecto d={d} entrega={<p className="text-sm text-suave">{d.destinatario.nombre}{d.destinatario.telefono && <> · <Telefono n={d.destinatario.telefono} /></>}{d.indicaciones && <span className="block">{d.indicaciones}</span>}</p>} />
      {!sinDestino(d) && <p className="flex items-center gap-2 text-sm text-suave"><ICONO.recorridos size={16} strokeWidth={1.9} aria-hidden />
        {recorrido === 'cargando' ? 'Calculando el recorrido…' : !recorrido || recorrido === 'sin' ? 'Recorrido no disponible ahora' : `${recorrido.km.toLocaleString('es-CO', { maximumFractionDigits: 1 })} km por la vía, unos ${recorrido.minutos} min`}
      </p>}</div>
      <Datos filas={[...(d.tipo ? [['Servicio', SERVICIOS[d.tipo]] as [string, string]] : []), [d.tipo === 'vuelta' ? 'Encargo' : 'Producto', d.producto], ...(compraPorRegistrar(db, d) ? [['Máximo para la compra', pesos(d.valorProducto)] as [string, string]] : []), ...(d.referencia ? [['Referencia', d.referencia] as [string, string]] : []), ['Domicilio', `Lo paga: ${pagador(db, d, usuario)}`]]} />
      <div className="superficie py-1.5!"><LineaMovil d={d} /></div>
    </>
  )
}
function Historial({ d }: { d: Domicilio }) {
  const { db } = useCuenta()
  const eventos = db.eventos.filter((x) => x.domicilioId === d.id).reverse()
  return (
    <Paginas items={eventos} alto={5} etiqueta="Historial" vacio="Sin movimientos." llave={(x) => x.id}>
      {(x) => (
        <div className="flex items-start gap-3 py-2.5 text-sm">
          <span aria-hidden className={`mt-1.5 size-2.5 shrink-0 rounded-full ${x === eventos[0] ? 'bg-vivo' : 'bg-control'}`} />
          <div className="min-w-0"><p className="truncate font-semibold">{x.titulo}{x.inconsistencia && <> <Insignia tono="ambar" icono={ICONO.novedades}>Revisar</Insignia></>}</p>
            <p className="truncate" title={x.detalle}>{x.detalle || x.actor}</p>
            <p className="truncate text-suave">{fechaHora(x.fecha)}{x.detalle && ` · ${x.actor}`}{x.capturado && ` · guardado sin conexión ${fechaHora(x.capturado)}`}</p></div>
        </div>
      )}
    </Paginas>
  )
}

function Cobro({ d, saldo }: { d: Domicilio; saldo: number }) {
  const { db, usuario, hacer } = useCuenta()
  const cargos = db.cargos.filter((c) => c.domicilioId === d.id && !c.anulado)
  const pagos = db.pagos.filter((p) => p.domicilioId === d.id)
  const cotizacion = cotizacionActual(d)
  // Cada quien confirma lo que le llega a él.
  const mio = usuario.rol === 'emprendimiento'
  const puedeRevisar = (receptor: string) => tienePermiso(usuario, 'caja') || (mio && receptor === 'emprendimiento')
  const rendiciones = db.rendiciones.filter((r) => r.domicilioId === d.id), enManos = porRendirDe(db, d)
  const fila = 'flex justify-between gap-4 py-2 text-sm'
  const invitado = esInvitado(db, d.emprendimientoId)
  return (
    <section aria-label="Cobro" className="superficie">
      <p className="text-sm text-suave">Saldo por cobrar al destinatario</p>
      <p className={`importe text-[1.75rem] leading-9 ${saldo > 0 ? 'text-naranja-texto' : ''}`}>{pesos(saldo)}</p>
      <ul className="mt-1 divide-y divide-borde">
        {cargos.map((c) => (
          <li key={c.id} className={fila}>
            <span>{CONCEPTOS[c.concepto]}<span className="text-suave"> · paga {c.deudor === 'destinatario' ? 'el destinatario' : mio ? 'tú' : invitado ? 'el invitado' : 'el negocio'}</span></span>
            <span className="text-right tabular-nums"><span className="font-semibold">{pesos(c.importe)}</span>{c.deudor === 'destinatario' && saldoCargo(db, c) !== c.importe && <span className="block text-suave">faltan {pesos(saldoCargo(db, c))}</span>}</span>
          </li>
        ))}
        {!cargos.some((c) => c.concepto === 'domicilio') && !ESTADOS_CERRADOS.includes(d.estado) && (
          <li className={`${fila} text-suave`}><span>Domicilio · paga: {pagador(db, d, usuario)}</span><span>{cotizacion ? `${pesos(cotizacion.importe)} por aceptar` : sinDestino(d) ? 'según la zona' : 'por cotizar'}</span></li>
        )}
        {compraPorRegistrar(db, d) && !ESTADOS_CERRADOS.includes(d.estado) && <li className={`${fila} text-suave`}><span>Compra · lo que cueste</span><span>hasta {pesos(d.valorProducto)}</span></li>}
        {pagos.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <span><span className={`font-semibold tabular-nums ${p.estado === 'verificado' ? 'text-verde-texto' : ''}`}>{p.estado === 'verificado' && '− '}{pesos(p.importe)}</span> · {MEDIOS[p.medio]} {p.referencia}<span className="block text-suave">Lo recibió: {mio && p.receptor === 'emprendimiento' ? 'tú' : RECEPTORES[p.receptor].toLowerCase()} · {fechaHora(p.fecha)}</span></span>
            {p.estado === 'informado' && puedeRevisar(p.receptor) ? (
              <span className="flex gap-2">
                <Boton variante="accion" onClick={() => hacer('revisarPago', { pagoId: p.id, verificar: true }, 'Pago verificado.')}>Verificar</Boton>
                <Boton variante="peligro" onClick={() => hacer('revisarPago', { pagoId: p.id, verificar: false }, 'Pago rechazado.')}>Rechazar</Boton>
              </span>
            ) : <Insignia tono={p.estado === 'verificado' ? 'verde' : p.estado === 'informado' ? 'ambar' : 'rojo'}>{{ informado: 'Por verificar', verificado: 'Verificado', rechazado: 'Rechazado' }[p.estado]}</Insignia>}
          </li>
        ))}
        {rendiciones.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <span><span className="font-semibold tabular-nums">{pesos(r.importe)}</span> · del domiciliario {mio ? 'a ti' : 'al negocio'}<span className="block text-suave">{r.momento === 'recoger' ? 'Pagó el producto al recoger' : 'Lo cobró al entregar'} · {fechaHora(r.fecha)}</span></span>
            {r.estado === 'informada' && mio ? (
              <span className="flex gap-2">
                <Boton variante="accion" onClick={() => hacer('revisarRendicion', { rendicionIds: [r.id], confirmar: true }, 'Confirmado.')}>Me llegó</Boton>
                <Boton variante="peligro" onClick={() => hacer('revisarRendicion', { rendicionIds: [r.id], confirmar: false }, 'La central se enteró de que no te llegó.')}>No</Boton>
              </span>
            ) : <Insignia tono={({ informada: 'ambar', confirmada: 'verde', rechazada: 'rojo', devuelta: 'gris' } as const)[r.estado]}>{{ informada: 'Por confirmar', confirmada: 'Recibido', rechazada: 'No recibido', devuelta: 'Devuelto' }[r.estado]}</Insignia>}
          </li>
        ))}
        {enManos > 0 && <li className={fila}><span>Lo tiene el domiciliario<span className="block text-suave">Debe entregarlo {mio ? 'a ti' : 'al negocio'}</span></span><span className="font-semibold tabular-nums text-naranja-texto">{pesos(enManos)}</span></li>}
      </ul>
    </section>
  )
}

function Enlace({ d, cerrado, editable }: { d: Domicilio; cerrado: boolean; editable: boolean }) {
  const { hacer, ahora } = useCuenta()
  const [copiado, setCopiado] = useState(false)
  const s = d.seguimiento!
  const activo = !s.revocado && s.vence > ahora
  const url = `${location.href.split('#')[0]}#/seguimiento/${s.token}`
  if (!activo)
    return <><p className="text-sm">El enlace {s.revocado ? 'fue revocado' : 'venció'}.</p>{!cerrado && editable && <Boton variante="secundario" className="mt-3" onClick={() => hacer('renovarEnlace', { domicilioId: d.id }, 'Enlace nuevo listo.')}>Crear uno nuevo</Boton>}</>
  return (
    <>
      <p data-enlace className="break-all rounded-sm bg-fondo p-2 text-sm">{url}</p>
      <p className="mt-2 text-sm text-suave">{!conServidor && 'En esta demo solo abre en este navegador. '}Vence {fechaHora(s.vence)}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Boton variante="secundario" icono={copiado ? Check : Copy} onClick={async () => { await navigator.clipboard.writeText(url); setCopiado(true); setTimeout(() => setCopiado(false), 2500) }}>{copiado ? 'Copiado' : 'Copiar'}</Boton>
        <Link to={`/seguimiento/${s.token}`} target="_blank" className={claseBoton('secundario')}><ExternalLink size={18} strokeWidth={1.9} aria-hidden />Abrir</Link>
        {editable && <Boton variante="peligro" icono={Link2Off} onClick={() => hacer('revocarEnlace', { domicilioId: d.id }, 'Enlace revocado.')}>Revocar</Boton>}
      </div>
    </>
  )
}

function VerPrueba({ prueba, domicilioId }: { prueba: NonNullable<Domicilio['prueba']>; domicilioId: string }) {
  // Con servidor la imagen se pide solo al mirarla.
  const remota = conServidor && prueba.tipo !== 'codigo'
  const [traida, setTraida] = useState<string | null>()
  useEffect(() => { if (remota) leerPrueba(domicilioId).then((p) => setTraida(p?.valor ?? null), () => setTraida(null)) }, [remota, domicilioId])
  if (remota && traida === undefined) return <div role="status" className="h-40 animate-brillo rounded-md bg-borde"><span className="sr-only">Cargando la prueba</span></div>
  if (remota && traida === null) return <p className="text-sm text-suave">No se pudo cargar la imagen. Cierra y abre este detalle para reintentar.</p>
  const valor = traida ?? prueba.valor
  if (prueba.tipo === 'codigo') return <p className="text-sm">Código del destinatario verificado.</p>
  // Las pruebas de los datos de ejemplo son imágenes de un píxel.
  if (valor.length < 200) return <p className="text-sm text-suave">Imagen ficticia de ejemplo.</p>
  return <img src={valor} alt={prueba.tipo === 'firma' ? 'Firma de quien recibió' : 'Foto de la entrega'} className="max-h-72 rounded-md ring-1 ring-borde" />
}

function Calificacion({ d }: { d: Domicilio }) {
  const { usuario, hacer } = useCuenta()
  const [estrellas, setEstrellas] = useState(String(d.valoracion?.estrellas ?? 5))
  const [comentario, setComentario] = useState(d.valoracion?.comentario ?? '')
  if (usuario.rol !== 'emprendimiento') return <p className="text-sm">{d.valoracion!.comentario || 'Sin comentario.'}</p>
  return (
    <div className="grid gap-4">
      <Opciones etiqueta="Puntaje" fila valor={estrellas} alCambiar={setEstrellas} opciones={['1', '2', '3', '4', '5'].map((v) => ({ v, t: v, icono: Star }))} />
      <Texto etiqueta="Comentario (opcional)" valor={comentario} alCambiar={setComentario} />
      <Boton variante="secundario" onClick={() => hacer('calificar', { domicilioId: d.id, estrellas: Number(estrellas), comentario }, 'Calificación guardada.')}>{d.valoracion ? 'Actualizar' : 'Guardar calificación'}</Boton>
    </div>
  )
}
