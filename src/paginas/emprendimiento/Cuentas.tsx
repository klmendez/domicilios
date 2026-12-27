import { CalendarDays, FileSpreadsheet, HandCoins } from 'lucide-react'
import { useState } from 'react'
import { domiciliosVisibles, movimientosPendientes, saldoContraparte, saldoDestinatario, tarifa } from '../../dominio/consultas'
import { useCuenta } from '../../datos/sesion'
import { Boton, Cifras, Datos, Nota, TONO_ESTADO, Texto } from '../../ui/base'
import { Liquidaciones, Movimientos, Saldo } from '../../ui/Cuentas'
import { descargarExcel } from '../../ui/excel'
import { ESTADOS, diaLocal, fecha, fechaHora, finDia, inicioDia, pesos } from '../../ui/formato'
import { ICONO, ICONO_ESTADO } from '../../ui/iconos'
import { Fila, Paginas, Pantalla, Secciones } from '../../ui/pantalla'

export function Cuentas() {
  const { db, usuario } = useCuenta()
  const saldo = saldoContraparte(db, 'emprendimiento', usuario.id)
  const mias = db.liquidaciones.filter((l) => l.contraparteId === usuario.id)
  const hoy = domiciliosVisibles(db, usuario).filter((d) => d.creado >= inicioDia(diaLocal(Date.now()))).length
  return (
    <Secciones titulo="Mis cuentas" base="/cuentas" resumen={<div className="superficie"><Saldo saldo={saldo} /></div>} partes={[
      { ruta: 'movimientos', texto: 'Movimientos', icono: HandCoins, detalle: `${movimientosPendientes(db, 'emprendimiento', usuario.id).length} por liquidar`, elemento: <><div className="superficie"><Saldo saldo={saldo} /></div><Movimientos db={db} tipo="emprendimiento" id={usuario.id} /></> },
      { ruta: 'dia', texto: 'Cuentas del día', icono: CalendarDays, detalle: `${hoy} ${hoy === 1 ? 'domicilio' : 'domicilios'} hoy`, elemento: <DelDia /> },
      { ruta: 'liquidaciones', texto: 'Liquidaciones', icono: ICONO.liquidaciones, detalle: mias.length ? `${mias.length} ${mias.length === 1 ? 'comprobante' : 'comprobantes'}` : 'Aún no hay', elemento: <Liquidaciones lista={mias} /> },
    ]} />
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

export function PlanComercial() {
  const { db, usuario } = useCuenta()
  const a = db.emprendimientos.find((e) => e.id === usuario.id)!.acuerdo
  return (
    <Pantalla titulo="Plan comercial" volver="/perfil">
      {!a?.activo ? <Nota>No tienes cobros fijos activos. Solo se liquidan tus domicilios.</Nota> : <Datos filas={[
        ['Mensualidad', a.mensualidad ? pesos(a.mensualidad) : 'No aplica'],
        ['Comisión', a.comisionPct ? `${a.comisionPct.toLocaleString('es-CO')} % del ${a.baseComision === 'domicilio' ? 'domicilio' : 'producto'}` : 'No aplica'],
        ['Vigente desde', fecha(a.vigenteDesde)],
      ]} />}
      <p className="text-sm text-suave">La central define estos valores contigo. Los cobros aparecen en tus movimientos.</p>
    </Pantalla>
  )
}
