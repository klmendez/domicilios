// Todo lo que se puede saber y hacer con un domicilio. Vive en el panel de la mesa de
// operaciones, en la hoja del celular y en su página propia.
import { Check, Copy, ExternalLink, Link2Off, Star, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ESTADOS_CERRADOS, asignacionVigente, cotizacionActual, estadoMovil, nombreEmprendimiento, nombreMovil, saldoCargo, saldoDestinatario, tienePermiso, ubicacionVigente,
} from '../dominio/consultas'
import type { Domicilio } from '../dominio/tipos'
import { conServidor, leerPrueba } from '../datos/servidor'
import { useCuenta } from '../datos/sesion'
import { marcaPunto, useRutasServicios } from '../mapa/servicios'
import { marcaMovil, type Marca } from '../mapa/tipos'
import { DialogoAccion, accionPendiente, type Accion } from './acciones'
import { Boton, BotonIcono, Desplegable, Estado, EstadoDeMovil, Insignia, Nota, Opciones, Telefono, Texto, claseBoton } from './base'
import { MEDIOS, MOTIVOS, PAGADORES, RECEPTORES, fechaHora, hace, pesos } from './formato'
import { ICONO } from './iconos'
import { Progreso, Trayecto } from './Trayecto'

const CONCEPTOS = { producto: 'Producto', domicilio: 'Domicilio', devolucion: 'Devolución', cancelacion: 'Cancelación', comision: 'Comisión', mensualidad: 'Mensualidad' }

/** Marcas y líneas del mapa para un servicio. */
export function useMapaServicio(d: Domicilio | undefined, alternativas = true) {
  const { db, ahora } = useCuenta()
  const a = d && asignacionVigente(db, d.id)
  const movil = a && db.moviles.find((m) => m.id === a.movilId)
  const { rutas, recorridos } = useRutasServicios(d && d.estado !== 'cancelado' ? [{ d, ubicacion: movil?.ubicacion }] : [], alternativas)
  const m = movil && marcaMovil(db, movil, ahora)
  const marcas: Marca[] = d ? [marcaPunto('recogida', 'recogida', d.recogida), marcaPunto('entrega', 'entrega', d.entrega), ...(m ? [m] : [])] : []
  return { marcas, rutas, movil, recorrido: d && recorridos[d.id] }
}

