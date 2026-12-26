// Pedir un domicilio, una pregunta por pantalla. Lo dictado, lo pegado y los clientes
// frecuentes saltan lo que ya está resuelto.
import { ArrowRight, ClipboardPaste, HandCoins, Map as IconoMapa, Mic, Minus, Package, Pause, PencilLine, Plus, RotateCcw, Send, Store, UserRound, Users, Wallet, type LucideIcon } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link, Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom'
import { clientesFrecuentes, nombreZona, zonaDe } from '../../dominio/consultas'
import { entenderPedido } from '../../dominio/mensaje'
import type { Medio, Punto, QuienPaga } from '../../dominio/tipos'
import { useCuenta } from '../../datos/sesion'
import { cargarCiudad } from '../../mapa/direcciones'
import { Boton, BotonIcono, CONTROL, Casilla, Dinero, Nota, Opciones, Texto, claseBoton, useEscritorio } from '../../ui/base'
import { MEDIOS, pesos } from '../../ui/formato'
import { Buscar } from '../../ui/ListaDomicilios'
import { Acciones, Avatar, Exito, Fila, Filas, Llamado, Paginas, Pantalla, Redondo } from '../../ui/pantalla'
import { SelectorPunto, puntoCompleto, type PuntoParcial } from '../../ui/SelectorPunto'
import { hayVoz, useDictado } from '../../ui/voz'
import {
  PASOS, abonoMalo, borrarBorrador, conCliente, desdeMensaje, empezado, guardarBorrador, indicacionesFinales, leerBorrador, listo, porCobrar, productoFinal, siguiente, telefonoMalo, vacio,
  type Abono, type Arranque, type Campo, type Paso, type Pedido,
} from './pedido'

const PAGA: Record<QuienPaga, string> = { destinatario: 'Quien recibe', emprendimiento: 'Mi negocio', mixto: 'Entre los dos' }

