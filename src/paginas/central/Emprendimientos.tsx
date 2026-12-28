import { useState } from 'react'
import { Navigate, Route, Routes, useParams } from 'react-router-dom'
import { porRendirDe, tienePermiso } from '../../dominio/consultas'
import { useCuenta } from '../../datos/sesion'
import { Datos, Telefono } from '../../ui/base'
import { BotonesCuenta, InsigniaCuenta } from '../../ui/EstadoCuenta'
import { pesos } from '../../ui/formato'
import { ICONO } from '../../ui/iconos'
import { Buscar, Filtrar } from '../../ui/ListaDomicilios'
import { Acciones, Avatar, Fila, Filas, Paginas, Pantalla } from '../../ui/pantalla'

export const Emprendimientos = ({ volver }: { volver?: string }) => <Routes><Route index element={<Directorio volver={volver} />} /><Route path=":id" element={<Perfil />} /></Routes>

function Directorio({ volver }: { volver?: string }) {
  const { db } = useCuenta()
  const [q, setQ] = useState('')
  const [ver, setVer] = useState('')
  const lista = db.emprendimientos.map((e) => ({ e, u: db.usuarios.find((x) => x.id === e.id)! }))
    .filter(({ e, u }) => `${e.nombre} ${u.nombre} ${u.telefono}`.toLowerCase().includes(q.trim().toLowerCase()) && (ver === 'invitados' ? u.invitado : !u.invitado && (!ver || u.estado === ver)))
    .sort((a, b) => Number(b.u.estado === 'pendiente') - Number(a.u.estado === 'pendiente') || a.e.nombre.localeCompare(b.e.nombre, 'es'))
  return (
    <Pantalla titulo="Emprendimientos" volver={volver}>
      <div className="flex gap-2"><Buscar etiqueta="Buscar un negocio" valor={q} alCambiar={setQ} /><Filtrar etiqueta="Estado de la cuenta" className="w-32" valor={ver} alCambiar={setVer} opciones={{ '': 'Todos', pendiente: 'Pendientes', aprobada: 'Aprobados', suspendida: 'Suspendidos', invitados: 'Invitados' }} /></div>
      <Paginas items={lista} clave={q + ver} etiqueta="Emprendimientos" icono={ICONO.emprendimientos} vacio="Ningún negocio coincide." llave={(x) => x.e.id}>
        {({ e, u }) => <div data-negocio={e.nombre} className="grid"><Fila a={`/emprendimientos/${e.id}`} antes={<Avatar nombre={e.nombre} />} titulo={e.nombre} detalle={e.punto.direccion} despues={<InsigniaCuenta u={u} />} /></div>}
      </Paginas>
    </Pantalla>
  )
}

function Perfil() {
  const { id } = useParams()
  const { db, usuario } = useCuenta()
  const e = db.emprendimientos.find((x) => x.id === id)
  if (!e) return <Navigate to="/emprendimientos" replace />
  const u = db.usuarios.find((x) => x.id === e.id)!
  // Lo cobrado por sus productos que los domiciliarios todavía no le entregan. No pasa por la central.
  const porRecibir = db.domicilios.filter((d) => d.emprendimientoId === e.id).reduce((s, d) => s + porRendirDe(db, d), 0)
  return (
    <Pantalla titulo={e.nombre} volver="/emprendimientos" acciones={<InsigniaCuenta u={u} />} pie={tienePermiso(usuario, 'cuentas') && <Acciones><BotonesCuenta u={u} /></Acciones>}>
      <Datos filas={[...(u.invitado ? [['Tipo', 'Invitado, sin cuenta'] as [string, string]] : [['Responsable', u.nombre] as [string, string]]), ['Teléfono', <Telefono n={u.telefono} />], ...(u.invitado ? [] : [['Correo', u.correo] as [string, string]]), ['Dirección', e.punto.direccion], ['Pedidos', String(db.domicilios.filter((d) => d.emprendimientoId === e.id).length)]]} />
      {porRecibir > 0 && <Filas etiqueta="Más del negocio"><Fila icono={ICONO.recaudos} titulo="Lo tienen los móviles" detalle="Productos ya cobrados" despues={<span className="font-semibold tabular-nums">{pesos(porRecibir)}</span>} /></Filas>}
    </Pantalla>
  )
}
