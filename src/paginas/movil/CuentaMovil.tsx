// La plata del domiciliario: la cuota del día, lo que les debe a los negocios y lo que ganó.
import { FileSpreadsheet, HandCoins, History, Phone, Wallet } from 'lucide-react'
import { useState } from 'react'
import { cuotaDeHoy, historialMovil, porRendir, tieneAcceso } from '../../dominio/consultas'
import type { Medio, PorRendir } from '../../dominio/tipos'
import { useCuenta } from '../../datos/sesion'
import { Boton, Cifras, Dialogo, Estado, Nota, Opciones, Texto } from '../../ui/base'
import { resumenCuota } from '../../ui/cuota'
import { descargarExcel } from '../../ui/excel'
import { ESTADOS, MEDIOS, diaLocal, fechaHora, inicioDia, pesos } from '../../ui/formato'
import { ICONO } from '../../ui/iconos'
import { Exito, Fila, Paginas, Redondo, Secciones } from '../../ui/pantalla'

const DIA = 86_400_000
const suma = (l: { importe: number }[]) => l.reduce((s, x) => s + x.importe, 0)

export function CuentaMovil() {
  const { db, usuario, ahora } = useCuenta()
  const debe = porRendir(db, usuario.id), historial = historialMovil(db, usuario.id)
  const hoy = historial.filter((h) => h.cerrada >= inicioDia(diaLocal(ahora))).reduce((s, h) => s + h.ganado, 0)
  return (
    <Secciones titulo="Mis cuentas" base="/cuenta" resumen={<div className="superficie"><Cifras datos={[['Ganaste hoy', pesos(hoy)], ['Por entregar a negocios', pesos(suma(debe))]]} /></div>} partes={[
      { ruta: 'cuota', texto: 'Cuota de hoy', icono: Wallet, detalle: resumenCuota(db, usuario.id, ahora), ancho: 'forma', elemento: <MiCuota /> },
      { ruta: 'negocios', texto: 'Por entregar', icono: HandCoins, detalle: debe.length ? pesos(suma(debe)) : 'Nada pendiente', n: new Set(debe.map((x) => x.emprendimientoId)).size, elemento: <PorEntregar lista={debe} /> },
      { ruta: 'historial', texto: 'Ganancias', icono: History, detalle: historial.length === 1 ? '1 servicio' : `${historial.length} servicios`, elemento: <Ganancias /> },
    ]} />
  )
}

function MiCuota() {
  const { db, usuario, ahora, hacer } = useCuenta()
  const [medio, setMedio] = useState<Medio>('efectivo')
  const [referencia, setReferencia] = useState('')
  const valor = db.configuracion.cuotaDiaria, c = cuotaDeHoy(db, usuario.id, ahora)
  if (!valor) return <Exito titulo="Hoy no se cobra cuota">Puedes recibir solicitudes sin pagar.</Exito>
  if (c?.estado === 'informada') return <Exito tono="ambar" titulo="La central está revisando tu pago">Avisaste {pesos(c.importe)} en {c.medio === 'efectivo' || c.medio === 'transferencia' ? MEDIOS[c.medio].toLowerCase() : MEDIOS[c.medio]}. {tieneAcceso(db, usuario.id, ahora) ? 'Ya puedes recibir solicitudes.' : 'Cuando lo confirme te llegan solicitudes.'}</Exito>
  if (c?.estado === 'pagada') return <Exito titulo="Cuota de hoy al día">Pagaste {pesos(c.importe)}. Puedes recibir solicitudes hasta la medianoche.</Exito>
  if (c?.estado === 'habilitada') return <Exito titulo="La central te habilitó por hoy">Puedes recibir solicitudes hasta la medianoche.</Exito>
  return (
    <form className="flex grow flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void hacer('pagarCuota', { medio, referencia }, 'Avisamos a la central.') }}>
      <div><p className="text-sm text-suave">Para recibir solicitudes hoy</p><p className="importe text-[1.75rem] leading-9">{pesos(valor)}</p></div>
      {c?.estado === 'rechazada' && <Nota tono="rojo">Hoy no tienes acceso: la central no encontró tu pago o lo retiró. Llámala o avisa de nuevo.</Nota>}
      <Opciones etiqueta="¿Cómo le pagaste a la central?" columnas valor={medio} alCambiar={setMedio} opciones={(Object.keys(MEDIOS) as Medio[]).map((v) => ({ v, t: MEDIOS[v] }))} />
      {medio !== 'efectivo' && <Texto etiqueta="Referencia del pago" required autoComplete="off" valor={referencia} alCambiar={setReferencia} />}
      <Nota>Primero págale a la central y luego avisa aquí. Mientras tanto puedes terminar los servicios que ya llevas.</Nota>
      <Boton type="submit" className="mt-auto min-h-12 lg:mt-2 lg:min-h-11">Ya pagué {pesos(valor)}</Boton>
    </form>
  )
}

