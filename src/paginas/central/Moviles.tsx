import { FileCheck2, Star } from 'lucide-react'
import { useState } from 'react'
import { Link, Navigate, Route, Routes, useParams } from 'react-router-dom'
import { cuposUsados, estadoMovil, cuotaDeHoy, serviciosActivos, tienePermiso } from '../../dominio/consultas'
import type { DocumentoMovil, Movil, Usuario } from '../../dominio/tipos'
import { useCuenta } from '../../datos/sesion'
import { Boton, Datos, EstadoDeMovil, Insignia, Nota, Telefono, claseBoton } from '../../ui/base'
import { BotonesCuenta, InsigniaCuenta } from '../../ui/EstadoCuenta'
import { DialogoCuota, InsigniaCuota, resumenCuota } from '../../ui/cuota'
import { ESTADOS, fecha, hace } from '../../ui/formato'
import { ICONO, ICONO_ESTADO } from '../../ui/iconos'
import { Buscar, Filtrar } from '../../ui/ListaDomicilios'
import { Acciones, Fila, Filas, Paginas, Pantalla, Redondo } from '../../ui/pantalla'

const MES = 30 * 86_400_000
export const Moviles = ({ volver }: { volver?: string }) => <Routes><Route index element={<Directorio volver={volver} />} /><Route path=":id" element={<Buscado>{(m, u) => <Perfil m={m} u={u} />}</Buscado>} /><Route path=":id/documentos" element={<Buscado>{(m, u) => <Documentos m={m} u={u} />}</Buscado>} /></Routes>

function Buscado({ children }: { children: (m: Movil, u: Usuario) => React.ReactNode }) {
  const { id } = useParams()
  const { db } = useCuenta()
  const m = db.moviles.find((x) => x.id === id)
  return m ? children(m, db.usuarios.find((u) => u.id === id)!) : <Navigate to="/moviles" replace />
}
const porRevisar = (m: Movil, u: Usuario) => u.estado === 'aprobada' && m.documentos.some((d) => d.estado === 'en_revision')

function Directorio({ volver }: { volver?: string }) {
  const { db, ahora } = useCuenta()
  const [q, setQ] = useState('')
  const [ver, setVer] = useState('')
  const lista = db.moviles
    .map((m) => ({ m, u: db.usuarios.find((x) => x.id === m.id)! }))
    .filter(({ m, u }) => `${m.codigo} ${u.nombre} ${m.placa}`.toLowerCase().includes(q.trim().toLowerCase()))
    .filter(({ m, u }) => !ver || (ver === 'revisar' ? u.estado === 'pendiente' || porRevisar(m, u) : u.estado === ver))
    .sort((a, b) => Number(b.u.estado === 'pendiente') - Number(a.u.estado === 'pendiente') || Number(porRevisar(b.m, b.u)) - Number(porRevisar(a.m, a.u)))
  return (
    <Pantalla titulo="Móviles" volver={volver}>
      <div className="flex gap-2"><Buscar etiqueta="Buscar código, nombre o placa" valor={q} alCambiar={setQ} /><Filtrar etiqueta="Estado de la cuenta" className="w-32" valor={ver} alCambiar={setVer} opciones={{ '': 'Todos', revisar: 'Por revisar', aprobada: 'Aprobados', suspendida: 'Suspendidos' }} /></div>
      <Paginas items={lista} clave={q + ver} etiqueta="Móviles" icono={ICONO.moviles} vacio="Ningún móvil coincide." llave={(x) => x.m.id}>
        {({ m, u }) => <div data-movil={m.codigo} className="grid"><Fila a={`/moviles/${m.id}`} antes={<Redondo icono={ICONO.moviles} />} titulo={`${m.codigo} · ${u.nombre}`} detalle={porRevisar(m, u) ? 'Documentos por revisar' : `Placa ${m.placa}`}
          despues={u.estado === 'aprobada' ? <EstadoDeMovil de={estadoMovil(db, m, ahora)} activos={cuposUsados(db, m.id)} /> : <InsigniaCuenta u={u} />} /></div>}
      </Paginas>
    </Pantalla>
  )
}

