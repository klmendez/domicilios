import { EyeOff, Navigation, Route, Satellite, TriangleAlert } from 'lucide-react'
import { Link } from 'react-router-dom'
import { saldoDestinatario, ubicacionVigente, type Parada } from '../../dominio/consultas'
import { conServidor } from '../../datos/servidor'
import { useCuenta } from '../../datos/sesion'
import type { EstadoRecorrido } from '../../mapa/rutas'
import { Interruptor, Nota, Opciones, claseBoton } from '../../ui/base'
import { hace, pesos } from '../../ui/formato'
import { useGps } from './gps'

export const VERBO = { recogida: 'Recoger', entrega: 'Entregar', devolucion: 'Devolver' }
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
export function InterruptorDisponible() {
  const { db, usuario, hacer } = useCuenta()
  const { disponible } = db.moviles.find((x) => x.id === usuario.id)!
  return <Interruptor etiqueta="Disponible para recibir servicios" activo={disponible} alCambiar={() => hacer('cambiarDisponibilidad', { disponible: !disponible }, disponible ? 'Ya no recibirás servicios nuevos.' : 'Estás disponible.')} />
}
export const AvisoMarcha = () => <Nota tono="ambar" icono={TriangleAlert}>Vas en marcha. Detén el vehículo para registrar en la aplicación.</Nota>

/** La próxima parada manda en toda la experiencia del domiciliario. */
export function ProximaParada({ p, recorrido }: { p: Parada; recorrido?: EstadoRecorrido }) {
  const { db } = useCuenta()
  const { domicilio: d } = p
  const cobro = p.tipo === 'entrega' ? saldoDestinatario(db, d.id) : 0
  return (
    <section aria-label="Próxima parada">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-semibold text-naranja-texto"><span aria-hidden className="grid size-6 place-items-center rounded-full bg-naranja text-xs font-bold text-noche">1</span>{VERBO[p.tipo]} {d.codigo}</p>
          <p className="mt-1.5 line-clamp-2 text-[1.0625rem] font-bold leading-6">{p.punto.direccion}</p>
          <p className="truncate text-sm text-suave">{p.tipo === 'entrega' ? d.destinatario.nombre : db.emprendimientos.find((e) => e.id === d.emprendimientoId)!.nombre}{typeof recorrido === 'object' && ` · unos ${recorrido.minutos} min`}</p>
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
