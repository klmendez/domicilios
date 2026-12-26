import { useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { impedimentoMovil, saldoDestinatario, serviciosActivos, serviciosCercanos, serviciosOfertables } from '../../dominio/consultas'
import type { ResumenServicio } from '../../dominio/tipos'
import { useCuenta } from '../../datos/sesion'
import { Boton, Datos, Insignia, Nota, Segmentos, claseBoton } from '../../ui/base'
import { ESTADOS, pesos, tramo } from '../../ui/formato'
import { ICONO, ICONO_ESTADO } from '../../ui/iconos'
import { Acciones, Exito, Fila, Paginas, Pantalla } from '../../ui/pantalla'
import { AvisoUbicacion } from './piezas'

export function Servicios({ vista }: { vista: 'asignados' | 'disponibles' }) {
  const { db, usuario, ahora } = useCuenta()
  const navegar = useNavigate()
  const activos = serviciosActivos(db, usuario.id)
  const ofertables = serviciosCercanos(db, usuario)
  const impedimento = impedimentoMovil(db, db.moviles.find((m) => m.id === usuario.id)!, ahora)
  return (
    <Pantalla titulo="Servicios" pestanas={<Segmentos etiqueta="Qué servicios ver" valor={vista} alCambiar={(v) => navegar(v === 'asignados' ? '/servicios' : '/disponibles', { replace: true })}
      opciones={[{ v: 'asignados', t: 'Asignados', n: activos.length }, { v: 'disponibles', t: 'Disponibles', n: ofertables.length }]} />}>
      {vista === 'asignados' ? (
        <Paginas items={activos} alto={4.75} etiqueta="Servicios asignados" icono={ICONO.domicilios} vacio="No tienes servicios asignados." accionVacio={<Link to="/disponibles" className={claseBoton('accion')}>Ver disponibles</Link>} llave={(d) => d.id}>
          {(d) => <Fila a={`/domicilio/${d.id}`} icono={ICONO_ESTADO[d.estado]} titulo={`${d.codigo} · ${ESTADOS[d.estado]}`} detalle={d.estado === 'recogido' ? d.entrega.direccion : d.recogida.direccion}
            despues={d.estado !== 'devolucion_en_curso' && <span className="text-right"><span className="importe block text-base">{pesos(saldoDestinatario(db, d.id))}</span><span className="text-xs text-suave">por cobrar</span></span>} />}
        </Paginas>
      ) : <>
        {impedimento && <Nota tono="ambar">Ahora no puedes postularte: {impedimento.toLowerCase()}.</Nota>}
        {ofertables.length > 0 && <AvisoUbicacion />}
        <Paginas items={ofertables} alto={4.75} etiqueta="Servicios disponibles" icono={ICONO.domicilios} vacio="No hay servicios por tomar. Te avisaremos cuando llegue uno." llave={(s) => s.id}>
          {(s) => <div data-servicio={s.codigo} className="grid"><Fila a={`/disponible/${s.id}`} icono={ICONO.recorridos} titulo={s.aRecogidaKm === null ? s.zona : `A ${tramo(s.aRecogidaKm)}`} detalle={s.aRecogidaKm === null ? s.codigo : s.zona} etiqueta={`${s.codigo}, ${s.zona}${s.aRecogidaKm === null ? '' : `, recogida a ${tramo(s.aRecogidaKm)}`}, ${pesos(s.tarifa)}`}
            despues={<span className="grid justify-items-end gap-0.5"><span className="importe text-base">{pesos(s.tarifa)}</span>{s.ofertado && <Insignia tono="verde">Postulado</Insignia>}</span>} /></div>}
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
  const [recien, setRecien] = useState(false)
  const impedimento = impedimentoMovil(db, db.moviles.find((m) => m.id === usuario.id)!, ahora)
  return (
    <Pantalla titulo={s.codigo} volver="/disponibles" pie={<Acciones>{s.ofertado ? <Boton variante="secundario" onClick={async () => { await hacer('retirarOferta', { domicilioId: s.id }, 'Postulación retirada.'); setRecien(false) }}>Retirar mi postulación</Boton>
      : <Boton disabled={!!impedimento} onClick={async () => { if (await hacer('ofertar', { domicilioId: s.id })) setRecien(true) }}>Postularme</Boton>}</Acciones>}>
      {s.ofertado ? <Exito titulo={recien ? '¡Postulación enviada!' : 'Ya te postulaste'}>La central decide a quién se lo asigna. Te avisaremos aquí.</Exito>
        : <>
          {s.aRecogidaKm !== null && <div><p className="text-sm text-suave">Hasta el lugar de recogida</p><p className="importe text-2xl leading-8">{tramo(s.aRecogidaKm)}</p></div>}
          <AvisoUbicacion />
          <div><p className="text-sm text-suave">Valor del domicilio</p><p className="importe text-2xl leading-8">{pesos(s.tarifa)}</p></div>
        </>}
      <Datos filas={[['Recorrido', s.zona], ['Viaje', tramo(s.distanciaKm)], ...(s.ofertado && s.aRecogidaKm !== null ? [['Recogida', `A ${tramo(s.aRecogidaKm)}`] as [string, string]] : []), ...(s.ofertado ? [['Valor', pesos(s.tarifa)] as [string, string]] : [])]} />
      {!s.ofertado && (impedimento ? <Nota tono="ambar">Ahora no puedes postularte: {impedimento.toLowerCase()}.</Nota> : <Nota>La dirección y los datos del cliente aparecen cuando la central te lo asigne.</Nota>)}
    </Pantalla>
  )
}
