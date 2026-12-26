import { useNavigate, Link } from 'react-router-dom'
import { impedimentoMovil, saldoDestinatario, serviciosActivos, serviciosOfertables } from '../../dominio/consultas'
import { useCuenta } from '../../datos/sesion'
import { Boton, Estado, Nota, Pagina, Segmentos, Superficie, Vacio } from '../../ui/base'
import { pesos } from '../../ui/formato'
import { ICONO } from '../../ui/iconos'
import { Progreso } from '../../ui/Trayecto'

export function Servicios({ vista }: { vista: 'asignados' | 'disponibles' }) {
  const { db, usuario } = useCuenta()
  const navegar = useNavigate()
  const activos = serviciosActivos(db, usuario.id)
  return (
    <Pagina estrecha titulo="Servicios">
      <div className="mb-3 max-w-md"><Segmentos etiqueta="Qué servicios ver" valor={vista} alCambiar={(v) => navegar(v === 'asignados' ? '/servicios' : '/disponibles', { replace: true })}
        opciones={[{ v: 'asignados', t: 'Asignados', n: activos.length }, { v: 'disponibles', t: 'Disponibles', n: serviciosOfertables(db, usuario).length }]} /></div>
      {vista === 'disponibles' ? <Ofertas /> : (
        <Superficie>
          {!activos.length && <Vacio icono={ICONO.domicilios}>No tienes servicios asignados.</Vacio>}
          <ul className="divide-y divide-borde">
            {activos.map((d) => (
              <li key={d.id}><Link to={`/domicilio/${d.id}`} className="grid gap-3 py-4 first:pt-1">
                <span className="flex items-start justify-between gap-4">
                  <span className="min-w-0"><span className="flex items-center gap-2 text-base font-semibold">{d.codigo}<Estado de={d.estado} /></span><span className="mt-1 block text-sm">{d.entrega.direccion}</span><span className="block text-sm text-suave">{d.destinatario.nombre}</span></span>
                  <span className="shrink-0 text-right"><span className="importe block text-xl">{pesos(saldoDestinatario(db, d.id))}</span><span className="text-xs text-suave">por cobrar</span></span>
                </span>
                <Progreso estado={d.estado} corto />
              </Link></li>
            ))}
          </ul>
        </Superficie>
      )}
    </Pagina>
  )
}

function Ofertas() {
  const { db, usuario, ahora, hacer } = useCuenta()
  const lista = serviciosOfertables(db, usuario)
  const impedimento = impedimentoMovil(db, db.moviles.find((m) => m.id === usuario.id)!, ahora)
  return (
    <>
      {impedimento && <div className="mb-3"><Nota tono="ambar">Ahora no puedes ofertar: {impedimento.toLowerCase()}.</Nota></div>}
      <Superficie>
        {!lista.length && <Vacio icono={ICONO.domicilios}>No hay servicios por tomar. Te avisaremos cuando llegue uno.</Vacio>}
        <ul className="divide-y divide-borde">
          {lista.map((s) => (
            <li key={s.id} data-servicio={s.codigo} className="flex items-center justify-between gap-4 py-3">
              <div className="min-w-0"><p className="font-semibold">{s.zona}</p><p className="text-sm text-suave">{s.codigo} · {s.distanciaKm.toFixed(1)} km en línea recta</p><p className="importe mt-1 text-xl">{pesos(s.tarifa)}</p></div>
              {s.ofertado ? <Boton variante="secundario" onClick={() => hacer('retirarOferta', { domicilioId: s.id }, 'Oferta retirada.')}>Retirar oferta</Boton>
                : <Boton disabled={!!impedimento} onClick={() => hacer('ofertar', { domicilioId: s.id }, 'Oferta enviada a la central.')}>Ofertar</Boton>}
            </li>
          ))}
        </ul>
        {lista.length > 0 && <p className="border-t border-borde pt-3 text-sm text-suave">Ofertar avisa a la central que puedes tomarlo. Ella decide la asignación.</p>}
      </Superficie>
    </>
  )
}
