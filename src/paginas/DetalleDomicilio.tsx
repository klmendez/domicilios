import { Ban, ListChecks, PackageX, Star } from 'lucide-react'
import { useState } from 'react'
import { Link, Navigate, Route, Routes, useParams } from 'react-router-dom'
import { ESTADOS_CERRADOS, asignacionVigente, domiciliosVisibles, quienPide, saldoDestinatario } from '../dominio/consultas'
import type { Domicilio } from '../dominio/tipos'
import { useCuenta } from '../datos/sesion'
import { Mapa } from '../mapa/Mapa'
import { DialogoAccion, type Accion } from '../ui/acciones'
import { PantallaEstado } from '../ui/Armazon'
import { Boton, Estado, EstadoSolicitud, claseBoton, useEscritorio } from '../ui/base'
import { Ficha, LineaMovil, NotaEstado, UltimaNota, useAccionesDomicilio, useMapaServicio, useSecciones } from '../ui/Ficha'
import { pesos } from '../ui/formato'
import { Cabecera } from '../ui/cabecera'
import { Acciones, Exito, Fila, Filas, Pantalla, useVolver } from '../ui/pantalla'
import { Progreso } from '../ui/Trayecto'

/** Se monta en `/domicilio/*`. */
export function DetalleDomicilio() {
  return <Routes><Route path=":id" element={<Buscar />} /><Route path=":id/:seccion" element={<Buscar />} /><Route path="*" element={<Navigate to="/" replace />} /></Routes>
}
function Buscar() {
  const { id, seccion } = useParams()
  const { db, usuario } = useCuenta()
  const escritorio = useEscritorio()
  const d = domiciliosVisibles(db, usuario).find((x) => x.id === id)
  if (!d) return <PantallaEstado icono={PackageX} titulo="Domicilio no encontrado" accion={<Link to="/" className={claseBoton()}>Volver al inicio</Link>}>No existe o tu perfil no puede verlo.</PantallaEstado>
  if (escritorio) return <EnComputador d={d} />
  return seccion ? <Seccion d={d} id={seccion} /> : ESTADOS_CERRADOS.includes(d.estado) ? <Terminado d={d} /> : <EnMapa d={d} />
}

function EnComputador({ d }: { d: Domicilio }) {
  const { db, usuario } = useCuenta()
  const volver = useVolver(usuario.rol === 'central' ? '/solicitudes' : '/pedidos')
  const { marcas, rutas } = useMapaServicio(d)
  return (
    <div className="flex h-full">
      <Cabecera titulo={d.codigo} alVolver={volver} />
      <div className="plana w-[27rem] shrink-0 border-r border-borde bg-white"><Ficha key={d.id} d={d} pagina /></div>
      <Mapa etiqueta="Recorrido del domicilio" marcas={marcas} rutas={rutas} seguible={asignacionVigente(db, d.id)?.movilId} className="h-full flex-1" />
    </div>
  )
}

/** Seguimiento: el mapa manda y abajo queda solo lo que se necesita ahora. */
function EnMapa({ d }: { d: Domicilio }) {
  const { db, usuario } = useCuenta()
  const { marcas, rutas } = useMapaServicio(d)
  const [accion, setAccion] = useState<Accion | null>(null)
  const principal = useAccionesDomicilio(d).find((a) => a.clase === 'principal')
  const volver = usuario.rol === 'central' ? '/solicitudes' : '/pedidos'
  return (
    <Pantalla titulo={`${d.codigo} · ${usuario.rol === 'central' ? quienPide(db, d.emprendimientoId) : d.destinatario.nombre}`} volver={volver}
      pie={<Acciones>{principal && <Boton onClick={() => setAccion(principal.accion)}>{principal.texto}</Boton>}<Link to={`/domicilio/${d.id}/detalle`} className={claseBoton(principal ? 'secundario' : 'accion')}><ListChecks size={18} strokeWidth={1.9} aria-hidden />{principal ? 'Detalle' : 'Ver detalle y opciones'}</Link></Acciones>}>
      <div className="relative -mx-4 -mt-3 min-h-40 grow basis-0"><Mapa etiqueta="Recorrido del domicilio" marcas={marcas} rutas={rutas} seguible={asignacionVigente(db, d.id)?.movilId} className="absolute! inset-0" /></div>
      <Progreso estado={d.estado} />
      <NotaEstado d={d} />
      <UltimaNota d={d} />
      {d.estado !== 'novedad' && <LineaMovil d={d} />}
      {accion && <DialogoAccion accion={accion} d={d} alCerrar={() => setAccion(null)} />}
    </Pantalla>
  )
}

