// Saldos, movimientos y comprobantes de una contraparte: los usan caja, móvil y emprendimiento.
import { Printer, Receipt } from 'lucide-react'
import { useState } from 'react'
import { movimientosPendientes, nombreContraparte } from '../dominio/consultas'
import type { Db, Liquidacion, TipoContraparte } from '../dominio/tipos'
import { useCuenta } from '../datos/sesion'
import { Boton, Datos, Dialogo, Insignia, Tabla, Vacio } from './base'
import { fecha, fechaHora, pesos } from './formato'
import { ICONO } from './iconos'

/** Explica un saldo con palabras, desde el punto de vista de quien lo lee. */
export function textoSaldo(saldo: number, contraparte: string | null) {
  if (saldo === 0) return 'Cuentas al día'
  if (contraparte === null) return saldo > 0 ? 'Debes a la central' : 'La central te debe'
  return saldo > 0 ? `${contraparte} debe a la central` : `La central debe a ${contraparte}`
}
export const Saldo = ({ saldo }: { saldo: number }) => (
  <div><p className="text-sm text-suave">{textoSaldo(saldo, null)}</p><p className="importe text-[1.75rem] leading-9">{pesos(Math.abs(saldo))}</p></div>
)

/** Movimientos como extracto: el signo se explica con palabras, no solo con color. */
export function Movimientos({ db, tipo, id }: { db: Db; tipo: TipoContraparte; id: string }) {
  const lista = movimientosPendientes(db, tipo, id)
  if (!lista.length) return <Vacio icono={ICONO.recaudos}>No hay movimientos por liquidar.</Vacio>
  return (
    <ul className="divide-y divide-borde">
      {lista.map((m) => (
        <li key={m.id} className="flex items-start justify-between gap-4 py-2.5">
          <div className="min-w-0"><p>{m.concepto}</p><p className="text-sm text-suave">{fechaHora(m.fecha)}</p></div>
          <p className="shrink-0 text-right font-semibold tabular-nums">{pesos(Math.abs(m.importe))}<span className={`block text-xs font-medium ${m.importe > 0 ? 'text-naranja-texto' : 'text-verde-texto'}`}>{m.importe > 0 ? 'debe a la central' : 'a favor'}</span></p>
        </li>
      ))}
    </ul>
  )
}

export function Liquidaciones({ lista, conNombre }: { lista: Liquidacion[]; conNombre?: boolean }) {
  const { db } = useCuenta()
  const [abierta, setAbierta] = useState<Liquidacion | null>(null)
  if (!lista.length) return <Vacio icono={Receipt}>Aún no hay liquidaciones.</Vacio>
  return (
    <>
      <ul className="divide-y divide-borde">
        {[...lista].reverse().map((l) => (
          <li key={l.id} className="flex items-center justify-between gap-3 py-2.5">
            <div className="min-w-0">
              <p className="font-semibold">{l.codigo}{conNombre && ` · ${nombreContraparte(db, l.contraparte, l.contraparteId)}`}</p>
              <p className="text-sm text-suave">{fechaHora(l.fecha)} · {pesos(l.pagado)}</p>
              {l.diferencia !== 0 && <Insignia tono="ambar" icono={ICONO.novedades}>Diferencia {pesos(l.diferencia)}</Insignia>}
            </div>
            <Boton variante="secundario" onClick={() => setAbierta(l)}>Comprobante</Boton>
          </li>
        ))}
      </ul>
      {abierta && <Comprobante l={abierta} alCerrar={() => setAbierta(null)} />}
    </>
  )
}

function Comprobante({ l, alCerrar }: { l: Liquidacion; alCerrar: () => void }) {
  const { db } = useCuenta()
  const nombre = nombreContraparte(db, l.contraparte, l.contraparteId)
  const movimientos = db.movimientos.filter((m) => m.liquidacionId === l.id)
  return (
    <Dialogo titulo={`Comprobante ${l.codigo}`} alCerrar={alCerrar}>
      <Datos filas={[
        ['Contraparte', nombre], ['Emitido', fechaHora(l.fecha)],
        ['Período', `${fecha(Math.min(...movimientos.map((m) => m.fecha)))} a ${fecha(Math.max(...movimientos.map((m) => m.fecha)))}`],
        [l.esperado >= 0 ? 'Debía entregar' : 'Debía recibir', pesos(Math.abs(l.esperado))],
        [l.esperado >= 0 ? 'Entregó' : 'Recibió', pesos(l.pagado)],
        ['Diferencia', l.diferencia ? `${pesos(l.diferencia)} · ${l.nota}` : 'Sin diferencia'],
      ]} />
      <div className="mt-5"><Tabla columnas={[{ t: 'Concepto' }, { t: 'Valor', num: true }]} filas={movimientos.map((m) => ({ id: m.id, celdas: [m.concepto, pesos(m.importe)] }))} /></div>
      <p className="mt-4 text-sm text-suave">Comprobante interno, sin validez contable.</p>
      <Boton variante="secundario" icono={Printer} className="mt-3 w-full" onClick={() => print()}>Imprimir o guardar en PDF</Boton>
    </Dialogo>
  )
}
