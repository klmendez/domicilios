import { useState } from 'react'
import { saldoContraparte, tienePermiso } from '../../dominio/consultas'
import type { Emprendimiento } from '../../dominio/tipos'
import { useCuenta } from '../../datos/sesion'
import { Boton, Casilla, Dialogo, Dinero, Lista, Pagina, Superficie, Telefono, Texto } from '../../ui/base'
import { textoSaldo } from '../../ui/Cuentas'
import { BotonesCuenta, InsigniaCuenta } from '../../ui/EstadoCuenta'
import { diaLocal, pesos } from '../../ui/formato'
import { ICONO } from '../../ui/iconos'

export function Emprendimientos() {
  const { db, usuario, ahora, hacer } = useCuenta()
  const [editando, setEditando] = useState<Emprendimiento | null>(null)
  const periodo = diaLocal(ahora).slice(0, 7)
  return (
    <Pagina titulo="Emprendimientos">
      <Superficie>
        <ul className="divide-y divide-borde">
          {db.emprendimientos.map((e) => {
            const u = db.usuarios.find((x) => x.id === e.id)!
            const saldo = saldoContraparte(db, 'emprendimiento', e.id)
            const a = e.acuerdo
            const cobrada = db.cargos.some((c) => c.emprendimientoId === e.id && c.concepto === 'mensualidad' && c.periodo === periodo)
            return (
              <li key={e.id} data-negocio={e.nombre} className="grid items-start gap-x-8 gap-y-3 py-4 first:pt-1 last:pb-1 md:grid-cols-2 xl:grid-cols-[20rem_minmax(0,1fr)_minmax(0,1fr)_auto]">
                <div className="flex gap-3">
                  <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-md bg-azul-claro text-azul"><ICONO.emprendimientos size={20} strokeWidth={1.8} /></span>
                  <div className="min-w-0"><h2 className="flex flex-wrap items-center gap-2 text-base font-semibold">{e.nombre} <InsigniaCuenta u={u} /></h2><p className="text-sm text-suave">{e.punto.direccion}</p><p className="text-sm"><Telefono n={u.telefono} /></p></div>
                </div>
                <div className="text-sm"><p className="text-suave">{textoSaldo(saldo, e.nombre)}</p>{saldo !== 0 && <p className="importe text-xl">{pesos(Math.abs(saldo))}</p>}</div>
                <div className="text-sm"><p>{db.domicilios.filter((d) => d.emprendimientoId === e.id).length} domicilios</p>
                  <p className="text-suave">Acuerdo: {a?.activo ? [a.mensualidad && `mensualidad de ${pesos(a.mensualidad)}`, a.comisionPct && `comisión del ${a.comisionPct} % sobre el ${a.baseComision}`].filter(Boolean).join(' y ') : 'sin cobros activos'}</p></div>
                <div className="flex flex-wrap gap-2 empty:hidden xl:justify-end">
                  <BotonesCuenta u={u} />
                  {u.estado === 'aprobada' && tienePermiso(usuario, 'configuracion') && <Boton variante="secundario" onClick={() => setEditando(e)}>Editar acuerdo</Boton>}
                  {a?.activo && !!a.mensualidad && tienePermiso(usuario, 'caja') && <Boton variante="secundario" disabled={cobrada} onClick={() => hacer('cobrarMensualidad', { emprendimientoId: e.id, periodo }, 'Mensualidad cobrada.')}>{cobrada ? `Mensualidad ${periodo} cobrada` : `Cobrar mensualidad ${periodo}`}</Boton>}
                </div>
              </li>
            )
          })}
        </ul>
      </Superficie>
      {editando && <FormAcuerdo e={editando} alCerrar={() => setEditando(null)} />}
    </Pagina>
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
