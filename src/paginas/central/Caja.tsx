import { CircleCheck, HandCoins, Scale, Wallet } from 'lucide-react'
import { useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { esInvitado, movimientosPendientes, nombreMovil, quienPide, saldoDestinatario } from '../../dominio/consultas'
import type { Medio, TipoContraparte } from '../../dominio/tipos'
import { useCuenta } from '../../datos/sesion'
import { Boton, Dialogo, Dinero, Nota, Opciones, Texto, claseBoton } from '../../ui/base'
import { Liquidaciones, Movimientos, textoSaldo } from '../../ui/Cuentas'
import { MEDIOS, RECEPTORES, diaLocal, fechaHora, finDia, hace, inicioDia, pesos } from '../../ui/formato'
import { ICONO } from '../../ui/iconos'
import { Filtrar } from '../../ui/ListaDomicilios'
import { Acciones, Fila, Paginas, Pantalla, Redondo, Secciones } from '../../ui/pantalla'

interface Cuenta { tipo: TipoContraparte; id: string }

export function Caja() {
  const { db } = useCuenta()
  const porVerificar = db.pagos.filter((p) => p.estado === 'informado').length + db.entregas.filter((e) => e.estado === 'informado').length
  const faltantes = db.domicilios.filter((d) => d.estado === 'entregado' && saldoDestinatario(db, d.id) > 0)
  return (
    <Secciones titulo="Caja" base="/caja" partes={[
      { ruta: 'verificar', texto: 'Por verificar', icono: CircleCheck, detalle: porVerificar ? 'Pagos y entregas de dinero' : 'Todo está revisado', n: porVerificar, elemento: <PorVerificar /> },
      { ruta: 'saldos', texto: 'Saldos y liquidación', icono: Wallet, detalle: 'Domiciliarios y negocios', elemento: <Saldos /> },
      { ruta: 'faltantes', texto: 'Faltantes', icono: Scale, detalle: 'Entregas cobradas incompletas', n: faltantes.length, elemento: (
        <Paginas items={faltantes} etiqueta="Faltantes" icono={Scale} vacio="Ninguna entrega tiene dinero pendiente." llave={(d) => d.id}>
          {(d) => <Fila a={`/domicilio/${d.id}`} icono={ICONO.novedades} titulo={`${d.codigo} · ${quienPide(db, d.emprendimientoId)}`} detalle={db.asignaciones.filter((a) => a.domicilioId === d.id).map((a) => nombreMovil(db, a.movilId)).at(-1)} despues={<span className="font-semibold tabular-nums text-ambar-texto">{pesos(saldoDestinatario(db, d.id))}</span>} />}
        </Paginas>) },
      { ruta: 'liquidaciones', texto: 'Liquidaciones', icono: ICONO.liquidaciones, detalle: `${db.liquidaciones.length} emitidas`, elemento: <Liquidaciones conNombre lista={db.liquidaciones} /> },
    ]} />
  )
}

interface Revision { id: string; codigo?: string; domicilioId?: string; importe: number; quien: string; medio: Medio; referencia: string; recibe: string; fecha: number; revisar: (si: boolean) => Promise<unknown> }
function PorVerificar() {
  const { db, ahora, hacer } = useCuenta()
  const [abierta, setAbierta] = useState<string | null>(null)
  const lista: Revision[] = [
    ...db.pagos.filter((p) => p.estado === 'informado').map((p): Revision => {
      const d = db.domicilios.find((x) => x.id === p.domicilioId)!
      return { id: p.id, domicilioId: d.id, codigo: d.codigo, importe: p.importe, quien: `Pago de ${d.codigo}`, medio: p.medio, referencia: p.referencia, recibe: RECEPTORES[p.receptor], fecha: p.fecha, revisar: (verificar) => hacer('revisarPago', { pagoId: p.id, verificar }, verificar ? 'Pago verificado.' : 'Pago rechazado.') }
    }),
    ...db.entregas.filter((e) => e.estado === 'informado').map((e): Revision => ({ id: e.id, importe: e.importe, quien: `Entrega de ${nombreMovil(db, e.movilId)}`, medio: e.medio, referencia: e.referencia, recibe: 'Central', fecha: e.fecha, revisar: (verificar) => hacer('revisarEntregaDinero', { entregaId: e.id, verificar }, verificar ? 'Entrega verificada.' : 'Entrega rechazada.') })),
  ].sort((a, b) => a.fecha - b.fecha)
  const x = lista.find((y) => y.id === abierta)
  return (
    <>
      <Paginas items={lista} etiqueta="Por verificar" icono={CircleCheck} vacio="Todo el dinero informado está revisado." llave={(y) => y.id}>
        {(y) => <Fila alTocar={() => setAbierta(y.id)} icono={HandCoins} titulo={y.quien} detalle={`${MEDIOS[y.medio]} ${y.referencia} · ${hace(y.fecha, ahora)}`} despues={<span className="font-semibold tabular-nums">{pesos(y.importe)}</span>} />}
      </Paginas>
      {x && (
        <Dialogo titulo={x.quien} alCerrar={() => setAbierta(null)}>
          <div className="flex min-h-full flex-col gap-4">
            <p className="importe text-[1.75rem] leading-9">{pesos(x.importe)}</p>
            <dl className="lista">{[['Medio', MEDIOS[x.medio]], ['Referencia', x.referencia || 'Sin referencia'], ['Lo recibió', x.recibe], ['Fecha', fechaHora(x.fecha)]].map(([t, v]) => <div key={t} className="flex min-h-12 items-center justify-between gap-4"><dt className="text-suave">{t}</dt><dd className="font-medium">{v}</dd></div>)}</dl>
            {x.domicilioId && <Link to={`/domicilio/${x.domicilioId}`} className={`${claseBoton('texto')} self-start px-0!`}>Ver el domicilio</Link>}
            <div className="mt-auto flex gap-2 *:min-h-12 *:first:flex-1"><Boton onClick={async () => { await x.revisar(true); setAbierta(null) }}>Verificar</Boton><Boton variante="peligro" onClick={async () => { await x.revisar(false); setAbierta(null) }}>Rechazar</Boton></div>
          </div>
        </Dialogo>
      )}
    </>
  )
}

function Saldos() {
  const { db } = useCuenta()
  const [ver, setVer] = useState<'' | TipoContraparte>('')
  const cuentas: Cuenta[] = [...db.moviles.map((m): Cuenta => ({ tipo: 'movil', id: m.id })), ...db.emprendimientos.map((e): Cuenta => ({ tipo: 'emprendimiento', id: e.id }))]
    .filter((c) => db.usuarios.find((u) => u.id === c.id)?.estado !== 'pendiente' && (!ver || c.tipo === ver))
    // Un invitado solo aparece mientras haya algo por cuadrar.
    .filter((c) => c.tipo === 'movil' || !esInvitado(db, c.id) || movimientosPendientes(db, c.tipo, c.id).length > 0)
  const saldo = (c: Cuenta) => movimientosPendientes(db, c.tipo, c.id).reduce((s, m) => s + m.importe, 0)
  return (
    <>
      <Filtrar etiqueta="Tipo de cuenta" className="w-44" valor={ver} alCambiar={setVer} opciones={{ '': 'Todas las cuentas', movil: 'Domiciliarios', emprendimiento: 'Negocios' } as Record<string, string>} />
      <Paginas items={cuentas.sort((a, b) => Math.abs(saldo(b)) - Math.abs(saldo(a)))} clave={ver} etiqueta="Saldos" icono={Wallet} vacio="No hay cuentas." llave={(c) => c.id}>
        {(c) => <Fila a={`/saldo/${c.tipo}/${c.id}`} antes={<Redondo icono={c.tipo === 'movil' ? ICONO.moviles : ICONO.emprendimientos} />} titulo={c.tipo === 'movil' ? nombreMovil(db, c.id) : quienPide(db, c.id)} detalle={saldo(c) === 0 ? 'Al día' : saldo(c) > 0 ? 'Debe a la central' : 'La central le debe'} despues={<span className="importe text-base">{pesos(Math.abs(saldo(c)))}</span>} />}
      </Paginas>
    </>
  )
}
function useContraparte(): (Cuenta & { nombre: string }) | null {
  const { tipo, id = '' } = useParams()
  const { db } = useCuenta()
  if ((tipo !== 'movil' && tipo !== 'emprendimiento') || !db.usuarios.some((u) => u.id === id && u.rol === tipo)) return null
  return { tipo, id, nombre: tipo === 'movil' ? nombreMovil(db, id) : quienPide(db, id) }
}
export function CuentaContraparte() {
  const { db } = useCuenta()
  const c = useContraparte()
  const [ajustar, setAjustar] = useState(false)
  if (!c) return <Navigate to="/caja/saldos" replace />
  const movimientos = movimientosPendientes(db, c.tipo, c.id)
  const saldo = movimientos.reduce((s, m) => s + m.importe, 0)
  return (
    <Pantalla titulo={c.nombre} volver="/caja/saldos" pie={<Acciones>{movimientos.length ? <Link to={`/liquidar/${c.tipo}/${c.id}`} className={claseBoton()}>Liquidar</Link> : <Boton disabled>Liquidar</Boton>}<Boton variante="secundario" onClick={() => setAjustar(true)}>Hacer un ajuste</Boton></Acciones>}>
      <div><p className="text-sm text-suave">{textoSaldo(saldo, c.nombre)}</p><p className="importe text-[1.75rem] leading-9">{pesos(Math.abs(saldo))}</p></div>
      <Movimientos db={db} tipo={c.tipo} id={c.id} />
      {ajustar && <Ajustar c={c} nombre={c.nombre} alCerrar={() => setAjustar(false)} />}
    </Pantalla>
  )
}

/** Primero se confirma qué se liquida y luego cuánto dinero se movió. */
export function Liquidar() {
  const { db, ahora, hacer } = useCuenta()
  const navegar = useNavigate()
  const c = useContraparte()
  const [desde, setDesde] = useState(() => diaLocal(Math.min(ahora, ...(c ? movimientosPendientes(db, c.tipo, c.id) : []).map((m) => m.fecha))))
  const [hasta, setHasta] = useState(diaLocal(ahora))
  const [dinero, setDinero] = useState(false)
  const [pagado, setPagado] = useState<number | null>(null)
  const [nota, setNota] = useState('')
  if (!c) return <Navigate to="/caja/saldos" replace />
  const rango = desde && hasta ? ([inicioDia(desde), finDia(hasta)] as const) : null
  const movimientos = rango ? movimientosPendientes(db, c.tipo, c.id, ...rango) : []
  const esperado = movimientos.reduce((s, m) => s + m.importe, 0)
  const diferencia = pagado === null ? 0 : pagado - Math.abs(esperado)
  const total = <div className="flex items-end justify-between gap-3 border-t border-borde pt-3"><span className="text-suave">{textoSaldo(esperado, c.nombre)}</span><span className="importe text-2xl">{pesos(Math.abs(esperado))}</span></div>
  if (!dinero)
    return (
      <Pantalla titulo={`Liquidar a ${c.nombre}`} volver={`/saldo/${c.tipo}/${c.id}`} progreso={{ paso: 1, de: 2 }} alEnviar={() => setDinero(true)} pie={<Acciones><Boton type="submit" disabled={!movimientos.length}>Continuar</Boton></Acciones>}>
        <div className="grid grid-cols-2 gap-3"><Texto etiqueta="Desde" type="date" required valor={desde} alCambiar={setDesde} /><Texto etiqueta="Hasta" type="date" required valor={hasta} alCambiar={setHasta} /></div>
        <Movimientos db={{ ...db, movimientos }} tipo={c.tipo} id={c.id} />
        {total}
      </Pantalla>
    )
  return (
    <Pantalla titulo={`Liquidar a ${c.nombre}`} volver="/caja/saldos" alVolver={() => setDinero(false)} progreso={{ paso: 2, de: 2 }} encabezado={esperado >= 0 ? '¿Cuánto entrega?' : '¿Cuánto le paga la central?'} ancho="forma"
      alEnviar={async () => {
        if (!rango || pagado === null) return
        const r = await hacer('liquidar', { contraparte: c.tipo, contraparteId: c.id, desde: rango[0], hasta: rango[1], esperado, pagado, nota }, 'Liquidación emitida.')
        if (r) navegar(r.resultado ? `/liquidacion/${r.resultado}` : '/caja/liquidaciones', { replace: true })
      }} pie={<Acciones><Boton type="submit" disabled={!movimientos.length || pagado === null}>Emitir comprobante</Boton></Acciones>}>
      <Dinero etiqueta={esperado >= 0 ? `Dinero que entrega ${c.nombre}` : 'Dinero que paga la central'} valor={pagado} alCambiar={setPagado} required autoFocus />
      {pagado !== Math.abs(esperado) && <Boton variante="accion" onClick={() => setPagado(Math.abs(esperado))}>Es exacto: {pesos(Math.abs(esperado))}</Boton>}
      {diferencia !== 0 && <>
        <Nota tono="ambar">{diferencia < 0 ? 'Faltan' : 'Sobran'} <b>{pesos(Math.abs(diferencia))}</b>. Quedarán como saldo pendiente, sin descuento automático.</Nota>
        <Texto etiqueta="Explicación de la diferencia" required valor={nota} alCambiar={setNota} />
      </>}
      <div className="mt-auto">{total}</div>
    </Pantalla>
  )
}

function Ajustar({ c, nombre, alCerrar }: { c: Cuenta; nombre: string; alCerrar: () => void }) {
  const { hacer } = useCuenta()
  const [sentido, setSentido] = useState<'debe' | 'favor'>('debe')
  const [importe, setImporte] = useState<number | null>(null)
  const [motivo, setMotivo] = useState('')
  return (
    <Dialogo titulo={`Ajuste para ${nombre}`} alCerrar={alCerrar}>
      <form className="grid gap-4" onSubmit={async (e) => {
        e.preventDefault()
        if (importe && (await hacer('registrarAjuste', { contraparte: c.tipo, contraparteId: c.id, importe: sentido === 'debe' ? importe : -importe, motivo }, 'Ajuste registrado.'))) alCerrar()
      }}>
        <p className="text-suave">Los movimientos confirmados no se borran: se corrigen con un ajuste que queda en auditoría.</p>
        <Opciones etiqueta="Efecto" valor={sentido} alCambiar={setSentido} opciones={[{ v: 'debe', t: `Aumenta lo que ${nombre} debe` }, { v: 'favor', t: `Aumenta lo que la central debe a ${nombre}` }]} />
        <Dinero etiqueta="Valor" valor={importe} alCambiar={setImporte} required />
        <Texto etiqueta="Motivo" required valor={motivo} alCambiar={setMotivo} />
        <Boton type="submit" disabled={!importe}>Registrar ajuste</Boton>
      </form>
    </Dialogo>
  )
}
