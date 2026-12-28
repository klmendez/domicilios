import { HandCoins, ListChecks, Mic, Navigation, PackageCheck, PackageX, Phone, TriangleAlert } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, Navigate, Route, Routes, useNavigate, useParams } from 'react-router-dom'
import { ESTADOS_CERRADOS, cobroAlRecoger, compraPorRegistrar, cuentaDevolucion, delEnvio, esInvitado, historialMovil, porRendir, productoAdelantado, rendicionesVivas, saldoDestinatario, saldoProducto, serviciosActivos, sinDestino } from '../../dominio/consultas'
import type { Domicilio, Medio, MotivoNovedad, Prueba, Receptor } from '../../dominio/tipos'
import { useCuenta } from '../../datos/sesion'
import { Mapa } from '../../mapa/Mapa'
import { PantallaEstado } from '../../ui/Armazon'
import { Boton, Datos, Dinero, Lista, Nota, Opciones, Texto, claseBoton, useEscritorio } from '../../ui/base'
import { useMapaServicio } from '../../ui/Ficha'
import { MEDIOS, MOTIVOS, SERVICIOS, pesos } from '../../ui/formato'
import { Acciones, Exito, Fila, Llamado, Pantalla } from '../../ui/pantalla'
import { CapturaPrueba } from '../../ui/Prueba'
import { Progreso, Trayecto } from '../../ui/Trayecto'
import { Pedido, coloresPedidos } from '../../ui/pedido'
import { useGps } from './gps'
import { Destino } from './Destino'
import { PantallaNota } from './NotaVoz'
import { AvisoMarcha, VERBO, comoLlegar, useFalta } from './piezas'

/** Se monta en `/domicilio/*`. */
export const DetalleServicio = () => <Routes><Route path=":id/*" element={<Buscar />} /><Route path="*" element={<Navigate to="/servicios" replace />} /></Routes>

function Buscar() {
  const { id } = useParams()
  const { db, usuario } = useCuenta()
  const { lista } = useGps()
  const d = serviciosActivos(db, usuario.id).find((x) => x.id === id)
  if (d) return <Pasos d={d} />
  // El acceso termina con el servicio: solo se confirma el cierre, sin datos del pedido.
  const cerrado = historialMovil(db, usuario.id).find((x) => x.domicilioId === id && ESTADOS_CERRADOS.includes(x.estado))
  if (!cerrado) return <PantallaEstado icono={PackageX} titulo="Servicio no disponible" accion={<Link to="/servicios" className={claseBoton()}>Ver mis servicios</Link>}>Terminó o ya no está asignado a ti.</PantallaEstado>
  const sigue = lista[0], debe = porRendir(db, usuario.id).find((x) => x.domicilioId === id)
  return (
    <Pantalla titulo={cerrado.codigo} volver="/" pie={<Acciones><Link to={sigue ? `/domicilio/${sigue.domicilio.id}` : '/'} className={claseBoton()}>{sigue ? `Seguir: ${VERBO[sigue.tipo].toLowerCase()} ${sigue.domicilio.codigo}` : 'Volver al inicio'}</Link></Acciones>}>
      <Exito titulo={cerrado.estado === 'entregado' ? 'Entrega registrada' : 'Servicio terminado'}>{cerrado.recaudado > 0 ? `Recaudaste ${pesos(cerrado.recaudado)}.` : `${cerrado.codigo} ya no está en tu lista.`}</Exito>
      {debe && <Llamado a="/cuenta/negocios" icono={HandCoins} accion="Ver">Entrégale {pesos(debe.importe)} a {debe.negocio}</Llamado>}
      {sigue && <div className="superficie"><p className="text-sm text-suave">Tu siguiente parada</p><p className="font-semibold">{sigue.punto.direccion}</p></div>}
    </Pantalla>
  )
}