function PorEntregar({ lista }: { lista: PorRendir[] }) {
  const { hacer } = useCuenta()
  const [abierto, setAbierto] = useState<string | null>(null)
  const negocios = [...new Set(lista.map((x) => x.emprendimientoId))].map((id) => ({ id, pedidos: lista.filter((x) => x.emprendimientoId === id) }))
  const n = negocios.find((x) => x.id === abierto), total = n ? suma(n.pedidos) : 0
  return (
    <>
      <Paginas items={negocios} etiqueta="Por entregar a los negocios" icono={HandCoins} vacio="No tienes plata de ningún negocio." llave={(x) => x.id}>
        {(x) => <Fila alTocar={() => setAbierto(x.id)} antes={<Redondo icono={ICONO.emprendimientos} />} titulo={x.pedidos[0].negocio} detalle={x.pedidos.length === 1 ? x.pedidos[0].codigo : `${x.pedidos.length} pedidos`} despues={<span className="importe text-base">{pesos(suma(x.pedidos))}</span>} />}
      </Paginas>
      {n && (
        <Dialogo titulo={n.pedidos[0].negocio} alCerrar={() => setAbierto(null)}>
          <div className="flex min-h-full flex-col gap-4">
            <div><p className="text-sm text-suave">Entrégale por sus productos</p><p className="importe text-[1.75rem] leading-9">{pesos(total)}</p></div>
            <div className="flex items-center justify-between gap-3"><p className="min-w-0 font-medium">{n.pedidos[0].direccion}</p><a href={`tel:${n.pedidos[0].telefono.replace(/\s/g, '')}`} aria-label={`Llamar a ${n.pedidos[0].negocio}`} className="grid size-12 shrink-0 place-items-center rounded-full bg-azul-claro text-azul"><Phone size={20} strokeWidth={2} aria-hidden /></a></div>
            <dl className="lista">{n.pedidos.map((x) => <div key={x.domicilioId} className="flex min-h-12 items-center justify-between gap-4"><dt>{x.codigo}</dt><dd className="font-semibold tabular-nums">{pesos(x.importe)}</dd></div>)}</dl>
            <Nota>El domicilio es tuyo: ya no está en este total. El negocio confirma que recibió la plata.</Nota>
            <Boton className="mt-auto min-h-12" onClick={async () => { if (await hacer('pagarAlNegocio', { emprendimientoId: n.id, esperado: total }, 'El negocio lo confirmará.')) setAbierto(null) }}>Ya le entregué {pesos(total)}</Boton>
          </div>
        </Dialogo>
      )}
    </>
  )
}

function Ganancias() {
  const { db, usuario, ahora } = useCuenta()
  const lista = historialMovil(db, usuario.id)
  const desde = (t: number) => pesos(lista.filter((h) => h.cerrada >= t).reduce((s, h) => s + h.ganado, 0))
  const hoy = inicioDia(diaLocal(ahora))
  return (
    <>
      <div className="flex items-end justify-between gap-3"><Cifras datos={[['Hoy', desde(hoy)], ['Últimos 7 días', desde(hoy - 6 * DIA)]]} />
        <Boton variante="secundario" icono={FileSpreadsheet} disabled={!lista.length} onClick={() => descargarExcel('mis servicios', ['Código', 'Estado', 'Zona', 'Terminado', 'Ganado COP', 'Recaudado COP'], lista.map((h) => [h.codigo, ESTADOS[h.estado], h.zona, fechaHora(h.cerrada), h.ganado, h.recaudado]))}>Excel</Boton></div>
      <Paginas items={lista} etiqueta="Ganancias" icono={History} vacio="Aún no terminas servicios." llave={(h) => h.id}>
        {(h) => <Fila titulo={<span className="flex items-center gap-2">{h.codigo}<Estado de={h.estado} /></span>} detalle={`${h.zona} · ${fechaHora(h.cerrada)}`} despues={<span className="font-semibold tabular-nums">{pesos(h.ganado)}</span>} />}
      </Paginas>
    </>
  )
}
