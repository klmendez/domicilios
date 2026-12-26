import { FileSpreadsheet } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { nombreEmprendimiento, nombreMovil, nombreZona, saldoDestinatario, tarifa } from '../../dominio/consultas'
import { useCuenta } from '../../datos/sesion'
import { Boton, Cifras, Estado, Lista, Pagina, Superficie, Tabla, Texto, Vacio } from '../../ui/base'
import { descargarExcel } from '../../ui/excel'
import { ESTADOS, diaLocal, fechaHora, finDia, inicioDia, pesos } from '../../ui/formato'
import { ICONO } from '../../ui/iconos'

export function Reportes() {
  const { db, ahora } = useCuenta()
  const [desde, setDesde] = useState(diaLocal(ahora - 7 * 86_400_000))
  const [hasta, setHasta] = useState(diaLocal(ahora))
  const [emprendimiento, setEmprendimiento] = useState('')
  const [movil, setMovil] = useState('')
  const [estado, setEstado] = useState('')
  const pagado = (id: string, e: 'verificado' | 'informado') => db.pagos.filter((p) => p.domicilioId === id && p.estado === e).reduce((s, p) => s + p.importe, 0)
  const filas = db.domicilios
    .map((d) => ({ d, movilId: db.asignaciones.filter((a) => a.domicilioId === d.id).at(-1)?.movilId }))
    .filter(({ d, movilId }) =>
      (!desde || d.creado >= inicioDia(desde)) && (!hasta || d.creado <= finDia(hasta)) &&
      (!emprendimiento || d.emprendimientoId === emprendimiento) && (!movil || movilId === movil) && (!estado || d.estado === estado))
    .map(({ d, movilId }) => ({
      d, movil: movilId ? nombreMovil(db, movilId) : '', tarifa: tarifa(d) ?? 0,
      verificado: pagado(d.id, 'verificado'), informado: pagado(d.id, 'informado'), saldo: saldoDestinatario(db, d.id),
    }))
  const suma = (f: (x: (typeof filas)[number]) => number) => filas.reduce((s, x) => s + f(x), 0)
  const entregados = filas.filter((x) => x.d.estado === 'entregado')
  const cifras: [string, string][] = [
    ['Servicios', String(filas.length)], ['Entregados', String(entregados.length)],
    ['Domicilios entregados', pesos(entregados.reduce((s, x) => s + x.tarifa, 0))],
    ['Pagos verificados', pesos(suma((x) => x.verificado))], ['Pagos por verificar', pesos(suma((x) => x.informado))],
  ]
  return (
    <Pagina titulo="Reportes" acciones={<Boton variante="secundario" icono={FileSpreadsheet} disabled={!filas.length} onClick={() => descargarExcel(`domicilios ${desde} a ${hasta}`,
        ['Código', 'Creado', 'Estado', 'Emprendimiento', 'Referencia', 'Zona', 'Móvil', 'Producto COP', 'Domicilio COP', 'Verificado COP', 'Por verificar COP', 'Saldo destinatario COP'],
        filas.map((x) => [x.d.codigo, fechaHora(x.d.creado), ESTADOS[x.d.estado], nombreEmprendimiento(db, x.d.emprendimientoId), x.d.referencia, nombreZona(db, x.d.zonaId), x.movil, x.d.valorProducto, x.tarifa, x.verificado, x.informado, x.saldo]))}>Descargar Excel</Boton>}>
      <Superficie>
        <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Texto etiqueta="Desde" type="date" valor={desde} alCambiar={setDesde} />
          <Texto etiqueta="Hasta" type="date" valor={hasta} alCambiar={setHasta} />
          <Lista etiqueta="Emprendimiento" valor={emprendimiento} alCambiar={setEmprendimiento} opciones={[['', 'Todos'], ...db.emprendimientos.map((e): [string, string] => [e.id, e.nombre])]} />
          <Lista etiqueta="Móvil" valor={movil} alCambiar={setMovil} opciones={[['', 'Todos'], ...db.moviles.map((m): [string, string] => [m.id, m.codigo])]} />
          <Lista etiqueta="Estado" valor={estado} alCambiar={setEstado} opciones={{ '': 'Todos', ...ESTADOS }} />
        </div>
        <div className="mb-5 border-t border-borde pt-4"><Cifras datos={cifras} /></div>
        {!filas.length ? <Vacio icono={ICONO.reportes}>No hay servicios con esos filtros.</Vacio> : (
          <Tabla columnas={[{ t: 'Código' }, { t: 'Estado' }, { t: 'Emprendimiento' }, { t: 'Móvil' }, { t: 'Producto', num: true }, { t: 'Domicilio', num: true }, { t: 'Verificado', num: true }, { t: 'Saldo', num: true }]}
            filas={filas.map((x) => ({ id: x.d.id, celdas: [<Link className="inline-flex items-center font-semibold text-azul max-lg:min-h-11 lg:py-1" to={`/domicilio/${x.d.id}`}>{x.d.codigo}</Link>, <Estado de={x.d.estado} />, nombreEmprendimiento(db, x.d.emprendimientoId), x.movil || '—', ...[x.d.valorProducto, x.tarifa, x.verificado, x.saldo].map(pesos)] }))}
            total={['Total', '', '', '', ...[suma((x) => x.d.valorProducto), suma((x) => x.tarifa), suma((x) => x.verificado), suma((x) => x.saldo)].map(pesos)]} />
        )}
      </Superficie>
    </Pagina>
  )
}
