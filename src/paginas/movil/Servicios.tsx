import { useState } from 'react'
import { Hourglass } from 'lucide-react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { SIN_CUOTA, impedimentoMovil, saldoDestinatario, serviciosActivos, serviciosCercanos, serviciosOfertables, sinDestino, ubicacionVigente } from '../../dominio/consultas'
import type { ResumenServicio } from '../../dominio/tipos'
import { Mapa } from '../../mapa/Mapa'
import type { Marca } from '../../mapa/tipos'
import { useCuenta } from '../../datos/sesion'
import { Boton, Insignia, Nota, Segmentos, TONO_ESTADO, claseBoton } from '../../ui/base'
import { ESTADOS, km, pesos } from '../../ui/formato'
import { ICONO, ICONO_ESTADO } from '../../ui/iconos'
import { Acciones, Fila, Llamado, Paginas, Pantalla } from '../../ui/pantalla'
import { Pedido, coloresPedidos } from '../../ui/pedido'
import { AvisoUbicacion } from './piezas'
import { DatosSolicitud } from './Solicitud'

export function Servicios({ vista }: { vista: 'asignados' | 'disponibles' }) {
  const { db, usuario, ahora } = useCuenta()
  const navegar = useNavigate()
  const activos = serviciosActivos(db, usuario.id)
  const colores = coloresPedidos(db, usuario.id)
  const movil = db.moviles.find((m) => m.id === usuario.id)!
  const impedimento = impedimentoMovil(db, movil, ahora)
  const ofertables = serviciosCercanos(db, usuario).filter((s) => !impedimento || s.ofertado).sort((a, b) => Number(a.ofertado) - Number(b.ofertado))
  return (
    <Pantalla titulo="Servicios" pestanas={<Segmentos etiqueta="Qué servicios ver" valor={vista} alCambiar={(v) => navegar(v === 'asignados' ? '/servicios' : '/disponibles', { replace: true })}
      opciones={[{ v: 'asignados', t: 'Asignados', n: activos.length }, { v: 'disponibles', t: 'Disponibles', n: ofertables.length }]} />}>
      {vista === 'asignados' ? (
        <Paginas items={activos} alto={4.75} etiqueta="Servicios asignados" icono={ICONO.domicilios} vacio="No tienes servicios asignados." accionVacio={<Link to="/disponibles" className={claseBoton('accion')}>Ver disponibles</Link>} llave={(d) => d.id}>
          {(d) => <Fila a={`/domicilio/${d.id}`} icono={ICONO_ESTADO[d.estado]} tono={TONO_ESTADO[d.estado]} titulo={<span className="flex items-center gap-2"><Pedido codigo={d.codigo} color={colores[d.id]} /><span className="truncate">{ESTADOS[d.estado]}</span></span>} detalle={d.estado === 'recogido' ? d.entrega.direccion : d.recogida.direccion}
            despues={d.estado !== 'devolucion_en_curso' && !sinDestino(d) && <span className="text-right"><span className="importe block text-base">{pesos(saldoDestinatario(db, d.id))}</span><span className="text-xs text-suave">por cobrar</span></span>} />}
        </Paginas>
      ) : <MapaRecogidas servicios={ofertables} impedimento={impedimento} />}
    </Pantalla>
  )
}