function Pasos({ d }: { d: Domicilio }) {
  const { cola } = useCuenta()
  const { enMarcha } = useGps()
  const enCola = cola.some((c) => !c.error && c.comando.tipo !== 'enviarNota' && (c.comando.datos as { domicilioId?: string }).domicilioId === d.id)
  // Nada se registra en marcha, ni dos veces, ni fuera del estado que corresponde.
  const solo = (estados: Domicilio['estado'][], x: ReactNode) => (!enCola && !enMarcha && estados.includes(d.estado) ? x : <Navigate to={`/domicilio/${d.id}`} replace />)
  return (
    <Routes>
      <Route index element={<Servicio d={d} enCola={enCola} />} />
      <Route path="datos" element={<DatosServicio d={d} />} />
      <Route path="nota" element={<PantallaNota d={d} />} />
      <Route path="destino/*" element={solo(['asignado'], d.destino ? <Destino d={d} /> : <Navigate to={`/domicilio/${d.id}`} replace />)} />
      <Route path="recoger" element={solo(['asignado'], sinDestino(d) ? <Navigate to={`/domicilio/${d.id}/destino`} replace /> : <Recoger d={d} />)} />
      <Route path="entregar/*" element={solo(['recogido'], <Entregar d={d} />)} />
      <Route path="novedad" element={solo(['asignado', 'recogido'], <Novedad d={d} />)} />
      <Route path="devolver" element={solo(['devolucion_en_curso'], <Devolver d={d} />)} />
      <Route path="*" element={<Navigate to={`/domicilio/${d.id}`} replace />} />
    </Routes>
  )
}
const Llamar = ({ n, a }: { n: string; a: string }) => <a href={`tel:${n.replace(/\s/g, '')}`} aria-label={`Llamar a ${a}`} title={`Llamar a ${a}`} className="grid size-12 shrink-0 place-items-center rounded-full bg-azul-claro text-azul active:scale-95"><Phone size={20} strokeWidth={2} aria-hidden /></a>
function useNegocio(d: Domicilio) {
  const { db } = useCuenta()
  return { nombre: db.emprendimientos.find((e) => e.id === d.emprendimientoId)!.nombre, telefono: db.usuarios.find((u) => u.id === d.emprendimientoId)!.telefono }
}

