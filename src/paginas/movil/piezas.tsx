import { EyeOff, MapPinned, Navigation, Route, Satellite, TriangleAlert } from 'lucide-react'
import { Link } from 'react-router-dom'
import { distanciaKm, saldoDestinatario, ubicacionVigente, type Parada } from '../../dominio/consultas'
import { conServidor } from '../../datos/servidor'
import { useCuenta } from '../../datos/sesion'
import { Interruptor, Nota, Opciones, claseBoton } from '../../ui/base'
import { hace, pesos, tramo } from '../../ui/formato'
import { Llamado } from '../../ui/pantalla'
import { numeroDe, VERBO } from '../../mapa/servicios'
import { Pedido, coloresPedidos } from '../../ui/pedido'
import { useGps } from './gps'

export { VERBO }
/** Qué se hace en una parada, con el color de cada pedido. */
export function Tareas({ sitio }: { sitio: Parada[] }) {
  const { db, usuario } = useCuenta()
  const colores = coloresPedidos(db, usuario.id)
  return <span className="flex min-w-0 flex-wrap items-center gap-1">{sitio.map((p) => <Pedido key={p.id} codigo={`${VERBO[p.tipo]} ${numeroDe(p.domicilio.codigo)}`} color={colores[p.domicilio.id]} />)}</span>
}
export const comoLlegar = (p: { lat: number; lng: number }) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`

/** Con servidor, la posición inventada solo existe mientras se desarrolla: nunca en la versión publicada. */
const conSimulador = !conServidor || import.meta.env.DEV

export function ControlGps() {
  const { db, usuario, ahora } = useCuenta()
  const { modo, setModo, error, permitido } = useGps()
  const u = db.moviles.find((x) => x.id === usuario.id)!.ubicacion
  return (
    <div className="grid gap-3">
      <Opciones etiqueta="Compartir mi ubicación" valor={modo} alCambiar={setModo} opciones={[
        { v: 'real', t: 'GPS del celular', detalle: 'Solo con la aplicación abierta en pantalla', icono: Satellite },
        ...(conSimulador ? [{ v: 'simulado' as const, t: 'Recorrido simulado', detalle: 'Para pruebas', icono: Route }] : []),
        { v: 'apagado', t: 'No compartir', icono: EyeOff },
      ]} />
      {!permitido && modo !== 'apagado' && <Nota tono="ambar">Actívate para compartir tu ubicación.</Nota>}
      {error && <Nota tono="rojo">{error}</Nota>}
      <p className={`text-sm ${u && !ubicacionVigente(u, ahora) ? 'font-medium text-ambar-texto' : 'text-suave'}`}>{u ? `Última ubicación ${hace(u.capturada, ahora)}, precisión de ${u.precision} m${u.simulada ? ' (simulada)' : ''}.` : 'Aún no compartes tu ubicación.'}</p>
    </div>
  )
}

/** Disponible o no, con un toque. */
export function Disponibilidad() {
  const { db, usuario } = useCuenta()
  const m = db.moviles.find((x) => x.id === usuario.id)!
  return (
    <div className="flex items-center justify-between gap-4">
      <div><p className="text-base font-bold">{m.disponible ? 'Estás disponible' : 'No estás disponible'}</p><p className="text-sm text-suave">{m.disponible ? 'La central puede asignarte servicios.' : 'Actívate para recibir servicios.'}</p></div>
      <InterruptorDisponible />
    </div>
  )
}
function InterruptorDisponible() {
  const { db, usuario, hacer } = useCuenta()
  const { disponible } = db.moviles.find((x) => x.id === usuario.id)!
  return <Interruptor etiqueta="Disponible para recibir servicios" activo={disponible} alCambiar={() => hacer('cambiarDisponibilidad', { disponible: !disponible }, disponible ? 'Ya no recibirás servicios nuevos.' : 'Estás disponible.')} />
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

/** La próxima parada manda en toda la experiencia del domiciliario. */
export function ProximaParada({ sitio }: { sitio: Parada[] }) {
  const [p] = sitio
  const { db } = useCuenta()
  const falta = useFalta()(p.punto)
  const { domicilio: d } = p
  const cobro = p.tipo === 'entrega' ? saldoDestinatario(db, d.id) : 0
  return (
    <section aria-label="Próxima parada">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2"><span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-naranja text-xs font-bold text-noche">1</span><Tareas sitio={sitio} /></div>
          <p className="mt-1.5 line-clamp-2 text-[1.0625rem] font-bold leading-6">{p.punto.direccion}</p>
          <p className="truncate text-sm text-suave">{p.tipo === 'entrega' ? d.destinatario.nombre : db.emprendimientos.find((e) => e.id === d.emprendimientoId)!.nombre}</p>
          {falta && <p className="mt-0.5 flex items-center gap-1.5 text-sm font-semibold text-azul"><Route size={16} strokeWidth={2} aria-hidden />A {falta}</p>}
        </div>
        {p.tipo === 'entrega' && <p className="shrink-0 text-right"><span className="importe block text-2xl leading-8">{pesos(cobro)}</span><span className="text-xs font-medium text-suave">{cobro ? 'por cobrar' : 'ya está pago'}</span></p>}
      </div>
      <div className="mt-3 flex gap-2">
        <Link to={`/domicilio/${d.id}`} className={`${claseBoton()} min-h-12 grow lg:min-h-11`}>{VERBO[p.tipo]}</Link>
        <a target="_blank" rel="noreferrer" href={comoLlegar(p.punto)} className={`${claseBoton('secundario')} min-h-12 lg:min-h-11`}><Navigation size={18} strokeWidth={1.9} aria-hidden />Cómo llegar</a>
      </div>
    </section>
  )
}
