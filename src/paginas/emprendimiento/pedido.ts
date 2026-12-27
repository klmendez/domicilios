// El pedido que se está armando. Vive mientras se recorren los pasos y se guarda en la pestaña
// por si la persona sale y vuelve.
import type { ClienteFrecuente } from '../../dominio/consultas'
import type { PedidoEntendido } from '../../dominio/mensaje'
import type { Domicilio, EntregaEntrada, Medio, Punto, QuienPaga, TipoServicio, Usuario } from '../../dominio/tipos'
import { PUNTO_VACIO, puntoCompleto, type PuntoParcial } from '../../ui/SelectorPunto'

export type Campo = 'entrega' | 'nombre' | 'telefono' | 'producto' | 'valor' | 'quienPaga' | 'indicaciones' | 'abono'
export interface Abono { importe: number | null; medio: Medio; referencia: string; confirmado: boolean }
/** Lo propio de cada entrega. La recogida es una sola para todo el envío. */
export interface Parte {
  entrega: PuntoParcial; indicaciones: string
  nombre: string; telefono: string
  producto: string; cantidad: string; transporte: string; referencia: string
  valor: number | null; abono: Abono | null
  quienPaga: QuienPaga; pagoVisto: boolean
  /** Lo que se llenó solo y falta mirar. */
  marcados: Campo[]
  /** Mensaje dictado o pegado del que salió. */
  texto: string; faltaba: string[]
}
export interface Pedido extends Parte {
  aceptarPrimeraCotizacion?: boolean
  recogida: PuntoParcial
  /** Servicios de los invitados. Sin tipo, es un envío. */
  tipo?: TipoServicio
  /** Las otras entregas del envío, y el lugar que ocupa entre ellas la que se está llenando. */
  hechas: Parte[]; pos: number
}
export type Paso = 'recogida' | 'entrega' | 'destinatario' | 'producto' | 'cobro' | 'pago' | 'revisar'
export function pasosDe(p: Pedido): Paso[] {
  if (p.tipo === 'compra') return ['recogida', 'producto', 'cobro', 'entrega', 'destinatario', 'revisar']
  if (p.tipo === 'vuelta') return ['producto', 'entrega', 'destinatario', 'pago', 'revisar']
  return ['entrega', 'destinatario', 'producto', 'cobro', 'pago', 'revisar']
}
/** Lo que otra pantalla deja listo para empezar el pedido. */
export interface Arranque { telefono?: string; direccionId?: string; domicilioId?: string }

const parteVacia = (): Parte => ({
  entrega: PUNTO_VACIO, indicaciones: '', nombre: '', telefono: '', producto: '', cantidad: '1', transporte: '', referencia: '',
  valor: null, abono: null, quienPaga: 'destinatario', pagoVisto: false, marcados: [], texto: '', faltaba: [],
})
export const vacio = (recogida: Punto): Pedido => ({ ...parteVacia(), recogida, hechas: [], pos: 0 })
/** Lo que pide un invitado para sí mismo ya trae su nombre y su dirección: solo se pregunta lo que falta. */
export function servicio(tipo: TipoServicio, casa: Punto, u: Usuario): Pedido {
  const p: Pedido = { ...vacio(casa), tipo, nombre: u.nombre, telefono: u.telefono }
  return tipo === 'compra' ? { ...p, recogida: PUNTO_VACIO, entrega: casa, pagoVisto: true } : { ...p, valor: 0, quienPaga: 'emprendimiento' }
}

// ------------------------------------------------ Varias entregas en un envío
const parteDe = ({ aceptarPrimeraCotizacion: _auto, recogida: _r, tipo: _t, hechas: _h, pos: _p, ...parte }: Pedido): Parte => parte
export const partes = (p: Pedido): Parte[] => [...p.hechas.slice(0, p.pos), parteDe(p), ...p.hechas.slice(p.pos)]
/** Deja una de las entregas en edición y guarda las demás. */
const conActual = (p: Pedido, todas: Parte[], i: number): Pedido => ({ ...p, ...todas[i], hechas: todas.filter((_, k) => k !== i), pos: i })
export const abrirParte = (p: Pedido, i: number) => conActual(p, partes(p), i)
export const agregarParte = (p: Pedido) => conActual(p, [...partes(p), parteVacia()], p.hechas.length + 1)
export const quitarParte = (p: Pedido) => conActual(p, p.hechas, Math.max(0, p.pos - 1))
export const aEntrada = (e: Parte): EntregaEntrada => ({
  referencia: e.referencia.trim(), producto: productoFinal(e), valorProducto: e.valor ?? 0, destinatario: { nombre: e.nombre.trim(), telefono: e.telefono.trim() },
  entrega: e.entrega as Punto, indicaciones: indicacionesFinales(e), quienPaga: e.quienPaga, abono: e.abono?.importe ? { ...e.abono, importe: e.abono.importe } : undefined,
})
const clave = (usuarioId: string) => `domi-pedido:${usuarioId}`
export function leerBorrador(usuarioId: string, base: Pedido): Pedido | null {
  try { const p = JSON.parse(sessionStorage.getItem(clave(usuarioId)) ?? 'null') as Pedido | null; return p && { ...base, ...p } } catch { return null }
}
export const guardarBorrador = (usuarioId: string, p: Pedido) => sessionStorage.setItem(clave(usuarioId), JSON.stringify(p))
export const borrarBorrador = (usuarioId: string) => sessionStorage.removeItem(clave(usuarioId))
const llena = (e: Parte) => !!(e.entrega.direccion || e.nombre || e.telefono || e.producto || e.valor !== null)
export const empezado = (p: Pedido) => (p.tipo ? !!p.producto || (p.tipo === 'compra' && !!p.recogida.direccion) : p.hechas.length > 0 || llena(p))
export const enBlanco = (p: Pedido) => p.hechas.length > 0 && !llena(p)

