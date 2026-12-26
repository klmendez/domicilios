import { useState } from 'react'
import { useCuenta } from '../../datos/sesion'
import { Lista, Pagina, Superficie, Tabla, Vacio } from '../../ui/base'
import { fechaHora } from '../../ui/formato'
import { ICONO } from '../../ui/iconos'

export function Auditoria() {
  const { db } = useCuenta()
  const [accion, setAccion] = useState('')
  const lista = db.auditoria.filter((r) => !accion || r.accion === accion).reverse().slice(0, 200)
  return (
    <Pagina titulo="Auditoría" detalle="Últimos 200 cambios de precio, estado, permisos y dinero.">
      <Superficie>
        <div className="mb-4 max-w-56"><Lista etiqueta="Tipo de cambio" valor={accion} alCambiar={setAccion} opciones={[['', 'Todos'], ...[...new Set(db.auditoria.map((r) => r.accion))].sort().map((a): [string, string] => [a, a])]} /></div>
        {!lista.length ? <Vacio icono={ICONO.auditoria}>No hay registros.</Vacio> : (
          <Tabla columnas={[{ t: 'Detalle' }, { t: 'Tipo' }, { t: 'Quién' }, { t: 'Fecha' }]} filas={lista.map((r) => ({ id: r.id, celdas: [<span className="font-medium">{r.detalle}</span>, r.accion, r.actor, <span className="whitespace-nowrap">{fechaHora(r.fecha)}</span>] }))} />
        )}
      </Superficie>
    </Pagina>
  )
}