function Terminado({ d }: { d: Domicilio }) {
  const { db, usuario } = useCuenta()
  const secciones = useSecciones(d)
  const entregado = d.estado === 'entregado'
  const saldo = saldoDestinatario(db, d.id)
  const calificable = entregado && usuario.rol === 'emprendimiento' && !d.valoracion
  return (
    <Pantalla titulo={d.codigo} volver={usuario.rol === 'central' ? '/solicitudes' : '/pedidos'}
      pie={calificable && <Acciones><Link to={`/domicilio/${d.id}/calificar`} className={claseBoton()}><Star size={18} aria-hidden />Calificar el servicio</Link></Acciones>}>
      {entregado ? <Exito titulo="Pedido entregado" tono={saldo > 0 ? 'ambar' : 'verde'}>{saldo > 0 ? `Faltan ${pesos(saldo)} por recaudar.` : `${d.destinatario.nombre} ya lo recibió y todo quedó cobrado.`}</Exito>
        : <div className="flex grow flex-col items-center justify-center gap-3 py-4 text-center"><Ban size={56} strokeWidth={1.4} className="text-control" aria-hidden /><h2 className="text-[1.375rem] font-bold leading-7 tracking-tight">{d.estado === 'devuelto' ? 'Pedido devuelto' : 'Pedido cancelado'}</h2><p className="max-w-[34ch] text-suave">{db.eventos.filter((x) => x.domicilioId === d.id).at(-1)?.detalle}</p></div>}
      <Filas etiqueta="Detalle">{secciones.filter((s) => s.id !== 'enlace' && !(calificable && s.id === 'calificar')).map((s) => <Fila key={s.id} a={`/domicilio/${d.id}/${s.id}`} icono={s.icono} titulo={s.texto} despues={s.resumen && <span className="max-w-40 truncate text-sm text-suave">{s.resumen}</span>} />)}</Filas>
    </Pantalla>
  )
}

function Seccion({ d, id }: { d: Domicilio; id: string }) {
  const { usuario, ahora } = useCuenta()
  const secciones = useSecciones(d)
  const acciones = useAccionesDomicilio(d)
  const [accion, setAccion] = useState<Accion | null>(null)
  const dialogo = accion && <DialogoAccion accion={accion} d={d} alCerrar={() => setAccion(null)} />
  const base = `/domicilio/${d.id}`
  if (id === 'detalle') {
    const peligro = acciones.find((a) => a.clase === 'peligro')
    return (
      <Pantalla titulo={d.codigo} volver={base} acciones={usuario.rol === 'central' ? <EstadoSolicitud d={d} ahora={ahora} compacta /> : <Estado de={d.estado} />}
        pie={acciones.length > 0 && <Acciones>{acciones.filter((a) => a.clase !== 'peligro').slice(0, 2).map((a, i) => <Boton key={a.accion} variante={a.clase === 'principal' ? 'primario' : i ? 'secundario' : 'accion'} onClick={() => setAccion(a.accion)}>{a.texto}</Boton>)}{peligro && acciones.length < 2 && <Boton variante="peligro" onClick={() => setAccion('cancelar')}>Cancelar el pedido</Boton>}</Acciones>}>
        <Filas etiqueta="Detalle">
          {secciones.map((s) => <Fila key={s.id} a={`${base}/${s.id}`} icono={s.icono} titulo={s.texto} detalle={s.resumen} />)}
          {acciones.filter((a) => a.clase !== 'peligro').slice(2).map((a) => <Fila key={a.accion} alTocar={() => setAccion(a.accion)} icono={ListChecks} titulo={a.texto} />)}
          {peligro && acciones.length > 1 && <Fila alTocar={() => setAccion('cancelar')} icono={Ban} titulo={<span className="text-rojo-texto">Cancelar el pedido</span>} />}
        </Filas>
        {dialogo}
      </Pantalla>
    )
  }
  const s = secciones.find((x) => x.id === id)
  if (!s) return <Navigate to={base} replace />
  const pago = id === 'cobro' && acciones.find((a) => a.accion === 'pago')
  return <Pantalla titulo={`${s.texto} · ${d.codigo}`} volver={`${base}/detalle`} pie={pago && <Acciones><Boton variante="accion" onClick={() => setAccion('pago')}>{pago.texto}</Boton></Acciones>}>{s.elemento}{dialogo}</Pantalla>
}
