// Saldos, movimientos y liquidaciones de una contraparte: los usan caja, móvil y emprendimiento.
import { CircleCheck, Receipt, Wallet } from 'lucide-react'
import { movimientosPendientes, nombreContraparte } from '../dominio/consultas'
import type { Db, Liquidacion, TipoContraparte } from '../dominio/tipos'
import { useCuenta } from '../datos/sesion'
import { Insignia, TONOS } from './base'
import { fechaHora, pesos } from './formato'
import { ICONO } from './iconos'
import { Fila, Paginas, Redondo } from './pantalla'

/** Explica un saldo con palabras, desde el punto de vista de quien lo lee. */
export function textoSaldo(saldo: number, contraparte: string | null) {
  if (saldo === 0) return 'Cuentas al día'
  if (contraparte === null) return saldo > 0 ? 'Debes a la central' : 'La central te debe'
  return saldo > 0 ? `${contraparte} debe a la central` : `La central debe a ${contraparte}`
}
export const Saldo = ({ saldo }: { saldo: number }) => (
  <div className="flex min-w-0 items-center gap-3">
    <Redondo icono={saldo === 0 ? CircleCheck : Wallet} className={`size-12! ${TONOS[saldo === 0 ? 'verde' : saldo > 0 ? 'naranja' : 'azul']}`} />
    <div className="min-w-0"><p className="text-sm text-suave">{textoSaldo(saldo, null)}</p><p className="importe text-[1.75rem] leading-8">{pesos(Math.abs(saldo))}</p></div>
  </div>
)

/** Movimientos como extracto: el signo se explica con palabras, no solo con color. */
export function Movimientos({ db, tipo, id, minimo }: { db: Db; tipo: TipoContraparte; id: string; minimo?: number }) {
  return (
    <Paginas items={[...movimientosPendientes(db, tipo, id)].reverse()} alto={3.75} minimo={minimo} etiqueta="Movimientos" icono={ICONO.recaudos} vacio="No hay movimientos por liquidar." llave={(m) => m.id}>
      {(m) => <Fila titulo={<span className="font-medium">{m.concepto}</span>} detalle={fechaHora(m.fecha)}
        despues={<span className="shrink-0 text-right font-semibold tabular-nums">{pesos(Math.abs(m.importe))}<span className={`block text-xs font-medium ${m.importe > 0 ? 'text-naranja-texto' : 'text-verde-texto'}`}>{m.importe > 0 ? 'debe a la central' : 'a favor'}</span></span>} />}
    </Paginas>
  )
}

export function Liquidaciones({ lista, conNombre }: { lista: Liquidacion[]; conNombre?: boolean }) {
  const { db } = useCuenta()
  return (
    <Paginas items={[...lista].reverse()} etiqueta="Liquidaciones" icono={Receipt} vacio="Aún no hay liquidaciones." llave={(l) => l.id}>
      {(l) => <Fila a={`/liquidacion/${l.id}`} icono={Receipt} etiqueta={`Comprobante ${l.codigo}`} titulo={<>{l.codigo}{conNombre && ` · ${nombreContraparte(db, l.contraparte, l.contraparteId)}`}</>} detalle={`${fechaHora(l.fecha)} · ${pesos(l.pagado)}`}
        despues={l.diferencia !== 0 && <Insignia tono="ambar" icono={ICONO.novedades}>Dif. {pesos(l.diferencia)}</Insignia>} />}
    </Paginas>
  )
}
