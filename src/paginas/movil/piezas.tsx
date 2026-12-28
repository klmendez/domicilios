import { MapPinned, Navigation, Route, Satellite, TriangleAlert } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { cobroAlRecoger, compraPorRegistrar, distanciaKm, saldoDestinatario, sinDestino, tieneAcceso, ubicacionVigente, type Parada } from '../../dominio/consultas'
import { conServidor } from '../../datos/servidor'
import { useCuenta } from '../../datos/sesion'
import { Boton, Interruptor, Nota, Opciones, claseBoton } from '../../ui/base'
import { hace, pesos, tramo } from '../../ui/formato'
import { Llamado } from '../../ui/pantalla'
import { tareaDe, VERBO } from '../../mapa/servicios'
import { Pedido, coloresPedidos } from '../../ui/pedido'
import { useGps } from './gps'

export { VERBO }
/** Qué se hace en una parada, con el color de cada pedido. */
export function Tareas({ sitio }: { sitio: Parada[] }) {
  const { db, usuario } = useCuenta()
  const colores = coloresPedidos(db, usuario.id)
  return <span className="flex min-w-0 flex-wrap items-center gap-1">{sitio.map((p) => <Pedido key={p.id} codigo={tareaDe(p)} color={colores[p.domicilio.id]} />)}</span>
}
export const comoLlegar = (p: { lat: number; lng: number }) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`

/** Con servidor, la posición inventada solo existe mientras se desarrolla: nunca en la versión publicada. */
const conSimulador = !conServidor || import.meta.env.DEV

export function ControlGps() {
  const { db, usuario, ahora } = useCuenta()
  const { modo, setModo, actualizar, error, permitido } = useGps()
  const u = db.moviles.find((x) => x.id === usuario.id)!.ubicacion
  return (
    <div className="grid gap-3">
      <p className="flex items-center gap-2 font-semibold"><Satellite size={20} className="text-azul" />{permitido ? 'Ubicación compartida automáticamente' : 'Ubicación en pausa'}</p>
      <p className="text-sm text-suave">Al estar disponible o en servicio, compartes tu ubicación con la central mientras DOMI está abierta.</p>
      {conSimulador && permitido && <Opciones etiqueta="Fuente de ubicación" valor={modo} alCambiar={setModo} opciones={[
        { v: 'real', t: 'GPS del celular', detalle: 'Solo con la aplicación abierta en pantalla', icono: Satellite },
        ...(conSimulador ? [{ v: 'simulado' as const, t: 'Recorrido simulado', detalle: 'Para pruebas', icono: Route }] : []),
      ]} />}
      {permitido && <Boton variante="secundario" onClick={actualizar}>Actualizar ubicación</Boton>}
      {error && <Nota tono="rojo">{error}</Nota>}
      <p className={`text-sm ${u && !ubicacionVigente(u, ahora) ? 'font-medium text-ambar-texto' : 'text-suave'}`}>{u ? `Última ubicación ${hace(u.capturada, ahora)}, precisión de ${u.precision} m${u.simulada ? ' (simulada)' : ''}.` : 'Aún no compartes tu ubicación.'}</p>
    </div>
  )
}

/** Disponible o no, con un toque. */
export function Disponibilidad({ enInicio = false }: { enInicio?: boolean }) {
  const { db, usuario, ahora } = useCuenta()
  const m = db.moviles.find((x) => x.id === usuario.id)!
  const acceso = tieneAcceso(db, m.id, ahora), activo = m.disponible && acceso
  const estado = activo ? 'Estás disponible' : 'No disponible'
  if (enInicio) return (
    <div className="jornada-movil flex min-h-11 shrink-0 items-center justify-between gap-2">
      <h1 className="text-xl font-bold tracking-tight text-noche lg:text-2xl">Móvil {m.codigo}</h1>
      <div className="flex items-center gap-3">
        <span aria-live="polite" className={`flex items-center gap-1.5 text-sm font-semibold ${activo ? 'text-verde-texto' : 'text-suave'}`}>
          <span aria-hidden className={`size-2 rounded-full ${activo ? 'bg-verde' : 'bg-control'}`} />
          {estado}
        </span>
        <InterruptorDisponible sinAviso />
      </div>
    </div>
  )
  return (
    <div className="flex items-center justify-between gap-4">
      <div><p className="text-base font-bold">{activo ? 'Estás disponible' : 'No estás disponible'}</p><p className="text-sm text-suave">{activo ? 'La central puede asignarte servicios.' : acceso ? 'Actívate para recibir servicios.' : 'Paga la cuota de hoy para recibir servicios.'}</p></div>
      <InterruptorDisponible />
    </div>
  )
}
function InterruptorDisponible({ sinAviso = false }: { sinAviso?: boolean }) {
  const { db, usuario, ahora, hacer } = useCuenta()
  const navegar = useNavigate()
  const acceso = tieneAcceso(db, usuario.id, ahora)
  const disponible = db.moviles.find((x) => x.id === usuario.id)!.disponible && acceso
  return <Interruptor etiqueta="Disponible para recibir servicios" activo={disponible} alCambiar={() => !acceso ? navegar('/cuenta/cuota') : hacer('cambiarDisponibilidad', { disponible: !disponible }, sinAviso ? undefined : disponible ? 'Ya no recibirás servicios nuevos.' : 'Estás disponible.')} />
}
/** Cuánto falta para un punto desde donde está el móvil ahora. Con la ubicación vieja no se dice nada. */
export function useFalta() {
  const { db, usuario, ahora } = useCuenta()
  const u = db.moviles.find((x) => x.id === usuario.id)!.ubicacion
  return (p: { lat: number; lng: number }) => (u && ubicacionVigente(u, ahora) ? tramo(distanciaKm(u, p)) : null)
}
/** De dónde salen las distancias, si no son de ahora mismo. */
export function AvisoUbicacion() {
  const { db, usuario, ahora } = useCuenta()
  const u = db.moviles.find((x) => x.id === usuario.id)!.ubicacion
  if (u && ubicacionVigente(u, ahora)) return null
  return <Llamado a="/disponibilidad" icono={MapPinned} accion={u ? 'Actualizar' : 'Compartir'}>{u ? `Distancias desde tu ubicación de ${hace(u.capturada, ahora)}` : 'Comparte tu ubicación para ver a cuánto estás'}</Llamado>
}
export const AvisoMarcha = () => <Nota tono="ambar" icono={TriangleAlert}>Vas en marcha. Detén el vehículo para registrar en la aplicación.</Nota>

/** Lo que hay que cobrar en una parada: al entregar, o al recoger si quien pide paga ahí. */
export const cobroDe = (db: Parameters<typeof saldoDestinatario>[0], p: Parada) => (p.tipo === 'entrega' ? saldoDestinatario(db, p.domicilio.id) : p.tipo === 'recogida' ? (p.paquetes ?? [p.domicilio]).reduce((s, d) => s + cobroAlRecoger(db, d), 0) : 0)

/** La próxima parada manda en toda la experiencia del domiciliario. */
export function ProximaParada({ sitio, total }: { sitio: Parada[]; total?: number }) {
  const [p] = sitio
  const { db } = useCuenta()
  const { enMarcha } = useGps()
  const falta = useFalta()(p.punto)
  const { domicilio: d } = p
  const cobro = cobroDe(db, p), n = p.paquetes?.length ?? 1, compra = p.tipo === 'recogida' && compraPorRegistrar(db, d)
  return (
    <section aria-label="Próxima parada">
      <div className="mb-2 flex items-center justify-between text-xs font-semibold text-suave"><span>Próxima parada</span>{total !== undefined && <span className="tabular-nums">1 de {total}</span>}</div>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-bold leading-6">{compra ? 'Hacer la compra' : p.tipo === 'recogida' ? (n > 1 ? `Recoger ${n} paquetes` : 'Recoger pedido') : p.tipo === 'entrega' ? 'Entregar pedido' : 'Devolver pedido'}</h2>
          <p className="mt-1 truncate text-sm text-suave">{d.codigo} · {p.tipo === 'entrega' ? d.destinatario.nombre : db.emprendimientos.find((e) => e.id === d.emprendimientoId)!.nombre}</p>
          {sitio.length > 1 && <p className="text-xs text-suave">{sitio.length} pedidos en este punto</p>}
          <p className="mt-1 line-clamp-2 text-base font-medium leading-5">{p.punto.direccion}</p>
          {falta && <p className="mt-0.5 flex items-center gap-1.5 text-sm font-semibold text-azul"><Route size={16} strokeWidth={2} aria-hidden />A {falta}</p>}
        </div>
        {(p.tipo === 'entrega' || cobro > 0 || compra) && <p className="shrink-0 text-right"><span className="importe block text-2xl leading-8">{pesos(compra ? d.valorProducto : cobro)}</span><span className="text-xs font-medium text-suave">{compra ? 'máximo a gastar' : cobro ? 'por cobrar' : 'ya está pago'}</span></p>}
      </div>
      <div className="mt-3 flex gap-2">
        {enMarcha ? <Boton disabled className="min-h-12 grow">Detén el vehículo</Boton> : <Link to={`/domicilio/${d.id}/${sinDestino(d) ? 'destino' : p.tipo === 'recogida' ? 'recoger' : p.tipo === 'entrega' ? (cobro ? 'entregar/cobro' : 'entregar/prueba') : 'devolver'}`} className={`${claseBoton()} min-h-12 grow lg:min-h-11`}>{compra ? 'Registrar la compra' : sinDestino(d) ? 'Anotar la entrega' : p.tipo === 'recogida' ? 'Confirmar recogida' : p.tipo === 'entrega' ? 'Registrar entrega' : 'Confirmar devolución'}</Link>}
        <a target="_blank" rel="noreferrer" href={comoLlegar(p.punto)} className={`${claseBoton('secundario')} min-h-12 lg:min-h-11`}><Navigation size={18} strokeWidth={1.9} aria-hidden />Navegar</a>
      </div>
    </section>
  )
}