export function NuevoDomicilio() {
  const { db, usuario, hacer } = useCuenta()
  const navegar = useNavigate()
  const { state } = useLocation()
  const e = db.emprendimientos.find((x) => x.id === usuario.id)!
  const clientes = clientesFrecuentes(db, usuario.id)
  const [p, setP] = useState<Pedido>(() => {
    const { telefono, direccionId } = (state ?? {}) as Arranque
    const c = telefono && clientes.find((x) => x.telefono === telefono)
    const d = direccionId && e.direcciones.find((x) => x.id === direccionId)
    if (c) return conCliente(vacio(e.punto), c)
    if (d) return { ...vacio(e.punto), entrega: { direccion: d.direccion, lat: d.lat, lng: d.lng } }
    return leerBorrador(usuario.id) ?? vacio(e.punto)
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
    const i = PASOS.indexOf(desde)
    ir(PASOS.slice(i + 1).find((x) => x === 'revisar' || !listo(p, x, cobertura))!)
  }
  function empezarCon(nuevo: Pedido) { setP(nuevo); ir(siguiente(nuevo, cobertura)) }
  async function leer(texto: string) {
    const ciudad = await cargarCiudad().catch(() => null)
    const r = entenderPedido(texto, clientes, ciudad?.esLugar)
    const cifras = (t: string) => t.replace(/\D/g, '').slice(-10)
    const nuevo = desdeMensaje(vacio(e.punto), texto, r, r.telefono ? clientes.find((c) => cifras(c.telefono) === cifras(r.telefono!)) : undefined)
    // Una dirección clara se ubica sola; si es dudosa, la persona elige el punto.
    if (nuevo.entrega.lat === null && nuevo.entrega.direccion && ciudad) {
      const s = ciudad.buscar(nuevo.entrega.direccion)
      if (s.length === 1 && s[0].segura) nuevo.entrega = { direccion: nuevo.entrega.direccion, lat: s[0].lat, lng: s[0].lng }
    }
    setP(nuevo)
    navegar(`/nuevo/${nuevo.marcados.length ? siguiente(nuevo, cobertura) : 'entrega'}`)
  }
  async function enviar() {
    if (!listo(p, 'revisar', cobertura) || p.valor === null) return
    const r = await hacer('crearDomicilio', {
      emprendimientoId: usuario.id, referencia: p.referencia.trim(), producto: productoFinal(p), valorProducto: p.valor,
      destinatario: { nombre: p.nombre.trim(), telefono: p.telefono.trim() }, recogida: p.recogida as Punto, entrega: p.entrega as Punto,
      indicaciones: indicacionesFinales(p), quienPaga: p.quienPaga, abono: p.abono?.importe ? { ...p.abono, importe: p.abono.importe } : undefined,
    })
    if (!r) return
    borrarBorrador(usuario.id)
    navegar(`/nuevo/enviada/${r.resultado ?? 'pendiente'}`, { replace: true })
  }

  const x: Ctx = { p, poner, seguir, editando, cobertura }
  return (
    <Routes>
      <Route index element={<Elegir p={p} seguir={() => ir(siguiente(p, cobertura))} aMano={() => { setP(vacio(e.punto)); borrarBorrador(usuario.id); ir('entrega') }} />} />
      <Route path="dictar" element={<Dictar inicial={p.texto} alLeer={leer} />} />
      <Route path="pegar" element={<Pegar inicial={p.texto} alLeer={leer} />} />
      <Route path="recogida" element={<Recogida {...x} />} />
      <Route path="entrega" element={<Entrega {...x} />} />
      <Route path="mapa/:cual" element={<EnMapa {...x} />} />
      <Route path="destinatario" element={<Destinatario {...x} />} />
      <Route path="clientes" element={<Clientes alElegir={(c) => empezarCon(conCliente(p, c))} />} />
      <Route path="producto" element={<Producto {...x} />} />
      <Route path="cobro" element={<Cobro {...x} />} />
      <Route path="abono" element={<RegistrarAbono {...x} />} />
      <Route path="pago" element={<Pago {...x} />} />
      <Route path="revisar" element={listo(p, 'revisar', cobertura) ? <Revisar {...x} enviar={enviar} /> : <Navigate to={empezado(p) ? `/nuevo/${siguiente(p, cobertura)}` : '/nuevo'} replace />} />
      <Route path="enviada/:id" element={<Enviada limpiar={() => setP(vacio(e.punto))} />} />
      <Route path="*" element={<Navigate to="/nuevo" replace />} />
    </Routes>
  )
}
interface Ctx { p: Pedido; poner: (x: Partial<Pedido>, ...campos: Campo[]) => void; seguir: (desde: Paso) => void; editando: boolean; cobertura: (x: Punto) => boolean }

// ----------------------------------------------------------- Cómo pedirlo
function Elegir({ p, seguir, aMano }: { p: Pedido; seguir: () => void; aMano: () => void }) {
  return (
    <Pantalla titulo="Nuevo domicilio" volver="/" encabezado="¿Cómo quieres solicitarlo?" ancho="forma">
      <p className="-mt-2 text-suave">Elige la forma más cómoda para ti.</p>
      <div className="mt-2 divide-y divide-borde border-y border-borde">
        <Forma a="/nuevo/dictar" icono={Mic} titulo="Dictar pedido" detalle="Cuéntanos qué necesitas enviar." primera />
        <Forma a="/nuevo/pegar" icono={ClipboardPaste} titulo="Pegar mensaje" detalle="Usa el mensaje de tu cliente." />
        <button type="button" onClick={aMano} className="block w-full text-left"><Forma icono={PencilLine} titulo="Registro manual" detalle="Completa los datos paso a paso." /></button>
      </div>
      {empezado(p) && <button type="button" onClick={seguir} className="flex min-h-13 items-center gap-3 rounded-md bg-naranja-claro px-3.5 py-2 text-left"><Package size={22} strokeWidth={1.8} aria-hidden className="shrink-0 text-naranja-texto" /><span className="min-w-0 flex-1 truncate text-sm font-semibold">Pedido sin terminar{p.nombre && ` para ${p.nombre}`}</span><span className="text-sm font-semibold text-naranja-texto">Continuar</span></button>}
      <div className="mt-auto pt-2"><Nota>Podrás revisar los datos antes de enviar la solicitud.</Nota></div>
    </Pantalla>
  )
}
function Forma({ a, icono, titulo, detalle, primera }: { a?: string; icono: LucideIcon; titulo: string; detalle: string; primera?: boolean }) {
  const dentro = <><Redondo icono={icono} className={`size-14! ${primera ? 'bg-azul text-white' : 'bg-azul-claro text-azul'}`} /><span className="min-w-0 flex-1"><span className="block text-[1.0625rem] font-bold leading-6">{titulo}</span><span className="block text-sm text-suave">{detalle}</span></span><ArrowRight size={20} strokeWidth={1.8} aria-hidden className="shrink-0 text-suave" /></>
  const clase = `flex min-h-22 items-center gap-4 px-3 transition-colors ${primera ? 'rounded-md bg-azul-claro' : 'hover:bg-azul-claro/60 active:bg-azul-claro'}`
  return a ? <Link to={a} className={clase}>{dentro}</Link> : <span className={clase}>{dentro}</span>
}

const AVISO_VOZ = 'Revisa los datos antes de enviar. Tu navegador puede procesar el audio mediante su servicio de voz.'
function Dictar({ inicial, alLeer }: { inicial: string; alLeer: (t: string) => Promise<void> }) {
  const v = useDictado(inicial)
  // Al abrir la pantalla ya se está escuchando: es lo que se vino a hacer.
  useEffect(() => { if (hayVoz && !inicial) v.empezar() }, [])
  const reloj = `${String(Math.floor(v.segundos / 60)).padStart(2, '0')}:${String(v.segundos % 60).padStart(2, '0')}`
  return (
    <Pantalla titulo="Dictar pedido" volver="/nuevo" ancho="forma"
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
const ALTOS = [10, 18, 30, 22, 40, 26, 14]
/** Se mueven solo cuando se reconoce voz, no como adorno. */
const Ondas = ({ activa, pulso, espejo }: { activa: boolean; pulso: number; espejo?: boolean }) => (
  <span aria-hidden className={`flex h-12 items-center gap-1 ${espejo ? '-scale-x-100' : ''}`}>
    {ALTOS.map((h, i) => <span key={`${i}-${pulso}`} className={`w-1 rounded-full bg-vivo ${activa && pulso ? 'onda' : ''}`} style={{ height: h, opacity: activa ? 0.35 + i * 0.09 : 0.2, scale: '1 0.35', animationDelay: `${i * 35}ms` }} />)}
  </span>
)
const Mensaje = ({ valor, alCambiar, alPegar, crece }: { valor: string; alCambiar: (v: string) => void; alPegar?: (v: string) => void; crece?: boolean }) => (
  <label className={`flex min-h-0 flex-col ${crece ? 'grow' : ''}`}><span className="mb-1.5 text-sm font-medium">Tu mensaje</span>
    <textarea rows={3} maxLength={4000} value={valor} onChange={(e) => alCambiar(e.target.value)} placeholder="Una torta para Laura, 310 555 1234, Calle 5 # 6-20. Cuesta 50 mil y ya abonó 20 mil."
      onPaste={alPegar && ((e) => { const campo = e.currentTarget; if (e.clipboardData.getData('text').trim().length > 12) setTimeout(() => alPegar(campo.value)) })}
      className={`${CONTROL} resize-none py-2.5 ${crece ? 'min-h-32 grow' : ''}`} /></label>
)
function Pegar({ inicial, alLeer }: { inicial: string; alLeer: (t: string) => Promise<void> }) {
  const [texto, setTexto] = useState(inicial)
  const [aviso, setAviso] = useState('')
  async function pegar() {
    try { const t = (await navigator.clipboard.readText()).trim().slice(0, 4000); if (!t) return setAviso('No hay nada copiado. Copia primero el mensaje.'); setAviso(''); setTexto(t) } catch { setAviso('Mantén pulsado el cuadro y elige Pegar.') }
  }
  return (
    <Pantalla titulo="Pegar mensaje" volver="/nuevo" ancho="forma" encabezado="Pega lo que te escribió tu cliente" pie={<Acciones><Boton disabled={!texto.trim()} onClick={() => alLeer(texto)}>Llenar el pedido</Boton></Acciones>}>
      <Mensaje valor={texto} alCambiar={setTexto} crece />
      {'clipboard' in navigator && <Boton variante="accion" icono={ClipboardPaste} onClick={pegar}>Pegar lo copiado</Boton>}
      {aviso && <p role="alert" className="text-sm font-medium text-ambar-texto">{aviso}</p>}
      <p className="text-sm text-suave">Sirve cualquier mensaje, también con un enlace de Google Maps. Tú revisas antes de enviar.</p>
    </Pantalla>
  )
}

// ------------------------------------------------------------------ Pasos
const progreso = (paso: Paso) => ({ paso: PASOS.indexOf(paso) + 1, de: PASOS.length })
const Marcar = ({ p, c, children }: { p: Pedido; c: Campo; children: ReactNode }) => <div data-llenado={p.marcados.includes(c) || undefined} className="min-w-0">{children}</div>
/** Marco de cada paso: avance, pregunta y un solo botón. */
function Pregunta({ paso, x, titulo, impedido, children }: { paso: Paso; x: Ctx; titulo: string; impedido?: boolean; children: ReactNode }) {
  return (
    <Pantalla titulo="Nuevo domicilio" volver="/nuevo" progreso={x.editando ? undefined : progreso(paso)} encabezado={titulo} ancho="forma" lateral={<Resumen {...x} />} alEnviar={() => { if (!impedido) x.seguir(paso) }}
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
  const recogidaMal = !puntoCompleto(p.recogida) || !cobertura(p.recogida)
  const zona = p.entrega.lat !== null ? zonaDe(db, p.entrega as Punto) : undefined
  const { abre, cierra } = db.configuracion, hora = new Date(ahora).toTimeString().slice(0, 5)
  return (
    <Pregunta paso="entrega" x={x} titulo="¿A dónde lo llevamos?" impedido={!puntoCompleto(p.entrega) || fuera || recogidaMal}>
      <div data-llenado={p.marcados.includes('entrega') || undefined} className="flex grow flex-col">
        <SelectorPunto flexible etiqueta="Dirección de entrega" tipo="entrega" valor={p.entrega} alCambiar={(entrega) => poner({ entrega }, ...(entrega.direccion !== p.entrega.direccion ? ['entrega' as const] : []))} circulos={db.zonas.filter((z) => z.activa)}
          junto={<Link to="/nuevo/mapa/entrega" className={`${claseBoton('texto')} px-2!`}><IconoMapa size={18} strokeWidth={1.9} aria-hidden />Mapa</Link>} />
      </div>
      {fuera ? <Nota tono="rojo">Ese punto está fuera de la zona de cobertura.</Nota> : hora < abre || hora >= cierra ? <Nota tono="ambar">La central atiende de {abre} a {cierra}. La cotizará al abrir.</Nota>
        : zona && <p className="text-sm text-suave">Zona {nombreZona(db, zona.id)}, desde {pesos(zona.tarifa)}, por confirmar.</p>}
      <Marcar p={p} c="indicaciones"><Texto etiqueta="Barrio, torre o referencia (opcional)" autoComplete="off" valor={p.indicaciones} alCambiar={(indicaciones) => poner({ indicaciones }, 'indicaciones')} /></Marcar>
      <Cambiar a="/nuevo/recogida" icono={Store} titulo={recogidaMal ? 'Recogida fuera de cobertura' : 'Recogemos en'} detalle={p.recogida.direccion || 'Elige el sitio'} />
    </Pregunta>
  )
}
function Recogida({ p, poner, cobertura }: Ctx) {
  const { db, usuario } = useCuenta()
  const navegar = useNavigate()
  const e = db.emprendimientos.find((y) => y.id === usuario.id)!
  const fuera = p.recogida.lat !== null && !cobertura(p.recogida as Punto)
  return (
    <Pantalla titulo="Recogida" volver="/nuevo/entrega" encabezado="¿Dónde recogemos?" ancho="forma" alEnviar={() => navegar(-1)} pie={<Acciones><Boton type="submit" disabled={!puntoCompleto(p.recogida) || fuera}>Guardar</Boton></Acciones>}>
      <SelectorPunto flexible etiqueta="Sede o dirección" tipo="recogida" valor={p.recogida} alCambiar={(recogida) => poner({ recogida })} circulos={db.zonas.filter((z) => z.activa)}
        guardadas={[{ id: 'negocio', etiqueta: 'Mi negocio', ...e.punto }, ...e.direcciones].slice(0, 4)} />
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
    <Pantalla titulo={campo === 'entrega' ? 'Punto de entrega' : 'Punto de recogida'} volver={`/nuevo/${campo}`} ancho="medio" alEnviar={() => { poner({ [campo]: punto }, 'entrega'); navegar(-1) }}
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
    <Pregunta paso="destinatario" x={x} titulo="¿Quién recibe?" impedido={!p.nombre.trim() || !!telefonoMalo(p.telefono)}>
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
  const { p, poner } = x
  const n = Math.max(1, Number(p.cantidad) || 1)
  return (
    <Pregunta paso="producto" x={x} titulo="¿Qué enviamos?" impedido={!p.producto.trim()}>
      <Marcar p={p} c="producto"><Texto etiqueta="Descripción" required autoComplete="off" placeholder="Torta de chocolate" valor={p.producto} alCambiar={(producto) => poner({ producto }, 'producto')} /></Marcar>
      <div className="flex min-h-13 items-center justify-between border-y border-borde"><span id="cantidad" className="text-sm font-medium">Cantidad</span>
        <div role="group" aria-labelledby="cantidad" className="flex items-center gap-1"><BotonIcono icono={Minus} texto="Quitar uno" disabled={n < 2} onClick={() => poner({ cantidad: String(n - 1) })} className="text-azul disabled:text-control" /><output className="min-w-8 text-center text-lg font-bold tabular-nums">{n}</output><BotonIcono icono={Plus} texto="Agregar uno" disabled={n > 98} onClick={() => poner({ cantidad: String(n + 1) })} className="text-azul" /></div></div>
      <Texto etiqueta="Cuidados al transportarlo (opcional)" placeholder="Llevar derecha, es frágil" autoComplete="off" valor={p.transporte} alCambiar={(transporte) => poner({ transporte })} />
      <Texto etiqueta="Referencia interna (opcional)" placeholder="Número de factura o pedido" autoComplete="off" valor={p.referencia} alCambiar={(referencia) => poner({ referencia })} />
    </Pregunta>
  )
}
function Cobro(x: Ctx) {
  const { p, poner } = x
  const saldo = porCobrar(p)
  return (
    <Pregunta paso="cobro" x={x} titulo="¿Cuánto cobramos por el producto?" impedido={p.valor === null || abonoMalo(p)}>
      <Marcar p={p} c="valor"><Dinero etiqueta="Valor del producto" required disabled={p.valor === 0} valor={p.valor} alCambiar={(valor) => poner({ valor, abono: valor ? p.abono : null }, 'valor')} /></Marcar>
      <Casilla etiqueta="Ya está pagado: no hay que cobrar" valor={p.valor === 0} alCambiar={(si) => poner({ valor: si ? 0 : null, abono: null }, 'valor')} />
      {!!p.valor && <Marcar p={p} c="abono"><Filas><Fila a="/nuevo/abono" antes={<Redondo icono={HandCoins} />} titulo={p.abono?.importe ? `Abonó ${pesos(p.abono.importe)}` : 'Registrar un abono'}
        detalle={!p.abono ? 'Si el cliente ya pagó una parte' : p.abono.importe && p.abono.importe > p.valor ? 'Supera el valor del producto' : abonoMalo(p) ? 'Falta la referencia del pago' : p.abono.confirmado ? 'Verificado' : 'Sin verificar: se cobrará completo'} /></Filas></Marcar>}
      {p.valor !== null && <div className="mt-auto flex items-end justify-between border-t border-borde pt-3"><span className="text-suave">Cobramos al entregar</span><span className="importe text-2xl">{pesos(saldo)}</span></div>}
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
      <Dinero etiqueta="Valor recibido" required valor={a.importe} alCambiar={(importe) => setA({ ...a, importe })} error={supera ? 'El abono no puede superar el valor del producto.' : undefined} ayuda={`De ${pesos(p.valor)}. Lo recibió tu negocio.`} />
      <Opciones etiqueta="Medio de pago" columnas valor={a.medio} alCambiar={(medio) => setA({ ...a, medio })} opciones={(Object.keys(MEDIOS) as Medio[]).map((v) => ({ v, t: MEDIOS[v] }))} />
      {a.medio !== 'efectivo' && <Texto etiqueta="Referencia del pago" required autoComplete="off" valor={a.referencia} alCambiar={(referencia) => setA({ ...a, referencia })} />}
      <Casilla etiqueta="Ya verifiqué que el dinero llegó" valor={a.confirmado} alCambiar={(confirmado) => setA({ ...a, confirmado })} />
      {!a.confirmado && <Nota tono="ambar">Mientras no lo verifiques, se cobrará el valor completo.</Nota>}
    </Pantalla>
  )
}
function Pago(x: Ctx) {
  const { p, poner } = x
  const navegar = useNavigate()
  useEffect(() => { if (!p.pagoVisto) poner({ pagoVisto: true }) }, [])
  return (
    <Pantalla titulo="Nuevo domicilio" volver="/nuevo" progreso={x.editando ? undefined : progreso('pago')} encabezado="¿Quién paga el domicilio?" ancho="forma" lateral={<Resumen {...x} />} alEnviar={() => (x.editando ? navegar(-1) : x.seguir('pago'))}
      pie={<Acciones><Boton type="submit">{x.editando ? 'Guardar' : 'Continuar'}</Boton></Acciones>}>
      <Marcar p={p} c="quienPaga"><Opciones etiqueta="Elige una opción" valor={p.quienPaga} alCambiar={(quienPaga) => poner({ quienPaga }, 'quienPaga')}
        opciones={[{ v: 'destinatario', t: PAGA.destinatario, detalle: 'Se cobra al entregar', icono: UserRound }, { v: 'emprendimiento', t: PAGA.emprendimiento, detalle: 'Se suma a tus cuentas', icono: Store }, { v: 'mixto', t: PAGA.mixto, detalle: 'Repartes el valor al aceptar el precio', icono: Users }]} /></Marcar>
      <Nota>La central te enviará el precio y tú decides si lo aceptas.</Nota>
    </Pantalla>
  )
}

// --------------------------------------------------------------- Revisión
function Datos({ p }: { p: Pedido }) {
  const fila = (paso: Paso, Icono: LucideIcon, titulo: string, valor: string, extra: string | false, campos: Campo[]) => {
    const marcado = campos.some((c) => p.marcados.includes(c))
    return (
      <Link key={paso} to={`/nuevo/${paso}`} state={{ editar: true }} aria-label={`Editar ${titulo.toLowerCase()}`} className={`flex min-h-14 items-center gap-3 py-1.5 transition-colors ${marcado ? '-mx-2 bg-naranja-claro px-2' : 'hover:bg-azul-claro/60'}`}>
        <Icono size={21} strokeWidth={1.8} aria-hidden className={`shrink-0 ${marcado ? 'text-naranja-texto' : 'text-suave'}`} />
        <span className="min-w-0 flex-1"><span className="block text-xs text-suave">{titulo}</span><span className="block truncate font-semibold">{valor}</span>{extra && <span className="block truncate text-sm text-suave">{extra}</span>}</span>
        <PencilLine size={18} strokeWidth={1.8} aria-hidden className="shrink-0 text-azul" />
      </Link>
    )
  }
  return (
    <div className="divide-y divide-borde border-y border-borde">
      {fila('entrega', IconoMapa, 'Entrega', p.entrega.direccion, p.indicaciones, ['entrega', 'indicaciones'])}
      {fila('destinatario', UserRound, 'Recibe', p.nombre, p.telefono, ['nombre', 'telefono'])}
      {fila('producto', Package, 'Producto', productoFinal(p), p.transporte, ['producto'])}
      {fila('cobro', Wallet, 'Cobramos por el producto', pesos(porCobrar(p)), !!p.abono?.importe && `Abono de ${pesos(p.abono.importe)}${p.abono.confirmado ? '' : ', sin verificar'}`, ['valor', 'abono'])}
      {fila('pago', HandCoins, 'Paga el domicilio', PAGA[p.quienPaga], false, ['quienPaga'])}
    </div>
  )
}
function Revisar({ p, enviar }: Ctx & { enviar: () => Promise<void> }) {
  return (
    <Pantalla titulo="Revisa tu pedido" volver="/nuevo" ancho="forma" pie={<Acciones><Boton icono={Send} onClick={enviar}>Enviar solicitud</Boton></Acciones>}>
      {p.marcados.length > 0 && <Nota tono="naranja">Lo llenamos con tu mensaje. Confirma lo marcado.</Nota>}
      <Datos p={p} />
      <p className="truncate text-sm text-suave">Recogemos en {p.recogida.direccion}. <Link to="/nuevo/recogida" className="font-semibold text-azul">Cambiar</Link></p>
    </Pantalla>
  )
}
/** Lo que va quedando, solo en computador. */
function Resumen({ p }: Ctx) {
  const filas: [string, string][] = [['Entrega', p.entrega.direccion], ['Recibe', [p.nombre, p.telefono].filter(Boolean).join(' · ')], ['Producto', p.producto && productoFinal(p)], ['Cobramos', p.valor === null ? '' : pesos(porCobrar(p))], ['Paga el domicilio', p.pagoVisto ? PAGA[p.quienPaga] : '']]
  return (
    <div className="rounded-lg border border-borde bg-white p-5">
      <h2 className="mb-3 text-base font-bold">Tu pedido</h2>
      {p.faltaba.length > 0 && <p className="mb-3 text-sm text-naranja-texto">Tu mensaje no decía {p.faltaba.join(', ')}.</p>}
      <dl className="grid gap-3">{filas.map(([t, v]) => <div key={t}><dt className="text-xs text-suave">{t}</dt><dd className={v ? 'font-medium' : 'text-suave'}>{v || 'Por definir'}</dd></div>)}</dl>
    </div>
  )
}
/** El pedido se vacía aquí: hacerlo antes de cambiar de pantalla sacaría a la persona del resumen. */
function Enviada({ limpiar }: { limpiar: () => void }) {
  useEffect(limpiar, [])
  const { id = '' } = useParams()
  const { db } = useCuenta()
  const escritorio = useEscritorio()
  const d = db.domicilios.find((x) => x.id === id)
  return (
    <Pantalla titulo="Solicitud" alVolver={undefined} volver="/" ancho="forma" pie={<Acciones>{d && <Link to={`/domicilio/${d.id}`} className={claseBoton()}>Seguir el pedido</Link>}<Link to="/nuevo" className={claseBoton('secundario')}>Pedir otro</Link></Acciones>}>
      {id === 'pendiente' ? <Exito titulo="Guardada en tu celular" tono="ambar">Se enviará sola cuando vuelva la señal.</Exito>
        : <Exito titulo="¡Solicitud enviada!">{d && <><b className="font-semibold text-tinta">{d.codigo}</b> para {d.destinatario.nombre}. </>}La central te enviará el precio en un momento.</Exito>}
      {!escritorio && d && <Llamado a={`/domicilio/${d.id}/enlace`} icono={Send} accion="Abrir" tono="azul">Enlace para tu cliente</Llamado>}
    </Pantalla>
  )
}