/** Solo lo del punto al que va ahora: recoger, entregar o devolver. */
function Servicio({ d, enCola }: { d: Domicilio; enCola: boolean }) {
  const { db, usuario } = useCuenta()
  const { enMarcha } = useGps()
  const escritorio = useEscritorio()
  const { marcas, rutas, movil } = useMapaServicio(d)
  const negocio = useNegocio(d)
  const saldo = saldoDestinatario(db, d.id)
  const entrega = d.estado === 'recogido' || (d.estado === 'novedad' && d.novedades.at(-1)?.estadoPrevio === 'recogido')
  const punto = entrega ? d.entrega : d.recogida, persona = entrega ? { nombre: d.destinatario.nombre, telefono: d.destinatario.telefono } : negocio
  const falta = useFalta()(punto)
  const base = `/domicilio/${d.id}`
  const { paquetes, cobro, compra } = useRecogida(d)
  const accion = ({ asignado: sinDestino(d) ? ['destino', 'Anotar la entrega'] : ['recoger', compra ? 'Registrar la compra' : 'Confirmar recogida'], recogido: [saldo ? 'entregar/cobro' : 'entregar/prueba', 'Registrar entrega'], devolucion_en_curso: ['devolver', 'Confirmar devolución'] } as Record<string, [string, string]>)[d.estado]
  const mapa = <Mapa etiqueta="Recorrido del servicio" className="absolute! inset-0" marcas={marcas} rutas={rutas} seguible={movil?.id} />
  const cuerpo = (
    <Pantalla titulo={d.codigo} volver="/servicios" ancho="medio" pie={!enCola && accion && (
      <div className="grid gap-2">{enMarcha && <AvisoMarcha />}<Acciones>
        {enMarcha ? <Boton disabled>{accion[1]}</Boton> : <Link to={`${base}/${accion[0]}`} className={claseBoton()}>{accion[1]}</Link>}
        {d.estado !== 'devolucion_en_curso' && (enMarcha ? <Boton variante="peligro" disabled icono={TriangleAlert}>Problema</Boton> : <Link to={`${base}/novedad`} className={claseBoton('peligro')}><TriangleAlert size={18} strokeWidth={1.9} aria-hidden />Problema</Link>)}
      </Acciones></div>)}>
      {!escritorio && <div className="relative -mx-4 -mt-3 min-h-28 grow basis-0">{mapa}</div>}
      <Progreso estado={d.estado} corto />
      {enCola ? <Nota tono="ambar">Guardaste un cambio sin conexión. Se enviará al volver la señal.</Nota> : d.estado === 'novedad' && <Nota tono="ambar">La central está revisando la novedad. Espera su decisión.</Nota>}
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1"><p className="flex items-center gap-1.5 text-sm text-suave"><Pedido codigo={d.codigo.replace('DOM-', '')} color={coloresPedidos(db, usuario.id)[d.id]} /><span className="truncate">{entrega ? 'Entrega a' : d.estado === 'devolucion_en_curso' ? 'Devuelve a' : compra ? 'Compra para' : paquetes.length > 1 ? `Recoge ${paquetes.length} paquetes en` : 'Recoge en'} {persona.nombre}</span></p><p className="line-clamp-2 text-[1.0625rem] font-bold leading-6">{punto.direccion}</p>{falta && <p className="text-sm font-semibold text-azul">A {falta}</p>}{entrega && d.indicaciones && <p className="line-clamp-2 text-sm">{d.indicaciones}</p>}</div>
        <Llamar n={persona.telefono} a={persona.nombre} />
      </div>
      {sinDestino(d) ? <Nota>Cuando recojas, pregunta a dónde va y anótalo aquí. El precio sale de la zona.</Nota> : d.estado !== 'devolucion_en_curso' && <div className="superficie flex items-center justify-between py-2!"><span className="text-suave">{d.estado === 'asignado' && cobro ? 'Cobrar al recoger' : 'Cobrar al destinatario'}{compra && <span className="block text-sm">más la compra, hasta {pesos(d.valorProducto)}</span>}</span><span className={`importe text-2xl ${saldo || (d.estado === 'asignado' && cobro) ? '' : 'text-verde-texto'}`}>{pesos(d.estado === 'asignado' && cobro ? cobro : saldo)}</span></div>}
      <div className="flex gap-2 *:flex-1"><a target="_blank" rel="noreferrer" href={comoLlegar(punto)} className={claseBoton('accion')}><Navigation size={18} strokeWidth={1.9} aria-hidden />Cómo llegar</a><Link to={`${base}/datos`} className={claseBoton('secundario')}><ListChecks size={18} strokeWidth={1.9} aria-hidden />Todos los datos</Link></div>
      <Link to={`${base}/nota`} className="flex min-h-11 items-center justify-center gap-2 text-sm font-semibold text-azul"><Mic size={18} strokeWidth={1.9} aria-hidden />Nota de voz a la central</Link>
    </Pantalla>
  )
  return escritorio ? <div className="flex h-full"><div className="plana w-[30rem] shrink-0 border-r border-borde bg-white">{cuerpo}</div><div className="relative flex-1">{mapa}</div></div> : cuerpo
}
function DatosServicio({ d }: { d: Domicilio }) {
  const { enMarcha } = useGps()
  const negocio = useNegocio(d)
  return (
    <Pantalla titulo={`Datos de ${d.codigo}`} volver={`/domicilio/${d.id}`}>
      <div className="superficie"><Trayecto d={d} recogida={<p className="text-sm text-suave">{negocio.nombre}</p>} entrega={<p className="text-sm text-suave">{d.destinatario.nombre}{d.indicaciones && ` · ${d.indicaciones}`}</p>} /></div>
      <Datos filas={[...(d.tipo ? [['Servicio', SERVICIOS[d.tipo]] as [string, string]] : []), [d.tipo === 'vuelta' ? 'Encargo' : 'Producto', d.producto], ...(d.referencia ? [['Referencia', d.referencia] as [string, string]] : [])]} />
      <div className="lista">{[[negocio.telefono, negocio.nombre], ...(sinDestino(d) ? [] : [[d.destinatario.telefono, d.destinatario.nombre]])].map(([n, a]) => <div key={a} className="flex min-h-16 items-center justify-between gap-3"><p className="min-w-0"><span className="block truncate font-semibold">{a}</span><span className="text-sm text-suave">{n}</span></p><Llamar n={n} a={a} /></div>)}</div>
      {d.destino === 'registrado' && d.estado === 'asignado' && !enMarcha && <Link to={`/domicilio/${d.id}/destino`} className={claseBoton('secundario')}>Corregir la entrega</Link>}
    </Pantalla>
  )
}

