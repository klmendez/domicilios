import { useState } from 'react'
import { Navigate, Route, Routes, useParams } from 'react-router-dom'
import { saldoContraparte, tienePermiso } from '../../dominio/consultas'
import type { Emprendimiento } from '../../dominio/tipos'
import { useCuenta } from '../../datos/sesion'
import { Boton, Casilla, Datos, Dialogo, Dinero, Lista, Telefono, Texto } from '../../ui/base'
import { BotonesCuenta, InsigniaCuenta } from '../../ui/EstadoCuenta'
import { diaLocal, pesos } from '../../ui/formato'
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
  const { db, usuario, ahora, hacer } = useCuenta()
  const [editando, setEditando] = useState(false)
  const e = db.emprendimientos.find((x) => x.id === id)
  if (!e) return <Navigate to="/emprendimientos" replace />
  const u = db.usuarios.find((x) => x.id === e.id)!
  const a = e.acuerdo
  const saldo = saldoContraparte(db, 'emprendimiento', e.id)
  const periodo = diaLocal(ahora).slice(0, 7)
  const cobrada = db.cargos.some((c) => c.emprendimientoId === e.id && c.concepto === 'mensualidad' && c.periodo === periodo)
  const acuerdo = !a?.activo ? 'Sin cobros fijos' : [a.mensualidad && `${pesos(a.mensualidad)} al mes`, a.comisionPct && `${a.comisionPct.toLocaleString('es-CO')} % del ${a.baseComision}`].filter(Boolean).join(' · ') || 'Sin valores'
  const editable = u.estado === 'aprobada' && tienePermiso(usuario, 'configuracion')
  return (
    <Pantalla titulo={e.nombre} volver="/emprendimientos" acciones={<InsigniaCuenta u={u} />} pie={tienePermiso(usuario, 'cuentas') && <Acciones><BotonesCuenta u={u} /></Acciones>}>
      <Datos filas={[...(u.invitado ? [['Tipo', 'Invitado, sin cuenta'] as [string, string]] : [['Responsable', u.nombre] as [string, string]]), ['Teléfono', <Telefono n={u.telefono} />], ...(u.invitado ? [] : [['Correo', u.correo] as [string, string]]), ['Dirección', e.punto.direccion], ['Pedidos', String(db.domicilios.filter((d) => d.emprendimientoId === e.id).length)]]} />
      <Filas etiqueta="Más del negocio">
        {!u.invitado && <Fila alTocar={editable ? () => setEditando(true) : undefined} etiqueta={editable ? 'Editar acuerdo' : undefined} icono={ICONO.liquidaciones} titulo="Comisión y mensualidad" detalle={acuerdo} />}
        {a?.activo && !!a.mensualidad && tienePermiso(usuario, 'caja') && <Fila alTocar={cobrada ? undefined : () => void hacer('cobrarMensualidad', { emprendimientoId: e.id, periodo }, 'Mensualidad cobrada.')} icono={ICONO.reportes} titulo={cobrada ? `Mensualidad ${periodo} cobrada` : `Cobrar mensualidad ${periodo}`} />}
        {tienePermiso(usuario, 'caja') && <Fila a={`/saldo/emprendimiento/${e.id}`} icono={ICONO.recaudos} titulo="Cuenta" detalle={saldo ? (saldo > 0 ? 'Debe a la central' : 'La central le debe') : 'Al día'} despues={<span className="font-semibold tabular-nums">{pesos(Math.abs(saldo))}</span>} />}
      </Filas>
      {editando && <FormAcuerdo e={e} alCerrar={() => setEditando(false)} />}
    </Pantalla>
  )
}

function FormAcuerdo({ e, alCerrar }: { e: Emprendimiento; alCerrar: () => void }) {
  const { hacer } = useCuenta()
  const [mensualidad, setMensualidad] = useState(e.acuerdo?.mensualidad ?? null)
  const [comision, setComision] = useState(e.acuerdo?.comisionPct?.toString() ?? '')
  const [base, setBase] = useState<'' | 'producto' | 'domicilio'>(e.acuerdo?.baseComision ?? '')
  const [activo, setActivo] = useState(e.acuerdo?.activo ?? false)
  return (
    <Dialogo titulo={`Acuerdo con ${e.nombre}`} alCerrar={alCerrar}>
      <form className="grid gap-4" onSubmit={async (ev) => {
        ev.preventDefault()
        if (await hacer('guardarAcuerdo', { emprendimientoId: e.id, acuerdo: { mensualidad, comisionPct: comision === '' ? null : Number(comision), baseComision: base || null, activo } }, 'Acuerdo guardado.')) alCerrar()
      }}>
        <Dinero etiqueta="Mensualidad" valor={mensualidad} alCambiar={setMensualidad} />
        <Texto etiqueta="Comisión por entrega (%)" type="number" min={0} max={100} step="0.1" valor={comision} alCambiar={setComision} />
        <Lista etiqueta="La comisión se calcula sobre" valor={base} alCambiar={setBase} opciones={{ '': 'Sin definir', producto: 'Valor del producto', domicilio: 'Valor del domicilio' }} />
        <Casilla etiqueta="Activar estos cobros" valor={activo} alCambiar={setActivo} />
        <Boton type="submit">Guardar acuerdo</Boton>
      </form>
    </Dialogo>
  )
}
