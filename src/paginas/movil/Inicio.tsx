import { Link } from 'react-router-dom'
import { impedimentoMovil, paradas, saldoDestinatario, serviciosActivos, serviciosOfertables } from '../../dominio/consultas'
import { useCuenta } from '../../datos/sesion'
import { useRutaParadas } from '../../mapa/servicios'
import { Estado, Interruptor, Nota, Pagina, Superficie, Vacio, claseBoton } from '../../ui/base'
import { pesos } from '../../ui/formato'
import { ICONO } from '../../ui/iconos'
import { useGps } from './gps'
import { ControlGps, ProximaParada, VERBO } from './piezas'

export function Inicio() {
  const { db, usuario, ahora, hacer, cola } = useCuenta()
  const { modo, error, primero } = useGps()
  const m = db.moviles.find((x) => x.id === usuario.id)!
  const activos = serviciosActivos(db, usuario.id)
  const lista = paradas(db, usuario.id, primero)
  const { inmediato } = useRutaParadas(lista, m.ubicacion)
  const porCobrar = activos.filter((d) => d.estado !== 'devolucion_en_curso').reduce((s, d) => s + saldoDestinatario(db, d.id), 0)
  const enEspera = activos.filter((d) => d.estado === 'novedad')
  const impedimento = impedimentoMovil(db, m, ahora)
  const ofertas = serviciosOfertables(db, usuario).length
  return (
    <Pagina estrecha titulo={`Móvil ${m.codigo}`} detalle={`Placa ${m.placa}`}>
      <div className="grid items-start gap-3 lg:grid-cols-[1.3fr_1fr] lg:gap-5">
        <div className="grid gap-3 lg:gap-5">
          <Superficie>
            <div className="flex items-center justify-between gap-4">
              <div><p className="text-base font-semibold">{m.disponible ? 'Estás disponible' : 'No estás disponible'}</p><p className="text-sm text-suave">{m.disponible ? 'La central puede asignarte servicios.' : 'Actívate para recibir servicios.'}</p></div>
              <Interruptor etiqueta="Disponible para recibir servicios" activo={m.disponible} alCambiar={() => hacer('cambiarDisponibilidad', { disponible: !m.disponible }, m.disponible ? 'Ya no recibirás servicios nuevos.' : 'Estás disponible.')} />
            </div>
            {impedimento && impedimento !== 'No está disponible' && <div className="mt-3"><Nota tono="ambar">{impedimento}. {impedimento.startsWith('Alcanzó') ? 'Termina uno para recibir otro.' : <Link to="/perfil" className="font-semibold underline underline-offset-4">Revisar documentos</Link>}</Nota></div>}
          </Superficie>
          <Superficie>
            {lista[0] ? <ProximaParada p={lista[0]} recorrido={inmediato} />
              : <Vacio icono={ICONO.recorridos} accion={<Link to="/disponibles" className={claseBoton()}>Ver servicios disponibles{ofertas > 0 && ` (${ofertas})`}</Link>}>{enEspera.length ? 'La central está revisando tu novedad. Espera su decisión.' : 'No tienes paradas pendientes.'}</Vacio>}
          </Superficie>
          {activos.length > 0 && (
            <Superficie titulo="Domicilios activos" accion={<Link to="/ruta" className="inline-flex min-h-11 items-center text-sm font-semibold text-azul">Ver ruta</Link>}>
              <ul className="divide-y divide-borde">
                {activos.map((d) => (
                  <li key={d.id}><Link to={`/domicilio/${d.id}`} className="flex min-h-14 items-center justify-between gap-3 py-2">
                    <span className="min-w-0"><span className="flex items-center gap-2 font-semibold">{d.codigo}<Estado de={d.estado} /></span><span className="block truncate text-sm text-suave">{d.estado === 'recogido' ? d.entrega.direccion : d.recogida.direccion}</span>
                      {cola.some((c) => !c.error && (c.comando.datos as { domicilioId?: string }).domicilioId === d.id) && <span className="block text-sm font-medium text-ambar-texto">Cambio guardado, por enviar</span>}</span>
                    <span className="shrink-0 font-semibold tabular-nums">{pesos(saldoDestinatario(db, d.id))}</span>
                  </Link></li>
                ))}
              </ul>
              <p className="flex justify-between border-t border-borde pt-3 text-sm"><span className="text-suave">Total por cobrar hoy</span><span className="importe text-xl">{pesos(porCobrar)}</span></p>
            </Superficie>
          )}
        </div>
        {(modo === 'apagado' || error || lista.length === 0) && <Superficie><ControlGps /></Superficie>}
        {modo !== 'apagado' && !error && lista.length > 0 && (
          <Superficie titulo="Después" >
            {lista.length > 1 ? <ol className="grid gap-3">{lista.slice(1).map((p, i) => (
              <li key={p.id} className="flex gap-3"><span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-noche text-xs font-bold text-white">{i + 2}</span><p className="min-w-0"><span className="font-medium">{VERBO[p.tipo]} {p.domicilio.codigo}</span><span className="block text-sm text-suave">{p.punto.direccion}</span></p></li>
            ))}</ol> : <p className="text-sm text-suave">No hay más paradas.</p>}
          </Superficie>
        )}
      </div>
    </Pagina>
  )
}