export function Ficha({ d, accionInicial = null, alCerrar, pagina }: { d: Domicilio; accionInicial?: Accion | null; alCerrar?: () => void; pagina?: boolean }) {
  const { db, usuario, ahora } = useCuenta()
  const [accion, setAccion] = useState<Accion | null>(accionInicial)
  const { movil, recorrido } = useMapaServicio(d)
  const esCentral = usuario.rol === 'central'
  const despacho = tienePermiso(usuario, 'despacho')
  const caja = tienePermiso(usuario, 'caja')
  const cerrado = ESTADOS_CERRADOS.includes(d.estado)
  const ultima = db.asignaciones.filter((a) => a.domicilioId === d.id).at(-1)
  const contacto = movil && db.usuarios.find((u) => u.id === movil.id)
  const saldo = saldoDestinatario(db, d.id)
  const principal = !esCentral || despacho ? accionPendiente(d, esCentral ? 'central' : 'emprendimiento', db.ofertas.filter((o) => o.domicilioId === d.id).length) : null
  const puedeCancelar = ['solicitado', 'cotizado', 'aceptado', 'rechazado', ...(esCentral ? ['asignado'] : [])].includes(d.estado) && (!esCentral || despacho)
  const puedeAbonar = !cerrado && d.valorProducto > 0 && (!esCentral || despacho || caja)
  const eventos = db.eventos.filter((x) => x.domicilioId === d.id)
  const novedad = d.novedades.at(-1)
  const prueba = d.prueba ?? d.devolucion?.prueba

  if (accion && !pagina) return <DialogoAccion accion={accion} d={d} alCerrar={() => setAccion(null)} />
  const H = pagina ? 'h1' : 'h2'
  return (
    <article className="@container animate-vista px-4 pb-6 sm:px-5">
      <header className="flex items-start justify-between gap-3 pb-3 pt-3">
        <div className="min-w-0">
          <H className={`flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold tabular-nums ${pagina ? 'text-2xl lg:text-[1.75rem] lg:leading-9' : 'text-lg'}`}>{d.codigo}<Estado de={d.estado} /></H>
          <p className="mt-0.5 text-sm text-suave">{esCentral && `${nombreEmprendimiento(db, d.emprendimientoId)} · `}{d.referencia && `Ref. ${d.referencia} · `}{fechaHora(d.creado)}</p>
        </div>
        {alCerrar && <BotonIcono icono={X} texto="Cerrar el detalle" onClick={alCerrar} className="-mr-2" />}
      </header>

      <Progreso estado={d.estado} />
      <div className="mt-3 grid gap-3 empty:hidden">
        {d.estado === 'novedad' && novedad && <Nota tono="rojo" icono={ICONO.novedades}><b className="font-semibold">{MOTIVOS[novedad.motivo]}.</b> {novedad.detalle}</Nota>}
        {d.estado === 'cancelado' && <Nota tono="gris">La solicitud se canceló.{eventos.at(-1)?.detalle && ` ${eventos.at(-1)!.detalle}`}</Nota>}
        {d.estado === 'entregado' && (saldo > 0
          ? <Nota tono="ambar" icono={ICONO.novedades}>Entregado con una diferencia: faltan <b className="font-semibold">{pesos(saldo)}</b> por recaudar.</Nota>
          : <Nota tono="verde" icono={Check}>Entregado y cobrado por completo.</Nota>)}
      </div>

      <div className="mt-3 flex flex-wrap gap-2 empty:hidden">
        {principal && <Boton className="grow @xl:grow-0 @xl:px-8!" onClick={() => setAccion(principal.accion)}>{principal.texto}</Boton>}
        {despacho && ['cotizado', 'aceptado'].includes(d.estado) && <Boton variante="secundario" onClick={() => setAccion('cotizar')}>Cambiar precio</Boton>}
        {despacho && ['asignado', 'recogido', 'devolucion_en_curso'].includes(d.estado) && <Boton variante="secundario" onClick={() => setAccion('asignar')}>Reasignar</Boton>}
        {(puedeAbonar || (d.estado === 'entregado' && caja && saldo > 0)) && <Boton variante="secundario" onClick={() => setAccion('pago')}>{d.estado === 'entregado' ? 'Registrar pago' : 'Registrar abono'}</Boton>}
        {puedeCancelar && <Boton variante="peligro" onClick={() => setAccion('cancelar')}>Cancelar</Boton>}
      </div>

      <div className="mt-5 grid items-start gap-x-10 gap-y-5 @3xl:grid-cols-2">
        <div className="grid gap-5">
          <Trayecto d={d} entrega={<p className="text-sm text-suave">{d.destinatario.nombre} · <Telefono n={d.destinatario.telefono} />{d.indicaciones && <span className="block">{d.indicaciones}</span>}</p>} />
          <p className="flex items-center gap-2 text-sm text-suave"><ICONO.recorridos size={16} strokeWidth={1.9} aria-hidden />
            {recorrido === 'cargando' ? 'Calculando el recorrido…' : !recorrido || recorrido === 'sin' ? 'Recorrido no disponible ahora' : `${recorrido.km.toLocaleString('es-CO', { maximumFractionDigits: 1 })} km por la vía, unos ${recorrido.minutos} min`}
          </p>
          <div className="flex items-center gap-3 border-y border-borde py-3">
            <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-azul-claro text-azul"><ICONO.moviles size={18} strokeWidth={1.9} /></span>
            {movil && contacto ? (
              <div className="min-w-0 flex-1"><p className="flex flex-wrap items-center gap-2 font-semibold">{nombreMovil(db, movil.id)}<EstadoDeMovil de={estadoMovil(db, movil, ahora)} activos={1} /></p>
                <p className="text-sm text-suave"><Telefono n={contacto.telefono} /> · {movil.ubicacion ? <span className={ubicacionVigente(movil.ubicacion, ahora) ? '' : 'font-medium text-ambar-texto'}>ubicación {hace(movil.ubicacion.capturada, ahora)}{movil.ubicacion.simulada && ' (simulada)'}</span> : 'sin ubicación'}</p></div>
            ) : <p className="text-suave">{ultima ? `Lo llevó ${nombreMovil(db, ultima.movilId)}` : 'Sin móvil asignado'}</p>}
          </div>
        </div>
        <Cobro d={d} saldo={saldo} />
        <div>
          <Desplegable titulo="Historial" abierto={pagina}>
            <ol className="ml-1 border-l-2 border-borde">
              {[...eventos].reverse().map((x, i) => (
                <li key={x.id} className={`relative pb-4 pl-4 text-sm before:absolute before:-left-[5px] before:top-1.5 before:size-2 before:rounded-full before:ring-2 before:ring-white last:pb-0 ${i ? 'before:bg-control' : 'before:bg-vivo'}`}>
                  <p className="font-medium">{x.titulo}{x.inconsistencia && <> <Insignia tono="ambar" icono={ICONO.novedades}>Revisar</Insignia></>}</p>
                  {x.detalle && <p>{x.detalle}</p>}
                  <p className="text-suave">{fechaHora(x.fecha)} · {x.actor}{x.capturado && ` · guardado sin conexión a las ${fechaHora(x.capturado)}`}</p>
                </li>
              ))}
            </ol>
          </Desplegable>
        </div>
        <div>
          {d.seguimiento && <Desplegable titulo="Enlace para el destinatario" abierto={pagina && !cerrado}><Enlace d={d} cerrado={cerrado} editable={!esCentral || despacho} /></Desplegable>}
          {prueba && <Desplegable titulo="Prueba de entrega"><VerPrueba prueba={prueba} domicilioId={d.id} /></Desplegable>}
          {d.estado === 'entregado' && (usuario.rol === 'emprendimiento' || d.valoracion) && <Desplegable titulo={d.valoracion ? `Calificación: ${d.valoracion.estrellas} de 5` : 'Califica el servicio'} abierto={pagina && !d.valoracion}><Calificacion d={d} /></Desplegable>}
        </div>
      </div>
      {accion && <DialogoAccion accion={accion} d={d} alCerrar={() => setAccion(null)} />}
    </article>
  )
}

