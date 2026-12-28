// La plata del negocio: lo que debe confirmar, lo que le falta por recibir y las ventas del día.
import { CalendarDays, CircleCheck, FileSpreadsheet, HandCoins } from 'lucide-react'
import { useState } from 'react'
import { domiciliosVisibles, nombreMovil, porConfirmar, porRendirDe, saldoDestinatario, tarifa, ultimoMovil } from '../../dominio/consultas'
import { useCuenta } from '../../datos/sesion'
import { Boton, Cifras, Dialogo, TONO_ESTADO, Texto } from '../../ui/base'
import { descargarExcel } from '../../ui/excel'
import { ESTADOS, MEDIOS, diaLocal, fechaHora, finDia, hace, inicioDia, pesos } from '../../ui/formato'
import { ICONO, ICONO_ESTADO } from '../../ui/iconos'
import { Fila, Paginas, Redondo, Secciones } from '../../ui/pantalla'

export function Cuentas() {
  const { db, usuario } = useCuenta()
  const mios = domiciliosVisibles(db, usuario)
  const pendientes = porConfirmar(db, usuario.id)
  const enManos = mios.map((d) => ({ d, importe: porRendirDe(db, d) })).filter((x) => x.importe > 0)
  const total = enManos.reduce((s, x) => s + x.importe, 0)
  const hoy = mios.filter((d) => d.creado >= inicioDia(diaLocal(Date.now()))).length
  return (
    <Secciones titulo="Mis cuentas" base="/cuentas" resumen={<div className="superficie"><Cifras datos={[['Por confirmar', pesos(pendientes.reduce((s, x) => s + x.importe, 0))], ['Lo tienen los móviles', pesos(total)]]} /></div>} partes={[
      { ruta: 'confirmar', texto: 'Por confirmar', icono: CircleCheck, detalle: pendientes.length ? 'Dinos si te llegó' : 'Todo confirmado', n: pendientes.length, elemento: <Confirmar /> },
      { ruta: 'recibir', texto: 'Por recibir', icono: HandCoins, detalle: total ? pesos(total) : 'Nada pendiente', elemento: (
        <Paginas items={enManos} etiqueta="Por recibir" icono={HandCoins} vacio="Ningún domiciliario tiene plata tuya." llave={(x) => x.d.id}>
          {({ d, importe }) => <Fila a={`/domicilio/${d.id}`} antes={<Redondo icono={ICONO.moviles} />} titulo={`${d.codigo} · ${d.destinatario.nombre}`} detalle={`Lo cobró ${nombreMovil(db, ultimoMovil(db, d.id)!)}`} despues={<span className="font-semibold tabular-nums">{pesos(importe)}</span>} />}
        </Paginas>) },
      { ruta: 'dia', texto: 'Cuentas del día', icono: CalendarDays, detalle: `${hoy} ${hoy === 1 ? 'domicilio' : 'domicilios'} hoy`, elemento: <DelDia /> },
    ]} />
  )
}

