import { Hourglass } from 'lucide-react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { impedimentoMovil, saldoDestinatario, serviciosActivos, serviciosCercanos, serviciosOfertables } from '../../dominio/consultas'
import type { ResumenServicio } from '../../dominio/tipos'
import { useCuenta } from '../../datos/sesion'
import { Boton, Insignia, Nota, Segmentos, TONO_ESTADO, claseBoton } from '../../ui/base'
import { ESTADOS, pesos, tramo } from '../../ui/formato'
import { ICONO, ICONO_ESTADO } from '../../ui/iconos'
import { Acciones, Fila, Paginas, Pantalla } from '../../ui/pantalla'
import { Pedido, coloresPedidos } from '../../ui/pedido'
import { AvisoUbicacion } from './piezas'
import { DatosSolicitud } from './Solicitud'

export function Servicios({ vista }: { vista: 'asignados' | 'disponibles' }) {
  const { db, usuario, ahora } = useCuenta()
  const navegar = useNavigate()
  const activos = serviciosActivos(db, usuario.id)
  const colores = coloresPedidos(db, usuario.id)
  const ofertables = serviciosCercanos(db, usuario)
  const impedimento = impedimentoMovil(db, db.moviles.find((m) => m.id === usuario.id)!, ahora)
  return (
    <Pantalla titulo="Servicios" pestanas={<Segmentos etiqueta="Qué servicios ver" valor={vista} alCambiar={(v) => navegar(v === 'asignados' ? '/servicios' : '/disponibles', { replace: true })}
      opciones={[{ v: 'asignados', t: 'Asignados', n: activos.length }, { v: 'disponibles', t: 'Disponibles', n: ofertables.length }]} />}>
      {vista === 'asignados' ? (
        <Paginas items={activos} alto={4.75} etiqueta="Servicios asignados" icono={ICONO.domicilios} vacio="No tienes servicios asignados." accionVacio={<Link to="/disponibles" className={claseBoton('accion')}>Ver disponibles</Link>} llave={(d) => d.id}>
          {(d) => <Fila a={`/domicilio/${d.id}`} icono={ICONO_ESTADO[d.estado]} tono={TONO_ESTADO[d.estado]} titulo={<span className="flex items-center gap-2"><Pedido codigo={d.codigo} color={colores[d.id]} /><span className="truncate">{ESTADOS[d.estado]}</span></span>} detalle={d.estado === 'recogido' ? d.entrega.direccion : d.recogida.direccion}
            despues={d.estado !== 'devolucion_en_curso' && <span className="text-right"><span className="importe block text-base">{pesos(saldoDestinatario(db, d.id))}</span><span className="text-xs text-suave">por cobrar</span></span>} />}
        </Paginas>
      ) : <>
        {impedimento && <Nota tono="ambar">Ahora no puedes ofrecerte: {impedimento.toLowerCase()}.</Nota>}
        {ofertables.length > 0 && <AvisoUbicacion />}
        <Paginas items={ofertables} alto={4.75} etiqueta="Servicios disponibles" icono={ICONO.domicilios} vacio="No hay servicios por tomar. Te avisaremos cuando llegue uno." llave={(s) => s.id}>
          {(s) => <div data-servicio={s.codigo} className="grid"><Fila a={`/disponible/${s.id}`} icono={ICONO.recorridos} tono={s.ofertado ? 'verde' : 'naranja'} titulo={`${s.negocio} → ${s.destino.zona}`} detalle={s.aRecogidaKm === null ? s.recogida.direccion : `Recoges a ${tramo(s.aRecogidaKm)}`} etiqueta={`${s.codigo}, ${s.zona}${s.aRecogidaKm === null ? '' : `, recogida a ${tramo(s.aRecogidaKm)}`}, ${pesos(s.tarifa)}`}
            despues={<span className="grid justify-items-end gap-0.5"><span className="importe text-base">{pesos(s.tarifa)}</span>{s.ofertado && <Insignia tono="verde">Te ofreciste</Insignia>}</span>} /></div>}
        </Paginas>
      </>}
    </Pantalla>
  )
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
