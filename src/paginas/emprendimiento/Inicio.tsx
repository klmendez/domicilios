import { CircleDollarSign, PackagePlus, Repeat2, Route, Wallet } from 'lucide-react'
import { useState } from 'react'
import { ESTADOS_CERRADOS, agrupar, domiciliosVisibles, sinDestino } from '../../dominio/consultas'
import { useCuenta } from '../../datos/sesion'
import { AccesoAncho, AccesoCircular, AccionCircular, InicioApp } from '../../ui/inicio'
import { hace, ESTADOS } from '../../ui/formato'
import { Buscar } from '../../ui/ListaDomicilios'
import { Avatar, Fila, Paginas, Pantalla } from '../../ui/pantalla'

export function Inicio() {
  const { db, usuario } = useCuenta()
  const negocio = db.emprendimientos.find((e) => e.id === usuario.id)!
  const mios = domiciliosVisibles(db, usuario)
  const activos = mios.filter((d) => !ESTADOS_CERRADOS.includes(d.estado)).length
  const cotizaciones = agrupar(mios.filter((d) => d.estado === 'cotizado')).length
  return (
    <InicioApp nombre={negocio.nombre} detalle={usuario.invitado ? 'Invitado' : 'Mi emprendimiento'} titulo={usuario.invitado ? '¿Qué necesitas hoy?' : '¿Qué enviamos hoy?'}>
        <AccionCircular a="/nuevo" icono={PackagePlus} titulo={<>Solicitar<br />domicilio</>} />
        <nav aria-label="Accesos rápidos" className="grid shrink-0 grid-cols-3 gap-2 py-2 lg:gap-8">
          <AccesoCircular a="/pedidos?ver=activos" icono={Route} titulo="En curso" numero={activos} />
          <AccesoCircular a="/cotizaciones" icono={CircleDollarSign} titulo="Cotizaciones" numero={cotizaciones} aviso={cotizaciones > 0} />
          <AccesoCircular a="/cuentas/movimientos" icono={Wallet} titulo="Recaudos" />
        </nav>
        <div className="mt-5 lg:mt-7"><AccesoAncho a="/repetir" icono={Repeat2} titulo="Repetir un envío" detalle={mios.length ? 'Selecciona un domicilio anterior' : 'Tus envíos anteriores aparecerán aquí'} /></div>
    </InicioApp>
  )
}

export function RepetirEnvio() {
  const { db, usuario, ahora } = useCuenta()
  const [q, setQ] = useState('')
  const consulta = q.trim().toLocaleLowerCase('es')
  const domicilios = domiciliosVisibles(db, usuario)
    .filter((d) => !sinDestino(d) && [d.codigo, d.destinatario.nombre, d.entrega.direccion, d.producto].some((v) => v.toLocaleLowerCase('es').includes(consulta)))
    .sort((a, b) => b.creado - a.creado)
  return (
    <Pantalla titulo="Repetir un envío" volver="/">
      <div className="flex"><Buscar etiqueta="Buscar un envío anterior" valor={q} alCambiar={setQ} /></div>
      <Paginas items={domicilios} alto={5} clave={q} etiqueta="Envíos anteriores" icono={Repeat2} vacio="No encontramos envíos anteriores." llave={(d) => d.id}>
        {(d) => <Fila a="/nuevo/revisar" estado={{ domicilioId: d.id }} antes={<Avatar nombre={d.destinatario.nombre} />} titulo={d.destinatario.nombre}
          detalle={<><span className="block truncate">{d.entrega.direccion}</span><span className="block truncate text-xs">{d.codigo} · {ESTADOS[d.estado]} · {hace(d.creado, ahora)}</span></>}
          etiqueta={`Repetir ${d.codigo} para ${d.destinatario.nombre}`} />}
      </Paginas>
    </Pantalla>
  )
}
