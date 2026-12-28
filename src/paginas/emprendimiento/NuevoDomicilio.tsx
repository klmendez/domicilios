// Pedir un domicilio, una pregunta por pantalla. Lo dictado, lo pegado y los clientes
// frecuentes saltan lo que ya está resuelto.
import { ClipboardPaste, HandCoins, Map as IconoMapa, Mic, Minus, Motorbike, Package, PackagePlus, Pause, PencilLine, Plus, RotateCcw, Route as IconoRuta, Send, ShoppingBag, Store, UserRound, Users, Wallet, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom'
import { MAXIMO_ENTREGAS, clientesFrecuentes, delEnvio, domiciliosVisibles, nombreZona, sinDestino, zonaDe } from '../../dominio/consultas'
import { entenderPedido } from '../../dominio/mensaje'
import type { Medio, Punto, QuienPaga, TipoServicio } from '../../dominio/tipos'
import { useCuenta } from '../../datos/sesion'
import { cargarCiudad } from '../../mapa/direcciones'
import { Boton, BotonIcono, CONTROL, Casilla, Dinero, Nota, Opciones, Texto, claseBoton, useEscritorio } from '../../ui/base'
import { NotaEstado, OpcionCotizacion } from '../../ui/Ficha'
import { MEDIOS, entreTarifas, pesos } from '../../ui/formato'
import { Buscar } from '../../ui/ListaDomicilios'
import { AccesoAncho, AccesoCircular, AccionCircular } from '../../ui/inicio'
import { Ondas } from '../../ui/Ondas'
import { Acciones, Avatar, Exito, Fila, Filas, Llamado, Paginas, Pantalla, Redondo } from '../../ui/pantalla'
import { SelectorPunto, puntoCompleto, type PuntoParcial } from '../../ui/SelectorPunto'
import { hayVoz, useDictado } from '../../ui/voz'
import {
  aEntrada, abonoMalo, abrirParte, agregarParte, borrarBorrador, completas, conCliente, conDomicilio, desdeMensaje, empezado, enBlanco, guardarBorrador, leerBorrador, listo, partes, pasosDe, porCobrar, productoFinal,
  quitarParte, servicio, siguiente, telefonoMalo, vacio,
  type Abono, type Arranque, type Campo, type Paso, type Pedido,
} from './pedido'

const PAGA: Record<QuienPaga, string> = { destinatario: 'Quien recibe', emprendimiento: 'Mi negocio', mixto: 'Entre los dos' }
/** Quién puede pagar el domicilio, según quién pide. Un invitado no tiene cuenta donde sumarlo: paga al recoger. */
function useQuienPaga() {
  const { usuario } = useCuenta()
  return usuario.invitado ? { ...PAGA, emprendimiento: 'Yo' } : PAGA
}

export function NuevoDomicilio() {
  const { db, usuario, hacer } = useCuenta()
  const navegar = useNavigate()
  const { state } = useLocation()
  const e = db.emprendimientos.find((x) => x.id === usuario.id)!
  const clientes = clientesFrecuentes(db, usuario.id)
  const [p, setP] = useState<Pedido>(() => {
    const { telefono, direccionId, domicilioId } = (state ?? {}) as Arranque
    const anterior = domicilioId && domiciliosVisibles(db, usuario).find((x) => x.id === domicilioId)
    if (anterior) return conDomicilio(anterior)
    const c = telefono && clientes.find((x) => x.telefono === telefono)
    const d = direccionId && e.direcciones.find((x) => x.id === direccionId)
    if (c) return conCliente(vacio(e.punto), c)
    if (d) return { ...vacio(e.punto), entrega: { direccion: d.direccion, lat: d.lat, lng: d.lng } }
    return leerBorrador(usuario.id, vacio(e.punto)) ?? vacio(e.punto)
  })
  useEffect(() => { if (empezado(p)) guardarBorrador(usuario.id, p) }, [p])

  const cobertura = (x: Punto) => !!zonaDe(db, x)
  /** `campos`: lo que la persona ya miró deja de estar marcado. */
  const poner = (x: Partial<Pedido>, ...campos: Campo[]) => setP((y) => ({ ...y, ...x, marcados: y.marcados.filter((c) => !campos.includes(c)) }))
  const ir = (paso: string) => navegar(`/nuevo/${paso}`)
  /** Desde el resumen se corrige una sola cosa y se vuelve a él. */
  const editando = !!(state as { editar?: boolean } | null)?.editar
  const seguir = (desde: Paso) => {
    if (editando) return navegar(-1)
    const pasos = pasosDe(p), i = pasos.indexOf(desde)
    ir(pasos.slice(i + 1).find((x) => x === 'revisar' || !listo(p, x, cobertura))!)
  }
  function empezarCon(nuevo: Pedido) { setP(nuevo); ir(siguiente(nuevo, cobertura)) }
  /** `otra`: el mensaje es una entrega más del mismo envío, no un pedido nuevo. */
  async function leer(texto: string, otra = false) {
    const ciudad = await cargarCiudad().catch(() => null)
    const r = entenderPedido(texto, clientes, ciudad?.esLugar)
    const cifras = (t: string) => t.replace(/\D/g, '').slice(-10)
    const nuevo = desdeMensaje(otra ? { ...vacio(e.punto), recogida: p.recogida, aceptarPrimeraCotizacion: p.aceptarPrimeraCotizacion, hechas: p.hechas, pos: p.pos } : vacio(e.punto), texto, r, r.telefono ? clientes.find((c) => cifras(c.telefono) === cifras(r.telefono!)) : undefined)
    // Una dirección clara se ubica sola; si es dudosa, la persona elige el punto.
    if (nuevo.entrega.lat === null && nuevo.entrega.direccion && ciudad) {
      const s = ciudad.buscar(nuevo.entrega.direccion)
      if (s.length === 1 && s[0].segura) nuevo.entrega = { direccion: nuevo.entrega.direccion, lat: s[0].lat, lng: s[0].lng }
    }
    setP(nuevo)
    navegar(`/nuevo/${nuevo.marcados.length ? siguiente(nuevo, cobertura) : 'entrega'}`)
  }
  async function enviar() {
    if (completas(p, cobertura).includes(false)) return
    const [primera, ...otras] = partes(p).map(aEntrada)
    const r = await hacer('crearDomicilio', { emprendimientoId: usuario.id, aceptarPrimeraCotizacion: !!p.aceptarPrimeraCotizacion, recogida: p.recogida as Punto, ...primera, ...(p.tipo && { tipo: p.tipo }), ...(otras.length && { otras }) })
    if (!r) return
    borrarBorrador(usuario.id)
    navegar(`/nuevo/enviada/${r.resultado ?? 'pendiente'}`, { replace: true, state: { automatica: p.aceptarPrimeraCotizacion } })
  }

  const x: Ctx = { p, poner, seguir, editando, cobertura }
  const elegir = { p, seguir: () => ir(siguiente(p, cobertura)), aMano: () => { setP(vacio(e.punto)); borrarBorrador(usuario.id); ir('entrega') } }
  // La entrega en blanco se descarta al volver al resumen, no mientras se sale de él.
  const sumando = useRef(false)
  const agregar = () => { sumando.current = true; setP(agregarParte(p)); ir('otra') }
  const descartar = () => { if (!sumando.current) setP(quitarParte(p)) }
  const empezar = (tipo: TipoServicio) => empezarCon(servicio(tipo, e.punto, usuario))
  return (
    <Routes>
      <Route index element={usuario.invitado ? <QueNecesitas p={p} seguir={elegir.seguir} empezar={empezar} /> : <Elegir {...elegir} />} />
      {!usuario.invitado && <Route path="domiciliario/*" element={<PedirMovil />} />}
      <Route path="envio" element={<Elegir {...elegir} volver="/nuevo" />} />
      <Route path="dictar" element={<Dictar inicial={p.texto} alLeer={leer} />} />
      <Route path="pegar" element={<Pegar inicial={p.texto} alLeer={leer} />} />
      <Route path="otra" element={enBlanco(p) ? <Elegir p={p} seguir={elegir.seguir} aMano={() => ir('entrega')} otra={() => { sumando.current = false }} /> : <Navigate to="/nuevo/revisar" replace />} />
      <Route path="otra/dictar" element={<Dictar inicial="" alLeer={(t) => leer(t, true)} volver="/nuevo/otra" />} />
      <Route path="otra/pegar" element={<Pegar inicial="" alLeer={(t) => leer(t, true)} volver="/nuevo/otra" />} />
      <Route path="recogida" element={<Recogida {...x} />} />
      <Route path="entrega" element={<Entrega {...x} />} />
      <Route path="mapa/:cual" element={<EnMapa {...x} />} />
      <Route path="destinatario" element={<Destinatario {...x} />} />
      <Route path="clientes" element={<Clientes alElegir={(c) => empezarCon(conCliente(p, c))} />} />
      <Route path="producto" element={<Producto {...x} />} />
      <Route path="cobro" element={<Cobro {...x} />} />
      <Route path="abono" element={<RegistrarAbono {...x} />} />
      <Route path="pago" element={<Pago {...x} />} />
      <Route path="una" element={p.hechas.length && listo(p, 'revisar', cobertura) ? <UnaEntrega {...x} quitar={() => { setP(quitarParte(p)); navegar('/nuevo/revisar', { replace: true }) }} /> : <Navigate to="/nuevo/revisar" replace />} />
      <Route path="revisar" element={p.hechas.length ? <RevisarVarias {...x} enviar={enviar} agregar={agregar} descartar={descartar}
        abrir={(i) => { const y = abrirParte(p, i); setP(y); ir(listo(y, 'revisar', cobertura) ? 'una' : siguiente(y, cobertura)) }} />
        : listo(p, 'revisar', cobertura) ? <Revisar {...x} enviar={enviar} agregar={agregar} /> : <Navigate to={empezado(p) ? `/nuevo/${siguiente(p, cobertura)}` : '/nuevo'} replace />} />
      <Route path="enviada/:id" element={<Enviada limpiar={() => setP(vacio(e.punto))} />} />
      <Route path="*" element={<Navigate to="/nuevo" replace />} />
    </Routes>
  )
}
interface Ctx { p: Pedido; poner: (x: Partial<Pedido>, ...campos: Campo[]) => void; seguir: (desde: Paso) => void; editando: boolean; cobertura: (x: Punto) => boolean }

// ----------------------------------------------------------- Cómo pedirlo
const SinTerminar = ({ p, seguir }: { p: Pedido; seguir: () => void }) => empezado(p) && <button type="button" onClick={seguir} className="flex min-h-13 items-center gap-3 rounded-xl bg-naranja-claro px-3.5 py-2 text-left"><Package size={22} strokeWidth={1.8} aria-hidden className="shrink-0 text-naranja-texto" /><span className="min-w-0 flex-1 truncate text-sm font-semibold">Pedido sin terminar{p.hechas.length ? ` con ${partes(p).length} entregas` : p.nombre && !p.tipo && ` para ${p.nombre}`}</span><span className="text-sm font-semibold text-naranja-texto">Continuar</span></button>
/** Un invitado también puede encargar una compra o una vuelta. */
function QueNecesitas({ p, seguir, empezar }: { p: Pedido; seguir: () => void; empezar: (t: TipoServicio) => void }) {
  return (
    <Pantalla titulo="Nuevo domicilio" volver="/" encabezado="¿Qué necesitas?" ancho="forma">
      <AccionCircular a="/nuevo/envio" icono={Package} titulo={<>Enviar<br />algo</>} />
      <div className="grid grid-cols-2 gap-4">
        <AccesoCircular alTocar={() => empezar('compra')} icono={ShoppingBag} titulo="Que me compren algo" detalle="Lo pagas cuando te llegue" />
        <AccesoCircular alTocar={() => empezar('vuelta')} icono={IconoRuta} titulo="Vuelta o trámite" detalle="Llevar papeles, pagar, reclamar" />
      </div>
      <SinTerminar p={p} seguir={seguir} />
      <p className="py-2 text-center text-xs text-suave">La central te envía el precio y tú decides si lo aceptas.</p>
    </Pantalla>
  )
}
/** `otra`: una entrega más para el mismo envío; se avisa cuando la pantalla ya abrió. */
function Elegir({ p, seguir, aMano, volver = '/', otra }: { p: Pedido; seguir: () => void; aMano: () => void; volver?: string; otra?: () => void }) {
  const { usuario } = useCuenta()
  useEffect(() => otra?.(), [])
  const base = otra ? '/nuevo/otra' : '/nuevo'
  return (
    <Pantalla titulo={otra ? `Entrega ${partes(p).length}` : 'Nuevo domicilio'} volver={otra ? '/nuevo/revisar' : volver} encabezado={otra ? '¿Cómo agregas esta entrega?' : '¿Cómo quieres solicitarlo?'} ancho="forma">
      <AccionCircular a={hayVoz ? `${base}/dictar` : `${base}/pegar`} icono={hayVoz ? Mic : ClipboardPaste} titulo={hayVoz ? <>Dictar<br />pedido</> : <>Pegar<br />mensaje</>} />
      <div className="grid grid-cols-2 gap-4">
        <AccesoCircular a={hayVoz ? `${base}/pegar` : `${base}/dictar`} icono={hayVoz ? ClipboardPaste : Mic} titulo={hayVoz ? 'Pegar mensaje' : 'Dictar pedido'} detalle={hayVoz ? 'Usa el mensaje de tu cliente' : 'Escribe los datos del envío'} />
        <AccesoCircular alTocar={aMano} icono={PencilLine} titulo="Registro manual" detalle="Completa los datos paso a paso" />
      </div>
      {!otra && <SinTerminar p={p} seguir={seguir} />}
      {!otra && !usuario.invitado && <div className="[@media(max-height:680px)]:-my-2"><AccesoAncho a="/nuevo/domiciliario" icono={Motorbike} titulo="Solo pedir un domiciliario" detalle="Él anota a dónde va cuando recoja" /></div>}
      <p className="py-2 text-center text-xs text-suave [@media(max-height:700px)]:hidden">{otra ? 'Sale de la misma recogida. ' : ''}Podrás revisar los datos antes de enviar la solicitud.</p>
    </Pantalla>
  )
}

/** Para cuando hay afán: un domiciliario en el negocio, y él anota la entrega al llegar. */
function PedirMovil() {
  const { db, usuario, hacer, ahora } = useCuenta()
  const navegar = useNavigate()
  const e = db.emprendimientos.find((x) => x.id === usuario.id)!
  const [recogida, setRecogida] = useState<PuntoParcial>(e.punto)
  const [producto, setProducto] = useState('')
  const [quienPaga, setQuienPaga] = useState<'destinatario' | 'emprendimiento'>('destinatario')
  const mal = !puntoCompleto(recogida) || !zonaDe(db, recogida)
  const { abre, cierra } = db.configuracion, hora = new Date(ahora).toTimeString().slice(0, 5)
  async function pedir() {
    if (mal) return
    const r = await hacer('pedirMovil', { recogida: recogida as Punto, producto, quienPaga })
    if (r) navegar(`/nuevo/enviada/${r.resultado}`, { replace: true })
  }
  return (
    <Routes>
      <Route index element={(
        <Pantalla titulo="Pedir domiciliario" volver="/nuevo" encabezado="Que venga un domiciliario" ancho="forma" alEnviar={pedir} pie={<Acciones><Boton type="submit" icono={Send} disabled={mal}>Pedir domiciliario</Boton></Acciones>}>
          <Opciones etiqueta="¿Quién paga el domicilio?" valor={quienPaga} alCambiar={setQuienPaga} opciones={[{ v: 'destinatario', t: PAGA.destinatario, detalle: 'Se cobra al entregar', icono: UserRound }, { v: 'emprendimiento', t: PAGA.emprendimiento, detalle: 'Se suma a tus cuentas', icono: Store }]} />
          <Texto etiqueta="¿Qué lleva? (opcional)" placeholder="Un sobre, dos cajas" autoComplete="off" valor={producto} alCambiar={setProducto} />
          <Nota>El domicilio cuesta {entreTarifas(db)}, según la zona de entrega. Al pedirlo aceptas esa tarifa, y te avisamos el valor.</Nota>
          {(hora < abre || hora >= cierra) && <Nota tono="ambar">La central atiende de {abre} a {cierra}. Lo asignará al abrir.</Nota>}
          <Cambiar a="/nuevo/domiciliario/recogida" icono={Store} titulo={mal ? 'Recogida fuera de cobertura' : 'Recogemos en'} detalle={recogida.direccion || 'Elige el sitio'} />
        </Pantalla>
      )} />
      <Route path="recogida" element={(
        <Pantalla titulo="Recogida" volver="/nuevo/domiciliario" encabezado="¿Dónde recogemos?" ancho="forma" alEnviar={() => navegar(-1)} pie={<Acciones><Boton type="submit" disabled={mal}>Guardar</Boton></Acciones>}>
          <SelectorPunto flexible etiqueta="Sede o dirección" tipo="recogida" valor={recogida} alCambiar={setRecogida} circulos={db.zonas.filter((z) => z.activa)} guardadas={[{ id: 'negocio', etiqueta: 'Mi negocio', ...e.punto }, ...e.direcciones].slice(0, 4)} />
          {puntoCompleto(recogida) && mal && <Nota tono="rojo">La recogida está fuera de la zona de cobertura.</Nota>}
        </Pantalla>
      )} />
      <Route path="*" element={<Navigate to="/nuevo/domiciliario" replace />} />
    </Routes>
  )
}

const AVISO_VOZ = 'Revisa los datos antes de enviar. Tu navegador puede procesar el audio mediante su servicio de voz.'
function Dictar({ inicial, alLeer, volver = '/nuevo' }: { inicial: string; alLeer: (t: string) => Promise<void>; volver?: string }) {
  const v = useDictado(inicial)
  // Al abrir la pantalla ya se está escuchando: es lo que se vino a hacer.
  useEffect(() => { if (hayVoz && !inicial) v.empezar() }, [])
  const reloj = `${String(Math.floor(v.segundos / 60)).padStart(2, '0')}:${String(v.segundos % 60).padStart(2, '0')}`
  return (
    <Pantalla titulo="Dictar pedido" volver={volver} ancho="forma"
      pie={<Acciones><Boton disabled={!v.texto.trim()} onClick={() => { v.pausar(); return alLeer(v.texto) }}>Finalizar y revisar</Boton></Acciones>}>
      <div className="flex flex-col items-center gap-1 text-center">
        <p role="status" className={`inline-flex h-8 items-center gap-2 rounded-full px-3 text-sm font-semibold ${v.oyendo ? 'bg-naranja-claro text-naranja-texto' : 'bg-[#eaeef4] text-[#505c70]'}`}><span aria-hidden className={`size-2 rounded-full ${v.oyendo ? 'bg-naranja' : 'bg-control'}`} />{v.oyendo ? 'Escuchando' : 'En pausa'}</p>
        <h2 className="mt-1 text-[1.375rem] font-bold leading-7 tracking-tight">{v.oyendo ? 'Te escuchamos' : hayVoz ? 'Toca para hablar' : 'Escribe el pedido'}</h2>
        <p className="tabular-nums text-suave" aria-label="Duración">{reloj}</p>
      </div>
      {hayVoz && (
        <div className="flex min-h-26 max-h-52 grow basis-0 items-center justify-center gap-4">
          <Ondas activa={v.oyendo} pulso={v.pulso} />
          <button type="button" onClick={v.oyendo ? v.pausar : v.empezar} aria-label={v.oyendo ? 'Pausar el dictado' : 'Dictar'} aria-pressed={v.oyendo}
            className={`grid size-24 shrink-0 place-items-center rounded-full text-white transition-[background-color,box-shadow,scale] duration-250 active:scale-95 ${v.oyendo ? 'bg-azul shadow-[0_0_0_10px_rgb(21_83_183/0.12),0_0_0_20px_rgb(21_83_183/0.06)]' : 'bg-control'}`}><Mic size={40} strokeWidth={1.8} aria-hidden /></button>
          <Ondas activa={v.oyendo} pulso={v.pulso} espejo />
        </div>
      )}
      <Mensaje valor={v.texto} alCambiar={v.escribir} />
      {v.aviso && <p role="alert" className="text-sm font-medium text-rojo-texto">{v.aviso}</p>}
      {hayVoz && <div className="flex gap-2 *:flex-1"><Boton variante="secundario" icono={v.oyendo ? Pause : Mic} onClick={v.oyendo ? v.pausar : v.empezar}>{v.oyendo ? 'Pausar' : 'Seguir'}</Boton><Boton variante="secundario" icono={RotateCcw} onClick={v.repetir}>Repetir</Boton></div>}
      <p className="text-xs text-suave">{AVISO_VOZ}</p>
    </Pantalla>
  )
}
const Mensaje = ({ valor, alCambiar, alPegar, crece }: { valor: string; alCambiar: (v: string) => void; alPegar?: (v: string) => void; crece?: boolean }) => (
  <label className={`flex min-h-0 flex-col ${crece ? 'grow' : ''}`}><span className="mb-1.5 text-sm font-medium">Tu mensaje</span>
    <textarea rows={3} maxLength={4000} value={valor} onChange={(e) => alCambiar(e.target.value)} placeholder="Una torta para Laura, 310 555 1234, Calle 5 # 6-20. Cuesta 50 mil y ya abonó 20 mil."
      onPaste={alPegar && ((e) => { const campo = e.currentTarget; if (e.clipboardData.getData('text').trim().length > 12) setTimeout(() => alPegar(campo.value)) })}
      className={`${CONTROL} resize-none py-2.5 ${crece ? 'min-h-32 grow' : ''}`} /></label>
)
function Pegar({ inicial, alLeer, volver = '/nuevo' }: { inicial: string; alLeer: (t: string) => Promise<void>; volver?: string }) {
  const [texto, setTexto] = useState(inicial)
  const [aviso, setAviso] = useState('')
  async function pegar() {
    try { const t = (await navigator.clipboard.readText()).trim().slice(0, 4000); if (!t) return setAviso('No hay nada copiado. Copia primero el mensaje.'); setAviso(''); setTexto(t) } catch { setAviso('Mantén pulsado el cuadro y elige Pegar.') }
  }
  return (
    <Pantalla titulo="Pegar mensaje" volver={volver} ancho="forma" encabezado="Pega lo que te escribió tu cliente" pie={<Acciones><Boton disabled={!texto.trim()} onClick={() => alLeer(texto)}>Llenar el pedido</Boton></Acciones>}>
      <Mensaje valor={texto} alCambiar={setTexto} crece />
      {'clipboard' in navigator && <Boton variante="accion" icono={ClipboardPaste} onClick={pegar}>Pegar lo copiado</Boton>}
      {aviso && <p role="alert" className="text-sm font-medium text-ambar-texto">{aviso}</p>}
      <p className="text-sm text-suave">Sirve cualquier mensaje, también con un enlace de Google Maps. Tú revisas antes de enviar.</p>
    </Pantalla>
  )
}

// ------------------------------------------------------------------ Pasos
const progreso = (p: Pedido, paso: Paso) => ({ paso: pasosDe(p).indexOf(paso) + 1, de: pasosDe(p).length })
const titular = (p: Pedido) => (p.tipo === 'compra' ? 'Nueva compra' : p.tipo === 'vuelta' ? 'Vuelta o trámite' : p.hechas.length ? `Entrega ${p.pos + 1}` : 'Nuevo domicilio')
const atras = (p: Pedido) => (p.hechas.length ? '/nuevo/revisar' : '/nuevo')
const Marcar = ({ p, c, children }: { p: Pedido; c: Campo; children: ReactNode }) => <div data-llenado={p.marcados.includes(c) || undefined} className="min-w-0">{children}</div>
/** Marco de cada paso: avance, pregunta y un solo botón. */
function Pregunta({ paso, x, titulo, impedido, children }: { paso: Paso; x: Ctx; titulo: string; impedido?: boolean; children: ReactNode }) {
  return (
    <Pantalla titulo={titular(x.p)} volver={atras(x.p)} progreso={x.editando ? undefined : progreso(x.p, paso)} encabezado={titulo} ancho="forma" lateral={<Resumen {...x} />} alEnviar={() => { if (!impedido) x.seguir(paso) }}
      pie={<Acciones><Boton type="submit" disabled={impedido}>{x.editando ? 'Guardar' : 'Continuar'}</Boton></Acciones>}>{children}</Pantalla>
  )
}
const Cambiar = ({ a, titulo, detalle, icono: Icono }: { a: string; titulo: string; detalle: string; icono: LucideIcon }) => (
  <Link to={a} className="flex min-h-12 items-center gap-3 border-t border-borde pt-2"><Icono size={20} strokeWidth={1.8} aria-hidden className="shrink-0 text-suave" /><span className="min-w-0 flex-1"><span className="block text-xs text-suave">{titulo}</span><span className="block truncate text-sm font-medium">{detalle}</span></span><span className="text-sm font-semibold text-azul">Cambiar</span></Link>
)

function Entrega(x: Ctx) {
  const { db, ahora } = useCuenta()
  const { p, poner, cobertura } = x
  const fuera = p.entrega.lat !== null && !cobertura(p.entrega as Punto)
  const recogidaMal = p.tipo !== 'compra' && (!puntoCompleto(p.recogida) || !cobertura(p.recogida))
  const zona = p.entrega.lat !== null ? zonaDe(db, p.entrega as Punto) : undefined
  const { abre, cierra } = db.configuracion, hora = new Date(ahora).toTimeString().slice(0, 5)
  return (
    <Pregunta paso="entrega" x={x} titulo={p.tipo === 'vuelta' ? '¿A dónde hay que ir?' : '¿A dónde lo llevamos?'} impedido={!puntoCompleto(p.entrega) || fuera || recogidaMal}>
      <div data-llenado={p.marcados.includes('entrega') || undefined} className="flex grow flex-col">
        <SelectorPunto flexible etiqueta={p.tipo === 'vuelta' ? 'Dirección' : 'Dirección de entrega'} tipo="entrega" valor={p.entrega} alCambiar={(entrega) => poner({ entrega }, ...(entrega.direccion !== p.entrega.direccion ? ['entrega' as const] : []))} circulos={db.zonas.filter((z) => z.activa)}
          junto={<Link to="/nuevo/mapa/entrega" className={`${claseBoton('texto')} px-2!`}><IconoMapa size={18} strokeWidth={1.9} aria-hidden />Mapa</Link>} />
      </div>
      {fuera ? <Nota tono="rojo">Ese punto está fuera de la zona de cobertura.</Nota> : hora < abre || hora >= cierra ? <Nota tono="ambar">La central atiende de {abre} a {cierra}. La cotizará al abrir.</Nota>
        : zona && <p className="text-sm text-suave">Zona {nombreZona(db, zona.id)}, desde {pesos(zona.tarifa)}, por confirmar.</p>}
      <Marcar p={p} c="indicaciones"><Texto etiqueta="Barrio, torre o referencia (opcional)" autoComplete="off" valor={p.indicaciones} alCambiar={(indicaciones) => poner({ indicaciones }, 'indicaciones')} /></Marcar>
      {!p.hechas.length && p.tipo !== 'compra' && <Cambiar a="/nuevo/recogida" icono={Store} titulo={recogidaMal ? 'Recogida fuera de cobertura' : p.tipo === 'vuelta' ? 'Empezamos en' : 'Recogemos en'} detalle={p.recogida.direccion || 'Elige el sitio'} />}
    </Pregunta>
  )
}
function Recogida(x: Ctx) {
  const { p, poner, cobertura } = x
  const { db, usuario } = useCuenta()
  const navegar = useNavigate()
  const e = db.emprendimientos.find((y) => y.id === usuario.id)!
  const fuera = p.recogida.lat !== null && !cobertura(p.recogida as Punto)
  if (p.tipo === 'compra') return (
    <Pregunta paso="recogida" x={x} titulo="¿Dónde lo compramos?" impedido={!puntoCompleto(p.recogida) || fuera}>
      <SelectorPunto flexible etiqueta="Tienda o dirección" tipo="recogida" valor={p.recogida} alCambiar={(recogida) => poner({ recogida })} circulos={db.zonas.filter((z) => z.activa)}
        junto={<Link to="/nuevo/mapa/recogida" className={`${claseBoton('texto')} px-2!`}><IconoMapa size={18} strokeWidth={1.9} aria-hidden />Mapa</Link>} />
      {fuera && <Nota tono="rojo">Ese sitio está fuera de la zona de cobertura.</Nota>}
    </Pregunta>
  )
  return (
    <Pantalla titulo={p.tipo ? 'Punto de partida' : 'Recogida'} volver={p.hechas.length ? '/nuevo/revisar' : '/nuevo/entrega'} encabezado={p.tipo ? '¿Dónde empezamos?' : '¿Dónde recogemos?'} ancho="forma" alEnviar={() => navegar(-1)} pie={<Acciones><Boton type="submit" disabled={!puntoCompleto(p.recogida) || fuera}>Guardar</Boton></Acciones>}>
      <SelectorPunto flexible etiqueta="Sede o dirección" tipo="recogida" valor={p.recogida} alCambiar={(recogida) => poner({ recogida })} circulos={db.zonas.filter((z) => z.activa)}
        guardadas={[{ id: 'negocio', etiqueta: usuario.invitado ? 'Mi dirección' : 'Mi negocio', ...e.punto }, ...e.direcciones].slice(0, 4)} />
      {fuera && <Nota tono="rojo">La recogida está fuera de la zona de cobertura.</Nota>}
    </Pantalla>
  )
}
function EnMapa({ p, poner, cobertura }: Ctx) {
  const { cual } = useParams()
  const { db } = useCuenta()
  const navegar = useNavigate()
  const campo = cual === 'recogida' ? 'recogida' : 'entrega'
  const [punto, setPunto] = useState<PuntoParcial>(p[campo])
  const fuera = punto.lat !== null && !cobertura(punto as Punto)
  return (
    <Pantalla titulo={campo === 'entrega' ? 'Punto de entrega' : 'Punto de recogida'} volver={`/nuevo/${campo}`} ancho="medio" alEnviar={() => { poner({ [campo]: punto }, ...(campo === 'entrega' ? ['entrega' as const] : [])); navegar(-1) }}
      pie={<Acciones><Boton type="submit" disabled={!puntoCompleto(punto) || fuera}>{fuera ? 'Fuera de cobertura' : 'Confirmar este punto'}</Boton></Acciones>}>
      <SelectorPunto flexible central etiqueta="Buscar una dirección" tipo={campo} valor={punto} alCambiar={setPunto} circulos={db.zonas.filter((z) => z.activa)} />
    </Pantalla>
  )
}
function Destinatario(x: Ctx) {
  const { db, usuario } = useCuenta()
  const { p, poner } = x
  const clientes = clientesFrecuentes(db, usuario.id)
  return (
    <Pregunta paso="destinatario" x={x} titulo={p.tipo === 'vuelta' ? '¿A quién llamamos si hay dudas?' : '¿Quién recibe?'} impedido={!p.nombre.trim() || !!telefonoMalo(p.telefono)}>
      <Marcar p={p} c="nombre"><Texto etiqueta="Nombre" required autoComplete="off" valor={p.nombre} alCambiar={(nombre) => poner({ nombre }, 'nombre')} /></Marcar>
      <Marcar p={p} c="telefono"><Texto etiqueta="Celular" type="tel" required autoComplete="off" validar={telefonoMalo} valor={p.telefono} alCambiar={(telefono) => poner({ telefono }, 'telefono')} /></Marcar>
      {clientes.length > 0 && !x.editando && <Filas><Fila a="/nuevo/clientes" antes={<Redondo icono={Users} />} titulo="Elegir un cliente frecuente" detalle="Llena nombre, celular y dirección" /></Filas>}
    </Pregunta>
  )
}
function Clientes({ alElegir }: { alElegir: (c: ReturnType<typeof clientesFrecuentes>[number]) => void }) {
  const { db, usuario } = useCuenta()
  const [q, setQ] = useState('')
  const lista = clientesFrecuentes(db, usuario.id).filter((c) => `${c.nombre} ${c.telefono}`.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <Pantalla titulo="Clientes frecuentes" volver="/nuevo/destinatario" ancho="forma">
      <Buscar etiqueta="Buscar por nombre o celular" valor={q} alCambiar={setQ} />
      <Paginas items={lista} clave={q} etiqueta="Clientes" icono={Users} vacio="Ningún cliente coincide." llave={(c) => c.telefono}>{(c) => <Fila alTocar={() => alElegir(c)} antes={<Avatar nombre={c.nombre} />} titulo={c.nombre} detalle={c.entrega.direccion} />}</Paginas>
    </Pantalla>
  )
}
function Producto(x: Ctx) {
  const { usuario } = useCuenta()
  const { p, poner } = x
  const n = Math.max(1, Number(p.cantidad) || 1)
  return (
    <Pregunta paso="producto" x={x} titulo={p.tipo === 'compra' ? '¿Qué compramos?' : p.tipo === 'vuelta' ? '¿Qué hay que hacer?' : '¿Qué enviamos?'} impedido={!p.producto.trim()}>
      <Marcar p={p} c="producto"><Texto etiqueta="Descripción" required autoComplete="off" placeholder={p.tipo === 'compra' ? 'Un acetaminofén y una gaseosa' : p.tipo === 'vuelta' ? 'Recoger un sobre y llevarlo a la notaría' : 'Torta de chocolate'} valor={p.producto} alCambiar={(producto) => poner({ producto }, 'producto')} /></Marcar>
      {!p.tipo && <div className="superficie flex min-h-13 items-center justify-between py-1!"><span id="cantidad" className="text-sm font-medium">Cantidad</span>
        <div role="group" aria-labelledby="cantidad" className="flex items-center gap-1"><BotonIcono icono={Minus} texto="Quitar uno" disabled={n < 2} onClick={() => poner({ cantidad: String(n - 1) })} className="text-azul disabled:text-control" /><output className="min-w-8 text-center text-lg font-bold tabular-nums">{n}</output><BotonIcono icono={Plus} texto="Agregar uno" disabled={n > 98} onClick={() => poner({ cantidad: String(n + 1) })} className="text-azul" /></div></div>}
      <Texto etiqueta={p.tipo ? 'Algo más que debamos saber (opcional)' : 'Cuidados al transportarlo (opcional)'} placeholder={p.tipo === 'compra' ? 'Si no hay esa marca, llámame' : p.tipo ? 'Preguntar por la ventanilla 3' : 'Llevar derecha, es frágil'} autoComplete="off" valor={p.transporte} alCambiar={(transporte) => poner({ transporte })} />
      {!usuario.invitado && <Texto etiqueta="Referencia interna (opcional)" placeholder="Número de factura o pedido" autoComplete="off" valor={p.referencia} alCambiar={(referencia) => poner({ referencia })} />}
    </Pregunta>
  )
}
function Cobro(x: Ctx) {
  const { p, poner } = x
  const saldo = porCobrar(p)
  if (p.tipo === 'compra') return (
    <Pregunta paso="cobro" x={x} titulo="¿Hasta cuánto podemos gastar?" impedido={!p.valor}>
      <Dinero etiqueta="Máximo para la compra" required valor={p.valor} alCambiar={(valor) => poner({ valor })} />
      <Nota>El domiciliario paga la compra y al recibir la pagas tú: lo que costó, más el domicilio. Si se pasa del máximo, te llama antes.</Nota>
    </Pregunta>
  )
  return (
    <Pregunta paso="cobro" x={x} titulo="¿Cuánto cobramos?" impedido={p.valor === null || abonoMalo(p)}>
      <Marcar p={p} c="valor"><Dinero etiqueta="Valor del producto" required disabled={p.valor === 0} valor={p.valor} alCambiar={(valor) => poner({ valor, abono: valor ? p.abono : null }, 'valor')} /></Marcar>
      <Casilla etiqueta="Ya está pagado: no hay que cobrar" valor={p.valor === 0} alCambiar={(si) => poner({ valor: si ? 0 : null, abono: null }, 'valor')} />
      {!!p.valor && <Marcar p={p} c="abono"><Filas><Fila a="/nuevo/abono" antes={<Redondo icono={HandCoins} />} titulo={p.abono?.importe ? `Abonó ${pesos(p.abono.importe)}` : 'Registrar un abono'}
        detalle={!p.abono ? 'Si el cliente ya pagó una parte' : p.abono.importe && p.abono.importe > p.valor ? 'Supera el valor del producto' : abonoMalo(p) ? 'Falta la referencia del pago' : p.abono.confirmado ? 'Verificado' : 'Sin verificar: se cobrará completo'} /></Filas></Marcar>}
      {p.valor !== null && <div className="superficie mt-auto flex items-end justify-between"><span className="text-suave">Cobramos al entregar</span><span className="importe text-2xl">{pesos(saldo)}</span></div>}
    </Pregunta>
  )
}
function RegistrarAbono({ p, poner }: Ctx) {
  const navegar = useNavigate()
  const [a, setA] = useState<Abono>(p.abono ?? { importe: null, medio: 'nequi', referencia: '', confirmado: false })
  if (!p.valor) return <Navigate to="/nuevo/cobro" replace />
  const supera = !!a.importe && a.importe > p.valor
  return (
    <Pantalla titulo="Abono del cliente" volver="/nuevo/cobro" ancho="forma" alEnviar={() => { if (a.importe && !supera) { poner({ abono: a }, 'abono'); navegar(-1) } }}
      acciones={p.abono && <Boton variante="texto" onClick={() => { poner({ abono: null }, 'abono'); navegar(-1) }}>Quitar</Boton>} pie={<Acciones><Boton type="submit" disabled={!a.importe || supera}>Guardar abono</Boton></Acciones>}>
      <Dinero etiqueta="Valor recibido" required valor={a.importe} alCambiar={(importe) => setA({ ...a, importe })} error={supera ? 'El abono no puede superar el valor del producto.' : undefined} ayuda={`De ${pesos(p.valor)}. Lo recibiste tú, no la central.`} />
      <Opciones etiqueta="Medio de pago" columnas valor={a.medio} alCambiar={(medio) => setA({ ...a, medio })} opciones={(Object.keys(MEDIOS) as Medio[]).map((v) => ({ v, t: MEDIOS[v] }))} />
      {a.medio !== 'efectivo' && <Texto etiqueta="Referencia del pago" required autoComplete="off" valor={a.referencia} alCambiar={(referencia) => setA({ ...a, referencia })} />}
      <Casilla etiqueta="Ya verifiqué que el dinero llegó" valor={a.confirmado} alCambiar={(confirmado) => setA({ ...a, confirmado })} />
      {!a.confirmado && <Nota tono="ambar">Mientras no lo verifiques, se cobrará el valor completo.</Nota>}
    </Pantalla>
  )
}
function Pago(x: Ctx) {
  const { p, poner } = x
  const { usuario } = useCuenta()
  const paga = useQuienPaga()
  const navegar = useNavigate()
  useEffect(() => { if (!p.pagoVisto) poner({ pagoVisto: true }) }, [])
  return (
    <Pantalla titulo={titular(p)} volver={atras(p)} progreso={x.editando ? undefined : progreso(p, 'pago')} encabezado="¿Quién paga el domicilio?" ancho="forma" lateral={<Resumen {...x} />} alEnviar={() => (x.editando ? navegar(-1) : x.seguir('pago'))}
      pie={<Acciones><Boton type="submit">{x.editando ? 'Guardar' : 'Continuar'}</Boton></Acciones>}>
      <Marcar p={p} c="quienPaga"><Opciones etiqueta="Elige una opción" valor={p.quienPaga} alCambiar={(quienPaga) => poner({ quienPaga }, 'quienPaga')}
        opciones={[{ v: 'destinatario', t: paga.destinatario, detalle: p.tipo ? 'Se cobra en el último sitio' : 'Se cobra al entregar', icono: UserRound }, { v: 'emprendimiento', t: paga.emprendimiento, detalle: usuario.invitado ? 'Le pagas al domiciliario al empezar' : 'Se suma a tus cuentas', icono: usuario.invitado ? Wallet : Store }, { v: 'mixto', t: paga.mixto, detalle: 'Repartes el valor al aceptar el precio', icono: Users }]} /></Marcar>
      <Nota>La central te enviará el precio y tú decides si lo aceptas.</Nota>
    </Pantalla>
  )
}

// --------------------------------------------------------------- Revisión
function Datos({ p }: { p: Pedido }) {
  const paga = useQuienPaga()
  const fila = (paso: Paso, Icono: LucideIcon, titulo: string, valor: string, extra: string | false, campos: Campo[]) => {
    const marcado = campos.some((c) => p.marcados.includes(c))
    return (
      <Link key={paso} to={`/nuevo/${paso}`} state={{ editar: true }} aria-label={`Editar ${titulo.toLowerCase()}`} className={`flex min-h-14 items-center gap-3 py-1.5 transition-colors ${marcado ? 'bg-naranja-claro' : 'hover:bg-azul-claro/60'}`}>
        <Icono size={21} strokeWidth={1.8} aria-hidden className={`shrink-0 ${marcado ? 'text-naranja-texto' : 'text-suave'}`} />
        <span className="min-w-0 flex-1"><span className="block text-xs text-suave">{titulo}</span><span className="block truncate font-semibold">{valor}</span>{extra && <span className="block truncate text-sm text-suave">{extra}</span>}</span>
        <PencilLine size={18} strokeWidth={1.8} aria-hidden className="shrink-0 text-azul" />
      </Link>
    )
  }
  return (
    <div className="lista">
      {p.tipo === 'compra' && fila('recogida', Store, 'Compramos en', p.recogida.direccion, false, [])}
      {p.tipo === 'vuelta' && fila('producto', IconoRuta, 'Qué hay que hacer', p.producto, p.transporte, ['producto'])}
      {fila('entrega', IconoMapa, p.tipo === 'vuelta' ? 'Vamos a' : 'Entrega', p.entrega.direccion, p.indicaciones, ['entrega', 'indicaciones'])}
      {fila('destinatario', UserRound, p.tipo === 'vuelta' ? 'Llamamos a' : 'Recibe', p.nombre, p.telefono, ['nombre', 'telefono'])}
      {p.tipo !== 'vuelta' && fila('producto', Package, p.tipo ? 'Compramos' : 'Producto', productoFinal(p), p.transporte, ['producto'])}
      {p.tipo === 'compra' && fila('cobro', Wallet, 'Máximo para la compra', pesos(p.valor ?? 0), 'Más el domicilio, al recibir', ['valor'])}
      {!p.tipo && fila('cobro', Wallet, 'Cobramos por el producto', pesos(porCobrar(p)), !!p.abono?.importe && `Abono de ${pesos(p.abono.importe)}${p.abono.confirmado ? '' : ', sin verificar'}`, ['valor', 'abono'])}
      {p.tipo !== 'compra' && fila('pago', HandCoins, 'Paga el domicilio', paga[p.quienPaga], false, ['quienPaga'])}
    </div>
  )
}
const Desde = ({ p }: { p: Pedido }) => <p className="truncate text-sm text-suave">{p.tipo ? 'Empezamos' : 'Recogemos'} en {p.recogida.direccion}. <Link to="/nuevo/recogida" className="font-semibold text-azul">Cambiar</Link></p>
const OtraEntrega = ({ alTocar }: { alTocar: () => void }) => <div className="lista"><Fila alTocar={alTocar} antes={<Redondo icono={PackagePlus} />} titulo="Agregar otra entrega" detalle="Una sola recogida, varios destinos" /></div>
/** Varias entregas de una misma recogida: cada una se abre para corregirla o quitarla. */
function RevisarVarias({ p, poner, cobertura, enviar, agregar, abrir, descartar }: Ctx & { enviar: () => Promise<void>; agregar: () => void; abrir: (i: number) => void; descartar: () => void }) {
  const lista = partes(p), bien = completas(p, cobertura)
  const paga = useQuienPaga()
  // Se devolvió sin llenarla: esa entrega no cuenta.
  const blanca = enBlanco(p)
  useEffect(() => { if (blanca) descartar() }, [blanca])
  if (blanca) return null
  return (
    <Pantalla titulo="Revisa tu envío" volver="/nuevo" detalle={`1 recogida · ${lista.length} entregas`} ancho="forma" pie={<Acciones><Boton icono={Send} disabled={bien.includes(false)} onClick={enviar}>Enviar solicitud</Boton></Acciones>}>
      <OpcionCotizacion activa={!!p.aceptarPrimeraCotizacion} cambiar={() => poner({ aceptarPrimeraCotizacion: !p.aceptarPrimeraCotizacion })} mixto={lista.some((x) => x.quienPaga === 'mixto')} />
      {lista.some((e) => e.marcados.length > 0) && <Nota tono="naranja">Abre las entregas marcadas y revisa sus datos.</Nota>}
      <ol aria-label="Entregas" className="lista">
        {lista.map((e, i) => <li key={i}><Fila alTocar={() => abrir(i)} etiqueta={`Entrega ${i + 1}, ${e.nombre || 'sin terminar'}`} titulo={e.nombre || 'Sin nombre'}
          antes={<span aria-hidden className={`grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold ${!bien[i] || e.marcados.length ? 'bg-naranja-claro text-naranja-texto' : 'bg-azul-claro text-azul'}`}>{i + 1}</span>} detalle={bien[i] ? e.entrega.direccion : 'Faltan datos'}
          despues={bien[i] && <span className="shrink-0 text-right"><span className="importe block text-base">{pesos(porCobrar(e))}</span><span className="block text-xs text-suave">envío: {paga[e.quienPaga].toLowerCase()}</span></span>} /></li>)}
      </ol>
      {lista.length < MAXIMO_ENTREGAS && <OtraEntrega alTocar={agregar} />}
      <Desde p={p} />
    </Pantalla>
  )
}
function UnaEntrega({ p, quitar }: Ctx & { quitar: () => void }) {
  return (
    <Pantalla titulo={`Entrega ${p.pos + 1}`} volver="/nuevo/revisar" ancho="forma" pie={<Acciones><Link to="/nuevo/revisar" className={claseBoton()}>Listo</Link><Boton variante="peligro" onClick={quitar}>Quitar</Boton></Acciones>}>
      {p.marcados.length > 0 && <Nota tono="naranja">Revisa los datos marcados.</Nota>}
      <Datos p={p} />
    </Pantalla>
  )
}
function Revisar({ p, poner, enviar, agregar }: Ctx & { enviar: () => Promise<void>; agregar: () => void }) {
  return (
    <Pantalla titulo="Revisa tu pedido" volver="/nuevo" ancho="forma" pie={<Acciones><Boton icono={Send} onClick={enviar}>Enviar solicitud</Boton></Acciones>}>
      <OpcionCotizacion activa={!!p.aceptarPrimeraCotizacion} cambiar={() => poner({ aceptarPrimeraCotizacion: !p.aceptarPrimeraCotizacion })} mixto={p.quienPaga === 'mixto'} />
      {p.marcados.length > 0 && <Nota tono="naranja">Revisa los datos marcados antes de enviar.</Nota>}
      <Datos p={p} />
      {!p.tipo && <OtraEntrega alTocar={agregar} />}
      {p.tipo !== 'compra' && <Desde p={p} />}
    </Pantalla>
  )
}
/** Lo que va quedando, solo en computador. */
function Resumen({ p }: Ctx) {
  const paga = useQuienPaga()
  const recibe = [p.nombre, p.telefono].filter(Boolean).join(' · ')
  const filas: [string, string][] = p.tipo === 'compra' ? [['Compramos en', p.recogida.direccion], ['Compramos', p.producto], ['Hasta', p.valor ? pesos(p.valor) : ''], ['Entrega', p.entrega.direccion], ['Recibe', recibe]]
    : p.tipo === 'vuelta' ? [['Qué hay que hacer', p.producto], ['Empezamos en', p.recogida.direccion], ['Vamos a', p.entrega.direccion], ['Llamamos a', recibe], ['Paga el domicilio', p.pagoVisto ? paga[p.quienPaga] : '']]
      : [['Entrega', p.entrega.direccion], ['Recibe', recibe], ['Producto', p.producto && productoFinal(p)], ['Cobramos', p.valor === null ? '' : pesos(porCobrar(p))], ['Paga el domicilio', p.pagoVisto ? paga[p.quienPaga] : '']]
  return (
    <div className="rounded-lg border border-borde bg-white p-5">
      <h2 className="mb-3 text-base font-bold">{p.hechas.length ? `Entrega ${p.pos + 1} de ${partes(p).length}` : 'Tu pedido'}</h2>
      {p.faltaba.length > 0 && <p className="mb-3 text-sm text-naranja-texto">Tu mensaje no decía {p.faltaba.join(', ')}.</p>}
      <dl className="grid gap-3">{filas.map(([t, v]) => <div key={t}><dt className="text-xs text-suave">{t}</dt><dd className={v ? 'font-medium' : 'text-suave'}>{v || 'Por definir'}</dd></div>)}</dl>
    </div>
  )
}
/** El pedido se vacía aquí: hacerlo antes de cambiar de pantalla sacaría a la persona del resumen. */
function Enviada({ limpiar }: { limpiar: () => void }) {
  useEffect(limpiar, [])
  const { id = '' } = useParams()
  const { state } = useLocation()
  const { db } = useCuenta()
  const escritorio = useEscritorio()
  const d = db.domicilios.find((x) => x.id === id)
  const n = d ? delEnvio(db, d).length : 1
  return (
    <Pantalla titulo="Solicitud" alVolver={undefined} volver="/" ancho="forma" pie={<Acciones>{d && <Link to={`/domicilio/${d.id}`} className={claseBoton()}>Seguir el pedido</Link>}<Link to="/nuevo" className={claseBoton('secundario')}>Pedir otro</Link></Acciones>}>
      {id === 'pendiente' ? <Exito titulo="Guardada en tu celular" tono="ambar">Se enviará sola cuando vuelva la señal.</Exito>
        : d && sinDestino(d) ? <Exito titulo="¡Domiciliario pedido!"><b className="font-semibold text-tinta">{d.codigo}</b>. Ya avisamos a los domiciliarios. La central te asigna uno y él anota a dónde va.</Exito>
        : <Exito titulo="¡Solicitud enviada!">{d && <><b className="font-semibold text-tinta">{d.codigo}</b> {n > 1 ? `con ${n} entregas` : `para ${d.destinatario.nombre}`}. </>}{d?.estado === 'solicitado' ? 'La central te enviará el precio en un momento.' : 'Consulta el estado de tu pedido.'}</Exito>}
      {state?.automatica && d?.estado === 'solicitado' && !d.aceptarPrimeraCotizacion && <Nota tono="ambar">La solicitud se envió. La aceptación automática está desactivada. Revisa el precio cuando llegue.</Nota>}
      {d?.estado === 'solicitado' && <NotaEstado d={d} />}
      {!escritorio && d?.seguimiento && n === 1 && !d.tipo && <Llamado a={`/domicilio/${d.id}/enlace`} icono={Send} accion="Abrir" tono="azul">Enlace para tu cliente</Llamado>}
    </Pantalla>
  )
}