function MapaRecogidas({ servicios, impedimento }: { servicios: ResumenServicio[]; impedimento: string | null }) {
  const { db, usuario, ahora } = useCuenta()
  const navegar = useNavigate()
  const [elegido, elegir] = useState<string | null>(null)
  const ubicacion = db.moviles.find((m) => m.id === usuario.id)?.ubicacion
  const sitios = new Map<string, ResumenServicio[]>()
  for (const servicio of servicios) {
    const { lat, lng } = servicio.recogida
    const clave = `${lat},${lng}`
    const grupo = sitios.get(clave) ?? []
    grupo.push(servicio)
    sitios.set(clave, grupo)
  }
  const grupo = elegido ? sitios.get(elegido) : undefined
  const marcas: Marca[] = []
  const vigente = ubicacionVigente(ubicacion, ahora)
  if (ubicacion && vigente) {
    marcas.push({ id: 'yo', tipo: 'yo', lat: ubicacion.lat, lng: ubicacion.lng, texto: 'Tu ubicación' })
  }
  for (const [id, lista] of sitios) {
    const { recogida, codigo } = lista[0]
    const cantidad = lista.length > 1 ? `${lista.length} servicios` : codigo
    marcas.push({ id, tipo: 'recogida', lat: recogida.lat, lng: recogida.lng, texto: `${cantidad} en ${recogida.direccion}`, rotulo: lista.length > 1 ? cantidad : undefined })
  }
  function abrir(id: string) {
    const lista = sitios.get(id)
    if (!lista) return
    if (lista.length === 1) navegar(`/disponible/${lista[0].id}`)
    else elegir(id)
  }
  return <>
    <div className="relative -mx-4 -mt-3 min-h-48 grow basis-0 overflow-hidden lg:mx-0 lg:mt-0 lg:rounded-2xl">
      <Mapa etiqueta="Recogidas disponibles" className="absolute! inset-0" marcas={marcas} elegido={elegido} alElegir={abrir}
        seguible={vigente ? 'yo' : undefined} margen={{ bottom: 40, right: 56 }} />
    </div>
    {impedimento === SIN_CUOTA ? <Llamado a="/cuenta/cuota" icono={ICONO.recaudos} accion="Ver">Con la cuota de hoy al día te llegan solicitudes</Llamado> : impedimento ? <Nota tono="ambar">Ahora no puedes ofrecerte. {impedimento}.</Nota> : <AvisoUbicacion />}
    {servicios.length === 0 ? !impedimento && <Nota>Te avisaremos cuando haya servicios disponibles.</Nota> :
      <section className="grid min-w-0 gap-2" aria-label="Puntos de recogida">
        <div className="flex items-center justify-between">
          <h2 className="font-bold">{grupo ? 'En esta recogida' : 'Recogidas disponibles'}</h2>
          {grupo && <button type="button" className="min-h-10 px-2 text-sm font-semibold text-azul" onClick={() => elegir(null)}>Ver todas</button>}
        </div>
        <div key={grupo ? elegido : 'todas'} className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1">
          {(grupo ?? servicios).map((s) => <Link key={s.id} to={`/disponible/${s.id}`} data-servicio={s.codigo}
            className="flex w-[89%] max-w-sm shrink-0 snap-start items-center gap-3 rounded-2xl border border-borde bg-white p-3 only:w-full hover:border-azul">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-azul-claro text-azul"><ICONO.ubicacion size={20} aria-hidden /></span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{s.tipo === 'compra' ? 'Compra' : s.negocio}</span>
              <span className="block truncate text-sm text-suave">{s.recogida.direccion}</span>
              <span className="text-xs text-suave">{s.codigo}{s.destinos.length > 1 && ` · ${s.destinos.length} entregas`}{s.aRecogidaKm !== null && vigente && ` · a ${km(s.aRecogidaKm)}`}</span>
            </span>
            <span className="grid justify-items-end gap-1">{s.sinDestino ? <span className="text-sm font-semibold">Según la zona</span> : <span className="importe">{pesos(s.tarifa)} COP</span>}
              {s.ofertado ? <Insignia tono="verde">Te ofreciste</Insignia> : <span className="text-sm font-semibold text-azul">Ver ruta</span>}</span>
          </Link>)}
        </div>
      </section>}
  </>
}

export function Disponible() {
  const { id } = useParams()
  const { db, usuario } = useCuenta()
  const s = serviciosOfertables(db, usuario).find((x) => x.id === id)
  if (s) return <DetalleDisponible s={s} />
  // Pudo asignarse mientras se miraba.
  return <Navigate to={serviciosActivos(db, usuario.id).some((d) => d.id === id) ? `/domicilio/${id}` : '/disponibles'} replace />
}
function DetalleDisponible({ s }: { s: ResumenServicio }) {
  const { db, usuario, ahora, hacer } = useCuenta()
  const impedimento = impedimentoMovil(db, db.moviles.find((m) => m.id === usuario.id)!, ahora)
  return (
    <Pantalla titulo={s.codigo} volver="/disponibles" pie={<Acciones>{s.ofertado ? <Boton variante="secundario" onClick={() => hacer('retirarOferta', { domicilioId: s.id }, 'Retiraste tu oferta.')}>Retirar mi oferta</Boton>
      : <Boton disabled={!!impedimento} onClick={() => hacer('ofertar', { domicilioId: s.id }, 'Te ofreciste. La central decide y te avisamos.')}>Me ofrezco</Boton>}</Acciones>}>
      <DatosSolicitud s={s} />
      {s.ofertado ? <Nota tono="verde" icono={Hourglass}>Te ofreciste. La central decide a quién se lo asigna y te avisamos.</Nota>
        : impedimento ? <Nota tono="ambar">Ahora no puedes ofrecerte: {impedimento.toLowerCase()}.</Nota> : s.aRecogidaKm === null && <AvisoUbicacion />}
    </Pantalla>
  )
}