/** Todo lo que se recoge de una vez, lo que se cobra ahí y si hay que comprar algo. */
function useRecogida(d: Domicilio) {
  const { db } = useCuenta()
  const paquetes = d.estado === 'asignado' ? delEnvio(db, d).filter((x) => x.estado === 'asignado') : [d]
  return { paquetes, cobro: paquetes.reduce((s, x) => s + cobroAlRecoger(db, x), 0), compra: d.estado === 'asignado' && compraPorRegistrar(db, d) }
}
function Recoger({ d }: { d: Domicilio }) {
  const { db, hacer } = useCuenta()
  const navegar = useNavigate()
  const negocio = useNegocio(d)
  const { paquetes, cobro, compra } = useRecogida(d)
  const [medio, setMedio] = useState<Medio>('efectivo')
  const [costo, setCosto] = useState<number | null>(null)
  const caro = compra && costo !== null && costo > d.valorProducto
  // El producto que se cobra al entregar: quien lo vende puede pedir la plata de una vez.
  const cobrables = compra ? [] : paquetes.filter((x) => saldoProducto(db, x.id) > 0 && !productoAdelantado(db, x.id))
  const producto = cobrables.reduce((s, x) => s + saldoProducto(db, x.id), 0)
  const adelantado = paquetes.filter((x) => productoAdelantado(db, x.id)).flatMap((x) => rendicionesVivas(db, x.id)).reduce((s, r) => s + r.importe, 0)
  const sinConfirmar = cobrables.some((x) => db.pagos.some((p) => p.domicilioId === x.id && p.estado === 'informado'))
  const [pago, setPago] = useState<'' | 'ahora' | 'despues'>('')
  const paga = producto > 0 && !sinConfirmar && pago === 'ahora'
  // Dos cobros distintos van en dos pasos, para no confundirlos.
  const [segundo, setSegundo] = useState(false)
  const conPasos = cobro > 0 && producto > 0, verCobro = cobro > 0 && !(conPasos && segundo), verProducto = !conPasos || segundo
  const falta = (producto > 0 && !sinConfirmar && !pago) || (compra && (!costo || caro))
  async function confirmar() {
    if (conPasos && !segundo) return setSegundo(true)
    if (falta) return
    const datos = { domicilioId: d.id, ...(cobro > 0 && { cobro: { medio } }), ...(paga && { pagaProducto: true }), ...(compra && { compra: costo! }) }
    if (await hacer('recoger', datos, compra ? 'Compra registrada.' : 'Recogida registrada.')) navegar(`/domicilio/${d.id}`, { replace: true })
  }
  const boton = <Acciones><Boton type="submit" icono={PackageCheck} disabled={verProducto && falta}>{compra ? 'Registrar la compra' : verProducto ? 'Confirmar recogida' : 'Continuar'}</Boton></Acciones>
  if (compra) return (
    <Pantalla titulo={`Compra ${d.codigo}`} volver={`/domicilio/${d.id}`} encabezado="¿Cuánto costó la compra?" ancho="forma" alEnviar={confirmar} pie={boton}>
      <Datos filas={[['Comprar', d.producto], ...(d.indicaciones ? [['Indicaciones', d.indicaciones] as [string, string]] : []), ['Máximo', pesos(d.valorProducto)]]} />
      <Dinero etiqueta="Total del recibo" required valor={costo} alCambiar={setCosto} error={caro ? `Supera los ${pesos(d.valorProducto)} autorizados. Llama a ${negocio.nombre} antes de comprar.` : undefined} />
      <Nota>Tú la pagas ahora. Al entregar cobras la compra y el domicilio: todo es para ti.</Nota>
    </Pantalla>
  )
  return (
    <Pantalla titulo={paquetes.length > 1 ? `Recoge ${paquetes.length} paquetes` : `¿Ya tienes ${d.codigo}?`} volver={`/domicilio/${d.id}`} alVolver={segundo ? () => setSegundo(false) : undefined} progreso={conPasos ? { paso: segundo ? 2 : 1, de: 2 } : undefined} ancho="forma" alEnviar={confirmar} pie={boton}>
      {verCobro && <>
        <div className="superficie flex items-center justify-between py-2!"><span className="text-suave">Cobra ahora a {negocio.nombre}</span><span className="importe text-2xl">{pesos(cobro)}</span></div>
        <Opciones etiqueta="¿Cómo te pagó?" columnas valor={medio} alCambiar={setMedio} opciones={(Object.keys(MEDIOS) as Medio[]).map((v) => ({ v, t: MEDIOS[v] }))} />
      </>}
      {verProducto && producto > 0 && (sinConfirmar ? <Nota tono="ambar">Hay un abono que {negocio.nombre} no ha confirmado. No le pagues el producto ahora: entrégale lo que cobres después.</Nota> : <>
        <Opciones etiqueta={`Al entregar cobras ${pesos(producto)} del producto. ¿Cuándo se los das a ${negocio.nombre}?`} valor={pago} alCambiar={setPago} opciones={[
          { v: 'ahora', t: `Se los pago ahora`, detalle: 'Los recuperas al entregar' }, { v: 'despues', t: 'Se los entrego después', detalle: 'Cuando el cliente te pague' }]} />
        {paga && cobro > 0 && medio === 'efectivo' && <p className="text-sm text-suave">{producto > cobro ? <>Descontando el domicilio, le das <b className="font-semibold text-tinta">{pesos(producto - cobro)}</b>.</> : producto < cobro ? <>Descontando el producto, te da <b className="font-semibold text-tinta">{pesos(cobro - producto)}</b>.</> : 'Quedan a mano: nadie le da plata a nadie.'}</p>}
      </>)}
      {verProducto && adelantado > 0 && <Nota>El producto ya se le pagó al negocio: {pesos(adelantado)}. No lo pagues otra vez.</Nota>}
      {!segundo && (paquetes.length > 1 ? <ul aria-label="Paquetes" className="lista">{paquetes.map((x) => <li key={x.id}><Fila antes={<PackageCheck size={22} strokeWidth={1.8} aria-hidden className="shrink-0 text-azul" />} titulo={x.producto} detalle={`${x.codigo} · para ${x.destinatario.nombre}`} /></li>)}</ul> : <Datos filas={[[esInvitado(db, d.emprendimientoId) ? 'De' : 'Negocio', negocio.nombre], [d.tipo === 'vuelta' ? 'Encargo' : 'Producto', d.producto], ...(d.referencia ? [['Referencia', d.referencia] as [string, string]] : []), ['Para', d.destinatario.nombre], ...(d.indicaciones ? [['Indicaciones', d.indicaciones] as [string, string]] : [])]} />)}
      {cobro === 0 && producto === 0 && <Nota>Revisa que esté completo y bien empacado antes de salir.</Nota>}
    </Pantalla>
  )
}

