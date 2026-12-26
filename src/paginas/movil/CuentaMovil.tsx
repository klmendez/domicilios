import { FileSpreadsheet, HandCoins } from 'lucide-react'
import { useState } from 'react'
import { historialMovil, saldoContraparte } from '../../dominio/consultas'
import type { Medio } from '../../dominio/tipos'
import { useCuenta } from '../../datos/sesion'
import { Boton, Dialogo, Dinero, Estado, Insignia, Lista, Pagina, Superficie, Texto, Vacio } from '../../ui/base'
import { Liquidaciones, Movimientos, Saldo } from '../../ui/Cuentas'
import { descargarExcel } from '../../ui/excel'
import { ESTADOS, MEDIOS, fechaHora, pesos } from '../../ui/formato'
import { ICONO } from '../../ui/iconos'

export function CuentaMovil() {
  const { db, usuario } = useCuenta()
  const [entrega, setEntrega] = useState(false)
  const saldo = saldoContraparte(db, 'movil', usuario.id)
  const historial = historialMovil(db, usuario.id)
  const entregas = db.entregas.filter((e) => e.movilId === usuario.id && e.estado !== 'verificado')
  return (
    <Pagina estrecha titulo="Cuentas">
      <div className="grid items-start gap-3 lg:grid-cols-2 lg:gap-5">
        <Superficie>
          <div className="flex flex-wrap items-end justify-between gap-3"><Saldo saldo={saldo} /><Boton icono={HandCoins} onClick={() => setEntrega(true)}>Informar entrega de dinero</Boton></div>
          <div className="mt-3 divide-y divide-borde border-t border-borde">
            {entregas.map((e) => <p key={e.id} className="flex items-center justify-between gap-2 py-2.5"><span>Entregaste {pesos(e.importe)} · {MEDIOS[e.medio]}</span><Insignia tono={e.estado === 'informado' ? 'ambar' : 'rojo'}>{e.estado === 'informado' ? 'Por verificar' : 'Rechazada'}</Insignia></p>)}
            <Movimientos db={db} tipo="movil" id={usuario.id} />
          </div>
        </Superficie>
        <div className="grid gap-3 lg:gap-5">
          <Superficie titulo="Liquidaciones"><Liquidaciones lista={db.liquidaciones.filter((l) => l.contraparteId === usuario.id)} /></Superficie>
          <Superficie titulo="Servicios terminados" accion={historial.length > 0 && <Boton variante="texto" icono={FileSpreadsheet} className="-mr-2" onClick={() => descargarExcel('mis servicios', ['Código', 'Estado', 'Zona', 'Terminado', 'Recaudado COP'], historial.map((h) => [h.codigo, ESTADOS[h.estado], h.zona, fechaHora(h.cerrada), h.recaudado]))}>Excel</Boton>}>
            {!historial.length && <Vacio icono={ICONO.domicilios}>Aún no terminas servicios.</Vacio>}
            <ul className="divide-y divide-borde">{historial.map((h) => <li key={h.id} className="flex items-center justify-between gap-3 py-2.5"><span className="min-w-0"><span className="font-semibold">{h.codigo}</span> · {h.zona}<span className="block text-sm text-suave">{fechaHora(h.cerrada)} · recaudo {pesos(h.recaudado)}</span></span><Estado de={h.estado} /></li>)}</ul>
          </Superficie>
        </div>
      </div>
      {entrega && <EntregarDinero saldo={saldo} alCerrar={() => setEntrega(false)} />}
    </Pagina>
  )
}

function EntregarDinero({ saldo, alCerrar }: { saldo: number; alCerrar: () => void }) {
  const { hacer } = useCuenta()
  const [importe, setImporte] = useState<number | null>(saldo > 0 ? saldo : null)
  const [medio, setMedio] = useState<Medio>('efectivo')
  const [referencia, setReferencia] = useState('')
  return (
    <Dialogo titulo="Informar entrega de dinero" alCerrar={alCerrar}>
      <form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); if (importe && (await hacer('informarEntregaDinero', { importe, medio, referencia }, 'Caja verificará la entrega.'))) alCerrar() }}>
        <Dinero etiqueta="Valor" required valor={importe} alCambiar={setImporte} />
        <Lista etiqueta="Medio" valor={medio} alCambiar={setMedio} opciones={MEDIOS} />
        {medio !== 'efectivo' && <Texto etiqueta="Referencia" required valor={referencia} alCambiar={setReferencia} />}
        <Boton type="submit" disabled={!importe}>Informar a caja</Boton>
      </form>
    </Dialogo>
  )
}