export const telefonoMalo = (v: string) => v.replace(/\D/g, '').length < 7 && 'Escribe al menos 7 números.'
export const abonoMalo = (p: Parte) => !!p.abono && (!p.abono.importe || p.abono.importe > (p.valor ?? 0) || (p.abono.medio !== 'efectivo' && !p.abono.referencia.trim()))
export function listo(p: Pedido, paso: Paso, conCobertura: (x: Punto) => boolean): boolean {
  const cubierto = (x: PuntoParcial) => puntoCompleto(x) && conCobertura(x)
  if (paso === 'recogida') return cubierto(p.recogida)
  if (paso === 'entrega') return cubierto(p.entrega) && (p.tipo === 'compra' || cubierto(p.recogida))
  if (paso === 'destinatario') return !!p.nombre.trim() && !telefonoMalo(p.telefono)
  if (paso === 'producto') return !!p.producto.trim()
  if (paso === 'cobro') return p.valor !== null && !abonoMalo(p) && (p.tipo !== 'compra' || p.valor > 0)
  if (paso === 'pago') return p.pagoVisto
  return pasosDe(p).slice(0, -1).every((x) => listo(p, x, conCobertura))
}
/** Cada entrega del envío, completa o no. */
export const completas = (p: Pedido, conCobertura: (x: Punto) => boolean) => partes(p).map((e) => listo({ ...p, ...e }, 'revisar', conCobertura))
/** Lo ya resuelto no se vuelve a preguntar. */
export const siguiente = (p: Pedido, conCobertura: (x: Punto) => boolean): Paso => pasosDe(p).find((x) => x === 'revisar' || !listo(p, x, conCobertura))!

export const conCliente = (p: Pedido, c: ClienteFrecuente): Pedido => ({ ...p, nombre: c.nombre, telefono: c.telefono, entrega: c.entrega, indicaciones: c.indicaciones, quienPaga: c.quienPaga, pagoVisto: true, marcados: [] })

/** Reutiliza la logística y el producto de un pedido, con cobros y referencia nuevos. */
export function conDomicilio(d: Domicilio): Pedido {
  return {
    ...vacio(d.recogida), tipo: d.tipo, entrega: d.entrega, indicaciones: d.indicaciones,
    nombre: d.destinatario.nombre, telefono: d.destinatario.telefono, producto: d.producto,
    valor: d.valorProducto, quienPaga: d.quienPaga, pagoVisto: true,
    marcados: ['entrega', 'indicaciones', 'nombre', 'telefono', 'producto', 'valor', 'quienPaga'],
  }
}

const NOMBRES: [Campo, string][] = [['nombre', 'quién recibe'], ['telefono', 'el teléfono'], ['entrega', 'la dirección'], ['producto', 'qué lleva'], ['valor', 'cuánto cobrar']]
/** Un mensaje siempre empieza un pedido nuevo: nunca se mezcla con los datos de otra persona. */
export function desdeMensaje(base: Pedido, texto: string, r: PedidoEntendido, conocido?: ClienteFrecuente): Pedido {
  const p: Pedido = { ...base, texto, pagoVisto: true }
  const hallado = new Set<Campo>()
  for (const k of ['nombre', 'telefono', 'producto', 'indicaciones', 'quienPaga', 'valor'] as const) if (r[k] !== undefined) { Object.assign(p, { [k]: r[k] }); hallado.add(k) }
  if (r.direccion) { p.entrega = { direccion: r.direccion, lat: null, lng: null }; hallado.add('entrega') }
  else if (conocido) { p.entrega = conocido.entrega; p.indicaciones ||= conocido.indicaciones; hallado.add('entrega') }
  if (r.abono && r.valor) { p.abono = { importe: r.abono.importe, medio: r.abono.medio ?? 'efectivo', referencia: '', confirmado: false }; hallado.add('abono') }
  p.marcados = [...hallado]
  p.faltaba = NOMBRES.filter(([c]) => !hallado.has(c)).map(([, t]) => t)
  return p
}
/** Cantidad y transporte no son campos propios del servicio: viajan en el producto y las indicaciones. */
export const productoFinal = (p: Parte) => (Number(p.cantidad) > 1 ? `${Number(p.cantidad)} × ${p.producto.trim()}` : p.producto.trim())
export const indicacionesFinales = (p: Parte) => [p.indicaciones.trim(), p.transporte.trim() && `Transporte: ${p.transporte.trim()}`].filter(Boolean).join('. ')
export const porCobrar = (p: Parte) => Math.max(0, (p.valor ?? 0) - (p.abono?.confirmado ? (p.abono.importe ?? 0) : 0))