function Cobro({ d, saldo }: { d: Domicilio; saldo: number }) {
  const { db, usuario, hacer } = useCuenta()
  const cargos = db.cargos.filter((c) => c.domicilioId === d.id && !c.anulado)
  const pagos = db.pagos.filter((p) => p.domicilioId === d.id)
  const cotizacion = cotizacionActual(d)
  const puedeRevisar = (tipo: string) => tienePermiso(usuario, 'caja') || (usuario.rol === 'emprendimiento' && tipo === 'abono')
  const fila = 'flex justify-between gap-4 py-2 text-sm'
  return (
    <section aria-label="Cobro">
      <p className="text-sm text-suave">Saldo por cobrar al destinatario</p>
      <p className={`importe text-[1.75rem] leading-9 ${saldo > 0 ? 'text-naranja-texto' : ''}`}>{pesos(saldo)}</p>
      <ul className="mt-1 divide-y divide-borde">
        {cargos.map((c) => (
          <li key={c.id} className={fila}>
            <span>{CONCEPTOS[c.concepto]}<span className="text-suave"> · paga {c.deudor}</span></span>
            <span className="text-right tabular-nums"><span className="font-semibold">{pesos(c.importe)}</span>{c.deudor === 'destinatario' && saldoCargo(db, c) !== c.importe && <span className="block text-suave">faltan {pesos(saldoCargo(db, c))}</span>}</span>
          </li>
        ))}
        {!cargos.some((c) => c.concepto === 'domicilio') && !ESTADOS_CERRADOS.includes(d.estado) && (
          <li className={`${fila} text-suave`}><span>Domicilio · paga: {PAGADORES[d.quienPaga].toLowerCase()}</span><span>{cotizacion ? `${pesos(cotizacion.importe)} por aceptar` : 'por cotizar'}</span></li>
        )}
        {pagos.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <span><span className={`font-semibold tabular-nums ${p.estado === 'verificado' ? 'text-verde-texto' : ''}`}>{p.estado === 'verificado' && '− '}{pesos(p.importe)}</span> · {MEDIOS[p.medio]} {p.referencia}<span className="block text-suave">Lo recibió: {RECEPTORES[p.receptor].toLowerCase()} · {fechaHora(p.fecha)}</span></span>
            {p.estado === 'informado' && puedeRevisar(p.tipo) ? (
              <span className="flex gap-2">
                <Boton variante="accion" onClick={() => hacer('revisarPago', { pagoId: p.id, verificar: true }, 'Pago verificado.')}>Verificar</Boton>
                <Boton variante="peligro" onClick={() => hacer('revisarPago', { pagoId: p.id, verificar: false }, 'Pago rechazado.')}>Rechazar</Boton>
              </span>
            ) : <Insignia tono={p.estado === 'verificado' ? 'verde' : p.estado === 'informado' ? 'ambar' : 'rojo'}>{{ informado: 'Por verificar', verificado: 'Verificado', rechazado: 'Rechazado' }[p.estado]}</Insignia>}
          </li>
        ))}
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
      <p className="mt-2 text-sm text-suave">Vence {fechaHora(s.vence)}.{!conServidor && ' En esta demo solo abre en este navegador.'}</p>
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
      <Opciones etiqueta="Puntaje" columnas valor={estrellas} alCambiar={setEstrellas} opciones={['1', '2', '3', '4', '5'].map((v) => ({ v, t: v, icono: Star }))} />
      <Texto etiqueta="Comentario (opcional)" valor={comentario} alCambiar={setComentario} />
      <Boton variante="secundario" onClick={() => hacer('calificar', { domicilioId: d.id, estrellas: Number(estrellas), comentario }, 'Calificación guardada.')}>{d.valoracion ? 'Actualizar' : 'Guardar calificación'}</Boton>
    </div>
  )
}
