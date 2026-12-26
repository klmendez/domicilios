import { FileSpreadsheet } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { domiciliosVisibles, saldoContraparte, saldoDestinatario, tarifa } from '../../dominio/consultas'
import { useCuenta } from '../../datos/sesion'
import { Boton, Estado, Pagina, Superficie, Tabla, Texto, Vacio } from '../../ui/base'
import { Liquidaciones, Movimientos, Saldo } from '../../ui/Cuentas'
import { descargarExcel } from '../../ui/excel'
import { ESTADOS, diaLocal, fechaHora, finDia, inicioDia, pesos } from '../../ui/formato'

export function Recaudos() {
  const { db, usuario, ahora } = useCuenta()
  const [dia, setDia] = useState(diaLocal(ahora))
  const saldo = saldoContraparte(db, 'emprendimiento', usuario.id)
  const delDia = dia ? domiciliosVisibles(db, usuario).filter((d) => d.creado >= inicioDia(dia) && d.creado <= finDia(dia)) : []
  return (
    <Pagina titulo="Recaudos">
      <div className="grid items-start gap-3 lg:gap-5 xl:grid-cols-[1fr_1.4fr]">
        <Superficie><Saldo saldo={saldo} /><div className="mt-2 border-t border-borde"><Movimientos db={db} tipo="emprendimiento" id={usuario.id} /></div></Superficie>
        <div className="grid gap-3 lg:gap-5">
          <Superficie>
            <div className="mb-3 flex items-end justify-between gap-3">
              <Texto etiqueta="Cuentas del día" type="date" valor={dia} alCambiar={setDia} />
              <Boton variante="secundario" icono={FileSpreadsheet} disabled={!delDia.length} onClick={() => descargarExcel(`mis domicilios ${dia}`, ['Código', 'Creado', 'Estado', 'Referencia', 'Destinatario', 'Producto COP', 'Domicilio COP', 'Saldo destinatario COP'],
                delDia.map((d) => [d.codigo, fechaHora(d.creado), ESTADOS[d.estado], d.referencia, d.destinatario.nombre, d.valorProducto, tarifa(d) ?? 0, saldoDestinatario(db, d.id)]))}>Excel</Boton>
            </div>
            {!delDia.length ? <Vacio>No hay domicilios ese día.</Vacio> : (
              <Tabla columnas={[{ t: 'Código' }, { t: 'Estado' }, { t: 'Producto', num: true }, { t: 'Domicilio', num: true }, { t: 'Por cobrar', num: true }]}
                filas={delDia.map((d) => ({ id: d.id, celdas: [<Link className="inline-flex items-center font-semibold text-azul max-lg:min-h-11 lg:py-1" to={`/domicilio/${d.id}`}>{d.codigo}</Link>, <Estado de={d.estado} />, pesos(d.valorProducto), pesos(tarifa(d) ?? 0), pesos(saldoDestinatario(db, d.id))] }))} />
            )}
          </Superficie>
          <Superficie titulo="Liquidaciones"><Liquidaciones lista={db.liquidaciones.filter((l) => l.contraparteId === usuario.id)} /></Superficie>
        </div>
      </div>
    </Pagina>
  )
}