function Entregar({ d }: { d: Domicilio }) {
  const { db, hacer } = useCuenta()
  const navegar = useNavigate()
  const base = `/domicilio/${d.id}`
  const saldo = saldoDestinatario(db, d.id)
  const [efectivo, setEfectivo] = useState<number | null>(saldo)
  const [transferido, setTransferido] = useState<number | null>(null)
  const [como, setComo] = useState<'efectivo' | 'transferencia' | 'ambos'>('efectivo')
  const [medio, setMedio] = useState<Medio>('nequi')
  const [receptor, setReceptor] = useState<Receptor>('movil')
  // Al negocio solo le pueden transferir su producto, y solo si el móvil no se lo pagó antes.
  const producto = d.tipo || productoAdelantado(db, d.id) ? 0 : saldoProducto(db, d.id)
  const [referencia, setReferencia] = useState('')
  const [prueba, setPrueba] = useState<Prueba>({ tipo: 'codigo', valor: '' })
  const [nota, setNota] = useState('')
  const enEfectivo = como === 'transferencia' ? 0 : (efectivo ?? 0), enCuenta = como === 'efectivo' ? 0 : (transferido ?? 0)
  const falta = saldo - enEfectivo - enCuenta
  const elegir = (v: typeof como) => { setComo(v); setEfectivo(v === 'efectivo' ? saldo : null); setTransferido(v === 'transferencia' ? saldo : null) }
  const alNegocio = receptor === 'emprendimiento' && enCuenta > 0, exceso = alNegocio ? enCuenta - producto : 0
  const elegirReceptor = (v: Receptor) => {
    setReceptor(v)
    // El domicilio siempre lo recibe el móvil: se separa solo.
    if (v === 'emprendimiento' && enCuenta > producto) { setComo('ambos'); setTransferido(producto); setEfectivo(saldo - producto) }
  }
  const revisado = saldo === 0 || (falta >= 0 && exceso <= 0 && (!alNegocio || !!referencia.trim()))
  async function enviar() {
    if (!prueba.valor || falta < 0) return
    const recaudos = [
      ...(enEfectivo ? [{ medio: 'efectivo' as const, importe: enEfectivo, receptor: 'movil' as const, referencia: '' }] : []),
      ...(enCuenta ? [{ medio, importe: enCuenta, receptor, referencia: alNegocio ? referencia : '' }] : []),
    ]
    if (await hacer('entregar', { domicilioId: d.id, recaudos, prueba, nota })) navegar(base, { replace: true })
  }
  const de = saldo === 0 ? 1 : 3
  return (
    <Routes>
      <Route path="cobro" element={(
        <Pantalla titulo={`Entregar ${d.codigo}`} volver={base} progreso={{ paso: 1, de }} encabezado={`Cobra ${pesos(saldo)}`} ancho="forma" alEnviar={() => navegar(`${base}/entregar/verificar`)} pie={<Acciones><Boton type="submit" disabled={falta < 0 || exceso > 0}>Continuar</Boton></Acciones>}>
          <Opciones etiqueta="¿Cómo te pagó?" fila valor={como} alCambiar={elegir} opciones={[{ v: 'efectivo', t: 'Efectivo' }, { v: 'transferencia', t: 'Transferencia' }, { v: 'ambos', t: 'Ambos' }]} />
          <div className={como === 'ambos' ? 'grid grid-cols-2 items-end gap-3' : 'contents'}>
            {como !== 'transferencia' && <Dinero etiqueta={como === 'ambos' ? 'En efectivo' : 'Recibido en efectivo'} required={como === 'ambos'} valor={efectivo} alCambiar={(v) => { setEfectivo(v); if (como === 'ambos') setTransferido(Math.max(0, saldo - (v ?? 0)) || null) }} />}
            {como !== 'efectivo' && <Dinero etiqueta={como === 'ambos' ? 'Por transferencia' : 'Recibido por transferencia'} required valor={transferido} alCambiar={setTransferido} />}
          </div>
          {como !== 'efectivo' && <>
            <div className="grid grid-cols-2 gap-3">
              <Lista etiqueta="Medio" valor={medio} alCambiar={setMedio} opciones={{ nequi: MEDIOS.nequi, daviplata: MEDIOS.daviplata, transferencia: MEDIOS.transferencia }} />
              {producto > 0 && <Lista etiqueta="¿A quién?" valor={receptor} alCambiar={elegirReceptor} opciones={{ movil: 'A mí', emprendimiento: esInvitado(db, d.emprendimientoId) ? 'A quien lo envió' : 'Al negocio' }} />}
            </div>
            {exceso > 0 && <Nota tono="rojo">Al negocio solo le transfieren el producto: {pesos(producto)}. El domicilio te lo pagan a ti.</Nota>}
            {alNegocio && <Texto etiqueta="Referencia" required autoComplete="off" valor={referencia} alCambiar={setReferencia} />}
          </>}
          {falta < 0 && <Nota tono="rojo">Te pasaste por {pesos(-falta)}. Corrige los valores.</Nota>}
        </Pantalla>
      )} />
      <Route path="verificar" element={(
        <Pantalla titulo={`Entregar ${d.codigo}`} volver={`${base}/entregar/cobro`} progreso={{ paso: 2, de }} encabezado={falta ? 'El dinero no está completo' : 'El dinero está completo'} ancho="forma" alEnviar={() => navegar(`${base}/entregar/prueba`)} pie={<Acciones><Boton type="submit">{falta ? 'Continuar con faltante' : 'Continuar'}</Boton></Acciones>}>
          <dl className="lista">
            {([['Debías cobrar', saldo], ['En efectivo', enEfectivo], ['Por transferencia', enCuenta], ['Diferencia', -falta]] as [string, number][]).map(([t, v], i) => <div key={t} className="flex min-h-13 items-center justify-between"><dt className={i === 3 ? 'font-semibold' : 'text-suave'}>{t}</dt><dd className={`importe ${i === 0 || i === 3 ? 'text-xl' : 'text-base'} ${i === 3 && falta ? 'text-ambar-texto' : ''}`}>{pesos(v)}</dd></div>)}
          </dl>
          {falta > 0 && <><Nota tono="ambar">Faltan {pesos(falta)}. La central lo revisará.</Nota><Texto etiqueta="¿Por qué falta dinero?" required valor={nota} alCambiar={setNota} /></>}
        </Pantalla>
      )} />
      <Route path="prueba" element={!revisado || (falta > 0 && saldo > 0 && !nota.trim()) ? <Navigate to={`${base}/entregar/cobro`} replace /> : (
        <Pantalla titulo={`Entregar ${d.codigo}`} volver={saldo ? `${base}/entregar/verificar` : base} progreso={{ paso: de, de }} encabezado="¿Quién lo recibió?" ancho="forma" alEnviar={enviar} pie={<Acciones><Boton type="submit" disabled={!prueba.valor || (prueba.tipo === 'codigo' && prueba.valor.length < 4)}>Confirmar entrega</Boton></Acciones>}>
          {saldo === 0 && <Nota tono="verde">No hay que cobrar nada.</Nota>}
          <CapturaPrueba tipos={['codigo', 'foto', 'firma']} valor={prueba} alCambiar={setPrueba} />
        </Pantalla>
      )} />
      <Route path="*" element={<Navigate to={`${base}/entregar/${saldo ? 'cobro' : 'prueba'}`} replace />} />
    </Routes>
  )
}