function Perfil({ m, u }: { m: Movil; u: Usuario }) {
  const { db, usuario, ahora } = useCuenta()
  const servicios = serviciosActivos(db, m.id)
  const notas = db.domicilios.filter((d) => d.valoracion && db.asignaciones.filter((a) => a.domicilioId === d.id).at(-1)?.movilId === m.id).map((d) => d.valoracion!.estrellas)
  const [cuota, setCuota] = useState(false)
  return (
    <Pantalla titulo={`Móvil ${m.codigo}`} volver="/moviles" acciones={u.estado === 'aprobada' ? <EstadoDeMovil de={estadoMovil(db, m, ahora)} activos={servicios.length} /> : <InsigniaCuenta u={u} />}
      pie={tienePermiso(usuario, 'cuentas') && <Acciones><BotonesCuenta u={u} /></Acciones>}>
      <Datos filas={[
        ['Nombre', u.nombre], ['Teléfono', <Telefono n={u.telefono} />], ['Placa', m.placa], ['Identificación', m.identificacion],
        ['Ubicación', m.ubicacion ? hace(m.ubicacion.capturada, ahora) : 'No la comparte'],
        ['Calificación', notas.length ? <span className="inline-flex items-center gap-1"><Star size={14} fill="#ff8a1f" stroke="#ff8a1f" aria-hidden />{(notas.reduce((a, b) => a + b, 0) / notas.length).toFixed(1)} de 5</span> : 'Aún no tiene'],
      ]} />
      <Filas etiqueta="Más del móvil">
        <Fila a={`/moviles/${m.id}/documentos`} icono={FileCheck2} titulo="Documentos" detalle={m.documentos.some((d) => d.vence < ahora) ? 'Hay uno vencido' : porRevisar(m, u) ? 'Por revisar' : 'Licencia y SOAT'} />
        {u.estado === 'aprobada' && <Fila alTocar={() => setCuota(true)} icono={ICONO.recaudos} titulo="Cuota de hoy" detalle={resumenCuota(db, m.id, ahora)} despues={db.configuracion.cuotaDiaria > 0 && <InsigniaCuota c={cuotaDeHoy(db, m.id, ahora)} />} />}
        {servicios.slice(0, 3).map((d) => <Fila key={d.id} a={`/domicilio/${d.id}`} icono={ICONO_ESTADO[d.estado]} titulo={d.codigo} detalle={ESTADOS[d.estado]} />)}
      </Filas>
      {cuota && <DialogoCuota m={m} alCerrar={() => setCuota(false)} />}
    </Pantalla>
  )
}

function Documentos({ m, u }: { m: Movil; u: Usuario }) {
  return (
    <Pantalla titulo={`Documentos de Móvil ${m.codigo}`} volver={`/moviles/${m.id}`} pie={u.estado === 'pendiente' && <Acciones><Link to={`/moviles/${m.id}`} className={claseBoton('secundario')}>Volver a la cuenta</Link></Acciones>}>
      <div className="lista">{m.documentos.map((d) => <Documento key={d.tipo} d={d} m={m} u={u} />)}</div>
      {u.estado === 'pendiente' ? <Nota>Al aprobar la cuenta quedan aprobados estos documentos.</Nota> : <p className="text-sm text-suave">Compara el número y la fecha con el documento físico.</p>}
    </Pantalla>
  )
}
function Documento({ d, m, u }: { d: DocumentoMovil; m: Movil; u: Usuario }) {
  const { usuario, ahora, hacer } = useCuenta()
  const nombre = d.tipo === 'soat' ? 'SOAT' : 'Licencia'
  const revisar = d.estado === 'en_revision' && d.vence >= ahora && u.estado === 'aprobada' && tienePermiso(usuario, 'cuentas')
  return (
    <div className="grid gap-2 py-3">
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0"><span className="block font-semibold">{nombre}</span><span className="block truncate text-sm text-suave">{d.numero} · vence {fecha(d.vence)}</span></p>
        {d.vence < ahora ? <Insignia tono="rojo">Vencido</Insignia>
          : d.estado !== 'aprobado' ? <Insignia tono={d.estado === 'rechazado' ? 'rojo' : 'ambar'}>{d.estado === 'rechazado' ? 'Rechazado' : 'En revisión'}</Insignia>
          : d.vence - ahora < MES ? <Insignia tono="ambar">Vence pronto</Insignia> : <Insignia tono="verde">Vigente</Insignia>}
      </div>
      {revisar && <div className="flex gap-2 *:flex-1">
        <Boton variante="accion" onClick={() => hacer('revisarDocumento', { movilId: m.id, tipo: d.tipo, aprobar: true }, `${nombre} aprobado.`)}>Aprobar</Boton>
        <Boton variante="peligro" onClick={() => hacer('revisarDocumento', { movilId: m.id, tipo: d.tipo, aprobar: false }, `${nombre} rechazado.`)}>Rechazar</Boton>
      </div>}
    </div>
  )
}
