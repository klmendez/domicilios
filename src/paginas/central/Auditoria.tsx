import { useState } from 'react'
import type { RegistroAuditoria } from '../../dominio/tipos'
import { useCuenta } from '../../datos/sesion'
import { Datos, Dialogo } from '../../ui/base'
import { fechaHora } from '../../ui/formato'
import { ICONO } from '../../ui/iconos'
import { Buscar, Filtrar } from '../../ui/ListaDomicilios'
import { Fila, Paginas, Pantalla } from '../../ui/pantalla'

export function Auditoria({ volver }: { volver?: string }) {
  const { db } = useCuenta()
  const [accion, setAccion] = useState('')
  const [q, setQ] = useState('')
  const [ver, setVer] = useState<RegistroAuditoria | null>(null)
  const lista = db.auditoria.filter((r) => (!accion || r.accion === accion) && `${r.detalle} ${r.actor}`.toLowerCase().includes(q.trim().toLowerCase())).reverse()
  return (
    <Pantalla titulo="Auditoría" volver={volver} ancho="todo">
      <div className="flex gap-2 lg:max-w-2xl"><Buscar etiqueta="Buscar un cambio" valor={q} alCambiar={setQ} /><Filtrar etiqueta="Tipo de cambio" className="w-36" valor={accion} alCambiar={setAccion} opciones={[['', 'Todos'], ...[...new Set(db.auditoria.map((r) => r.accion))].sort().map((a): [string, string] => [a, a])]} /></div>
      <Paginas items={lista} clave={accion + q} etiqueta="Cambios" icono={ICONO.auditoria} vacio="No hay registros." llave={(r) => r.id}>
        {(r) => <Fila alTocar={() => setVer(r)} titulo={r.detalle} detalle={`${r.actor} · ${fechaHora(r.fecha)}`} despues={<span className="text-sm text-suave max-lg:hidden">{r.accion}</span>} />}
      </Paginas>
      {ver && <Dialogo titulo="Cambio registrado" alCerrar={() => setVer(null)}><Datos filas={[['Detalle', ver.detalle], ['Tipo', ver.accion], ['Quién', ver.actor], ['Fecha', fechaHora(ver.fecha)]]} /></Dialogo>}
    </Pantalla>
  )
}
