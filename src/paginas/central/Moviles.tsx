import { Star } from 'lucide-react'
import { estadoMovil, serviciosActivos, tienePermiso } from '../../dominio/consultas'
import type { DocumentoMovil, Movil, Usuario } from '../../dominio/tipos'
import { useCuenta } from '../../datos/sesion'
import { Boton, EstadoDeMovil, Insignia, Pagina, Superficie, Telefono } from '../../ui/base'
import { BotonesCuenta, InsigniaCuenta } from '../../ui/EstadoCuenta'
import { fecha, hace } from '../../ui/formato'
import { ICONO } from '../../ui/iconos'

const MES = 30 * 86_400_000

export function Moviles() {
  const { db, ahora } = useCuenta()
  const lista = db.moviles
    .map((m) => ({ m, u: db.usuarios.find((x) => x.id === m.id)! }))
    .sort((a, b) => Number(b.u.estado === 'pendiente') - Number(a.u.estado === 'pendiente'))
  return (
    <Pagina titulo="Móviles" detalle={`Hasta ${db.configuracion.limitePorMovil} servicios a la vez por móvil.`}>
      <Superficie>
        <ul className="divide-y divide-borde">
          {lista.map(({ m, u }) => {
            const servicios = serviciosActivos(db, m.id)
            const notas = db.domicilios.filter((d) => d.valoracion && db.asignaciones.filter((a) => a.domicilioId === d.id).at(-1)?.movilId === m.id).map((d) => d.valoracion!.estrellas)
            return (
              <li key={m.id} data-movil={m.codigo} className="grid items-start gap-x-8 gap-y-3 py-4 first:pt-1 last:pb-1 md:grid-cols-2 xl:grid-cols-[17rem_minmax(0,1fr)_minmax(0,1.6fr)_12.5rem]">
                <div className="flex gap-3">
                  <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-azul-claro text-azul"><ICONO.moviles size={20} strokeWidth={1.8} /></span>
                  <div><h2 className="flex flex-wrap items-center gap-2 text-base font-semibold">Móvil {m.codigo} {u.estado === 'aprobada' ? <EstadoDeMovil de={estadoMovil(db, m, ahora)} activos={serviciosActivos(db, m.id).length} /> : <InsigniaCuenta u={u} />}</h2>
                    <p className="text-sm text-suave">{u.nombre} · {m.placa}</p><p className="text-sm"><Telefono n={u.telefono} /></p></div>
                </div>
                <div className="text-sm">
                  <p>{servicios.length ? `En servicio: ${servicios.map((d) => d.codigo).join(', ')}` : 'Sin servicios activos'}</p>
                  <p className="text-suave">{m.ubicacion ? `Posición ${hace(m.ubicacion.capturada, ahora)}` : 'Sin ubicación'}</p>
                  {notas.length > 0 && <p className="flex items-center gap-1 text-suave"><Star size={14} aria-hidden />{(notas.reduce((a, b) => a + b, 0) / notas.length).toFixed(1)} de 5</p>}
                </div>
                <ul className="grid gap-2">{m.documentos.map((d) => <Documento key={d.tipo} d={d} m={m} u={u} />)}</ul>
                <div className="flex gap-2 max-xl:empty:hidden xl:justify-end"><BotonesCuenta u={u} /></div>
              </li>
            )
          })}
        </ul>
      </Superficie>
    </Pagina>
  )
}

function Documento({ d, m, u }: { d: DocumentoMovil; m: Movil; u: Usuario }) {
  const { usuario, ahora, hacer } = useCuenta()
  const nombre = d.tipo === 'soat' ? 'SOAT' : 'Licencia'
  const revisar = d.estado === 'en_revision' && d.vence >= ahora && u.estado === 'aprobada' && tienePermiso(usuario, 'cuentas')
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 text-sm">
      <span><span className="font-medium">{nombre}</span> {d.numero}<span className="text-suave"> · vence {fecha(d.vence)}</span></span>
      {revisar ? (
        <span className="flex gap-2">
          <Boton variante="accion" onClick={() => hacer('revisarDocumento', { movilId: m.id, tipo: d.tipo, aprobar: true }, `${nombre} aprobado.`)}>Aprobar</Boton>
          <Boton variante="peligro" onClick={() => hacer('revisarDocumento', { movilId: m.id, tipo: d.tipo, aprobar: false }, `${nombre} rechazado.`)}>Rechazar</Boton>
        </span>
      ) : d.vence < ahora ? <Insignia tono="rojo">Vencido</Insignia>
        : d.estado !== 'aprobado' ? <Insignia tono={d.estado === 'rechazado' ? 'rojo' : 'ambar'}>{d.estado === 'rechazado' ? 'Rechazado' : 'En revisión'}</Insignia>
        : d.vence - ahora < MES ? <Insignia tono="ambar">Vence pronto</Insignia> : <Insignia tono="verde">Vigente</Insignia>}
    </li>
  )
}