function Novedad({ d }: { d: Domicilio }) {
  const { hacer } = useCuenta()
  const navegar = useNavigate()
  const [motivo, setMotivo] = useState<MotivoNovedad>('cliente_ausente')
  const [detalle, setDetalle] = useState('')
  return (
    <Pantalla titulo={`¿Qué pasó con ${d.codigo}?`} volver={`/domicilio/${d.id}`} ancho="forma" alEnviar={async () => { if (await hacer('reportarNovedad', { domicilioId: d.id, motivo, detalle }, 'La central recibió la novedad.')) navegar(`/domicilio/${d.id}`, { replace: true }) }}
      pie={<Acciones><Boton type="submit" disabled={!detalle.trim()}>Avisar a la central</Boton></Acciones>}>
      <Opciones etiqueta="Motivo" valor={motivo} alCambiar={setMotivo} opciones={(Object.keys(MOTIVOS) as MotivoNovedad[]).map((v) => ({ v, t: MOTIVOS[v] }))} />
      <Texto etiqueta="Detalle" required placeholder="Llamé dos veces y no contesta" valor={detalle} alCambiar={setDetalle} />
    </Pantalla>
  )
}
function Devolver({ d }: { d: Domicilio }) {
  const { db, hacer } = useCuenta()
  const navegar = useNavigate()
  const negocio = useNegocio(d)
  const { servicio, producto, total } = cuentaDevolucion(db, d)
  const [prueba, setPrueba] = useState<Prueba>({ tipo: 'firma', valor: '' })
  return (
    <Pantalla titulo={`Devolver ${d.codigo}`} volver={`/domicilio/${d.id}`} ancho="forma" alEnviar={async () => { if (prueba.valor && (await hacer('confirmarDevolucion', { domicilioId: d.id, prueba }))) navegar(`/domicilio/${d.id}`, { replace: true }) }}
      pie={<Acciones><Boton type="submit" disabled={!prueba.valor}>Confirmar devolución</Boton></Acciones>}>
      <p>Entrega el producto en <b className="font-semibold">{d.recogida.direccion}</b> y registra quién lo recibe.</p>
      {total > 0 && <div className="superficie flex items-center justify-between gap-3 py-2!"><span className="text-suave">Cobra ahora a {negocio.nombre}{producto > 0 && <span className="block text-sm">{servicio > 0 && `${pesos(servicio)} del servicio y `}{pesos(producto)} que le pagaste al recoger</span>}</span><span className="importe text-2xl">{pesos(total)}</span></div>}
      <CapturaPrueba tipos={['firma', 'foto']} valor={prueba} alCambiar={setPrueba} />
    </Pantalla>
  )
}