function Confirmar() {
  const { db, usuario, ahora, hacer } = useCuenta()
  const [abierto, setAbierto] = useState<string | null>(null)
  const lista = porConfirmar(db, usuario.id)
  const x = lista.find((y) => y.id === abierto)
  const quien = (y: (typeof lista)[number]) => (y.movilId ? nombreMovil(db, y.movilId) : 'Transferencia')
  const que = (y: (typeof lista)[number]) => (y.codigos.length > 1 ? `${y.codigos.length} pedidos` : y.codigos[0])
  async function responder(si: boolean) {
    if (!x) return
    const listo = si ? 'Confirmado.' : 'La central se enteró de que no te llegó.'
    const r = x.tipo === 'rendicion' ? await hacer('revisarRendicion', { rendicionIds: x.ids, confirmar: si }, listo) : await hacer('revisarPago', { pagoId: x.ids[0], verificar: si }, si ? 'Confirmado.' : 'Quedó como no recibido.')
    if (r) setAbierto(null)
  }
  return (
    <>
      <Paginas items={lista} etiqueta="Por confirmar" icono={CircleCheck} vacio="No tienes pagos por confirmar." llave={(y) => y.id}>
        {(y) => <Fila alTocar={() => setAbierto(y.id)} icono={HandCoins} titulo={`${quien(y)} · ${que(y)}`} detalle={`${y.tipo === 'transferencia' ? `${MEDIOS[y.medio!]} ${y.referencia}` : y.alRecoger ? 'Al recoger' : 'Tras entregar'} · ${hace(y.fecha, ahora)}`} despues={<span className="font-semibold tabular-nums">{pesos(y.importe)}</span>} />}
      </Paginas>
      {x && (
        <Dialogo titulo="¿Te llegó esta plata?" alCerrar={() => setAbierto(null)}>
          <div className="flex min-h-full flex-col gap-4">
            <p className="importe text-[1.75rem] leading-9">{pesos(x.importe)}</p>
            <dl className="lista">{[[x.movilId ? 'Te la dio' : 'Medio', x.movilId ? quien(x) : MEDIOS[x.medio!]], ...(x.referencia ? [['Referencia', x.referencia]] : []), [x.codigos.length > 1 ? 'Pedidos' : 'Pedido', x.codigos.join(', ')], ['Fecha', fechaHora(x.fecha)]].map(([t, v]) => <div key={t} className="flex min-h-12 items-center justify-between gap-4"><dt className="text-suave">{t}</dt><dd className="text-right font-medium">{v}</dd></div>)}</dl>
            {x.alRecoger && <p className="text-sm text-suave">El domiciliario pagó el producto de una vez. Cuando lo entregue, lo que cobre es para él.</p>}
            <div className="mt-auto flex gap-2 *:min-h-12 *:first:flex-1"><Boton onClick={() => responder(true)}>Sí, me llegó</Boton><Boton variante="peligro" onClick={() => responder(false)}>No me llegó</Boton></div>
          </div>
        </Dialogo>
      )}
    </>
  )
}

function DelDia() {
  const { db, usuario, ahora } = useCuenta()
  const [dia, setDia] = useState(diaLocal(ahora))
  const lista = dia ? domiciliosVisibles(db, usuario).filter((d) => d.creado >= inicioDia(dia) && d.creado <= finDia(dia)) : []
  const suma = (f: (d: (typeof lista)[number]) => number) => pesos(lista.reduce((s, d) => s + f(d), 0))
  return (
    <>
      <div className="flex items-end gap-2"><div className="min-w-0 flex-1 lg:max-w-60"><Texto etiqueta="Día" type="date" valor={dia} alCambiar={setDia} /></div>
        <Boton variante="secundario" icono={FileSpreadsheet} disabled={!lista.length} onClick={() => descargarExcel(`mis domicilios ${dia}`, ['Código', 'Creado', 'Estado', 'Referencia', 'Destinatario', 'Producto COP', 'Domicilio COP', 'Saldo destinatario COP'],
          lista.map((d) => [d.codigo, fechaHora(d.creado), ESTADOS[d.estado], d.referencia, d.destinatario.nombre, d.valorProducto, tarifa(d) ?? 0, saldoDestinatario(db, d.id)]))}>Excel</Boton></div>
      {lista.length > 0 && <Cifras datos={[['Productos', suma((d) => d.valorProducto)], ['Domicilios', suma((d) => tarifa(d) ?? 0)], ['Por cobrar', suma((d) => saldoDestinatario(db, d.id))]]} />}
      <Paginas items={lista} clave={dia} etiqueta="Domicilios del día" icono={ICONO.domicilios} vacio="No hay domicilios ese día." llave={(d) => d.id}>
        {(d) => <Fila a={`/domicilio/${d.id}`} icono={ICONO_ESTADO[d.estado]} tono={TONO_ESTADO[d.estado]} titulo={`${d.codigo} · ${d.destinatario.nombre}`} detalle={`${ESTADOS[d.estado]} · envío ${tarifa(d) === null ? 'sin precio' : pesos(tarifa(d)!)}`} despues={<span className="font-semibold tabular-nums">{pesos(d.valorProducto)}</span>} />}
      </Paginas>
    </>
  )
}
