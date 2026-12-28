// Lecturas con alcance por rol. En producción estas reglas pasan a políticas RLS
// y a la función pública de seguimiento; aquí definen qué recibe cada pantalla.
import { mismoSitio, ordenar, type Escala } from './recorrido'
import type {
  Asignacion, Cargo, Cotizacion, Cuota, Db, Domicilio, EstadoDomicilio, Movil, NotaVoz, Pago, PorRendir, Punto,
  QuienPaga, Rendicion, ResumenServicio, ServicioTerminado, Subrol, Ubicacion, Usuario, Zona,
} from './tipos'

export const UBICACION_VIGENTE_MS = 60_000

export const ESTADOS_ACTIVOS_MOVIL: EstadoDomicilio[] = ['asignado', 'recogido', 'novedad', 'devolucion_en_curso']
export const ESTADOS_CERRADOS: EstadoDomicilio[] = ['entregado', 'cancelado', 'devuelto']

export type Permiso = 'cuentas' | 'despacho' | 'caja' | 'configuracion' | 'auditoria'
const PERMISOS: Record<Subrol, Permiso[]> = {
  administracion: ['cuentas', 'despacho', 'caja', 'configuracion', 'auditoria'],
  despacho: ['despacho'],
  caja: ['caja'],
}
export const tienePermiso = (u: Usuario, p: Permiso) =>
  u.rol === 'central' && u.estado === 'aprobada' && !!u.subrol && PERMISOS[u.subrol].includes(p)

// ------------------------------------------------------------------ Operación

export const asignacionVigente = (db: Db, domicilioId: string): Asignacion | undefined =>
  db.asignaciones.find((a) => a.domicilioId === domicilioId && !a.cerrada)

/** Entregas que salieron de una misma recogida, en el orden en que se pidieron. */
export const delEnvio = (db: Db, d: Domicilio): Domicilio[] => (d.envioId ? db.domicilios.filter((x) => x.envioId === d.envioId) : [d])
const SIN_ASIGNAR: EstadoDomicilio[] = ['solicitado', 'cotizado', 'rechazado', 'aceptado']
/** Hasta que se asigna, el envío se cotiza y se responde entero. */
export const porDecidirJuntas = (db: Db, d: Domicilio) => (SIN_ASIGNAR.includes(d.estado) ? delEnvio(db, d).filter((x) => SIN_ASIGNAR.includes(x.estado)) : [d])
/** Un envío sin asignar ocupa un solo renglón, no uno por entrega. */
export function agrupar(lista: Domicilio[]): Domicilio[] {
  const primera = new Map<string, Domicilio>()
  for (const d of lista) if (d.envioId && SIN_ASIGNAR.includes(d.estado)) { const p = primera.get(d.envioId); if (!p || numero(d) < numero(p)) primera.set(d.envioId, d) }
  return lista.filter((d) => !d.envioId || !SIN_ASIGNAR.includes(d.estado) || primera.get(d.envioId) === d)
}
const numero = (d: Domicilio) => Number(d.codigo.replace(/\D/g, ''))
export const MAXIMO_ENTREGAS = 5
export const MAXIMO_INVITADO = 3
export const SEGUNDOS_NOTA = 60
export const esInvitado = (db: Db, id: string) => !!db.usuarios.find((u) => u.id === id)?.invitado

export const cotizacionActual = (d: Domicilio): Cotizacion | undefined => d.cotizaciones[d.cotizaciones.length - 1]

export type CategoriaSolicitud = 'por-cotizar' | 'por-asignar' | 'esperando-respuesta' | 'novedades'

/** Las cotizaciones vencidas requieren una nueva intervención de despacho. */
export function categoriaSolicitud(d: Domicilio, ahora: number): CategoriaSolicitud | null {
  if (d.estado === 'solicitado' || d.estado === 'rechazado') return 'por-cotizar'
  if (d.estado === 'cotizado') {
    const cotizacion = cotizacionActual(d)
    return cotizacion && cotizacion.vence >= ahora ? 'esperando-respuesta' : 'por-cotizar'
  }
  if (d.estado === 'aceptado') return 'por-asignar'
  if (d.estado === 'novedad') return 'novedades'
  return null
}

export const solicitudPorAtender = (d: Domicilio, ahora: number) => {
  const categoria = categoriaSolicitud(d, ahora)
  return categoria !== null && categoria !== 'esperando-respuesta'
}

/** Se pidió sin decir a dónde va y el domiciliario todavía no lo anota. */
export const sinDestino = (d: Domicilio) => d.destino === 'pendiente'
/** Entre cuánto y cuánto puede valer un domicilio cuando no se sabe a dónde va. */
export function rangoTarifas(db: Db): { desde: number; hasta: number } | null {
  const t = db.zonas.filter((z) => z.activa && z.tarifa > 0).map((z) => z.tarifa)
  return t.length ? { desde: Math.min(...t), hasta: Math.max(...t) } : null
}

/** Importe aceptado; si aún no hay aceptación, el último cotizado. */
export const tarifa = (d: Domicilio): number | null => cotizacionActual(d)?.importe ?? null

export const serviciosActivos = (db: Db, movilId: string): Domicilio[] =>
  db.asignaciones
    .filter((a) => a.movilId === movilId && !a.cerrada)
    .map((a) => db.domicilios.find((d) => d.id === a.domicilioId)!)

/** Un envío con varias entregas ocupa un solo cupo. */
export const cuposUsados = (db: Db, movilId: string) => new Set(serviciosActivos(db, movilId).map((d) => d.envioId ?? d.id)).size

// ------------------------------------------------------------- Cuota diaria
/** El día en Colombia, que no cambia de hora en el año. */
export const diaColombia = (t: number) => new Date(t - 5 * 3_600_000).toISOString().slice(0, 10)
/** Lo último que se sabe de la cuota de hoy: primero la que da acceso, luego la que falta revisar. */
export function cuotaDeHoy(db: Db, movilId: string, ahora: number): Cuota | undefined {
  const hoy = db.cuotas.filter((c) => c.movilId === movilId && c.dia === diaColombia(ahora))
  return hoy.find((c) => c.estado === 'pagada') ?? hoy.find((c) => c.estado === 'informada') ?? hoy.find((c) => c.estado === 'habilitada') ?? hoy.at(-1)
}
/** Sin cuota no hay solicitudes, salvo que la central lo habilite. */
export const tieneAcceso = (db: Db, movilId: string, ahora: number): boolean =>
  !db.configuracion.cuotaDiaria || db.cuotas.some((c) => c.movilId === movilId && c.dia === diaColombia(ahora) && (c.estado === 'pagada' || c.estado === 'habilitada'))
export const SIN_CUOTA = 'Falta la cuota de hoy'

/** Motivo por el que el móvil no puede recibir servicios, o null si puede. */
export function impedimentoMovil(db: Db, movil: Movil, ahora: number): string | null {
  const u = db.usuarios.find((x) => x.id === movil.id)
  if (u?.estado !== 'aprobada') return 'La cuenta no está aprobada'
  const vencido = movil.documentos.find((d) => d.vence < ahora)
  if (vencido) return `${vencido.tipo === 'soat' ? 'SOAT vencido' : 'Licencia vencida'}`
  if (movil.documentos.some((d) => d.estado !== 'aprobado')) return 'Documentos sin aprobar'
  if (!tieneAcceso(db, movil.id, ahora)) return SIN_CUOTA
  if (!movil.disponible) return 'No está disponible'
  if (cuposUsados(db, movil.id) >= db.configuracion.limitePorMovil) return 'Alcanzó el límite de servicios'
  return null
}

export type EstadoMovil = 'disponible' | 'ocupado' | 'sin_senal' | 'desconectado'
export const ubicacionVigente = (u: Ubicacion | undefined, ahora: number) =>
  !!u && ahora - u.capturada <= UBICACION_VIGENTE_MS

export function estadoMovil(db: Db, movil: Movil, ahora: number): EstadoMovil {
  const activos = cuposUsados(db, movil.id)
  if ((!movil.disponible || !tieneAcceso(db, movil.id, ahora)) && activos === 0) return 'desconectado'
  if (!ubicacionVigente(movil.ubicacion, ahora)) return 'sin_senal'
  return !movil.disponible || activos >= db.configuracion.limitePorMovil ? 'ocupado' : 'disponible'
}

export function distanciaKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(h))
}

/** Lo que falta para llegar, sin pedirle nada a un servicio externo. La vía es más larga que la línea recta, sobre todo de cerca:
    la relación se midió entre 60 sitios públicos de Popayán. El tiempo supone 25 km/h, con semáforos y tráfico. */
export function cercania(rectaKm: number): { km: number; minutos: number } {
  const km = Math.min(rectaKm * 1.7, rectaKm * 1.2 + 0.3)
  return { km, minutos: Math.max(1, Math.round((km / 25) * 60)) }
}

/** Zona activa más cercana que cubre el punto. */
export const zonaDe = (db: Db, p: { lat: number; lng: number }): Zona | undefined =>
  db.zonas
    .filter((z) => z.activa && distanciaKm(z, p) <= z.radioKm)
    .sort((a, b) => distanciaKm(a, p) - distanciaKm(b, p))[0]

// ------------------------------------------------------------------ Finanzas

export const saldoCargo = (db: Db, c: Cargo): number =>
  c.importe -
  db.pagos
    .filter((p) => p.estado === 'verificado')
    .flatMap((p) => p.aplicaciones)
    .filter((a) => a.cargoId === c.id)
    .reduce((s, a) => s + a.importe, 0)

export const cargosDestinatario = (db: Db, domicilioId: string): Cargo[] =>
  db.cargos.filter((c) => c.domicilioId === domicilioId && c.deudor === 'destinatario' && !c.anulado)

/** RFN05: obligaciones a cargo del destinatario menos pagos confirmados aplicados. */
export const saldoDestinatario = (db: Db, domicilioId: string): number =>
  cargosDestinatario(db, domicilioId).reduce((s, c) => s + saldoCargo(db, c), 0)

/** Lo que falta por cobrar del producto que vende el negocio. */
export const saldoProducto = (db: Db, domicilioId: string): number =>
  cargosDestinatario(db, domicilioId).filter((c) => c.acreedor === 'emprendimiento').reduce((s, c) => s + saldoCargo(db, c), 0)

/** La parte del domicilio que paga quien envía, en la mano del domiciliario al recoger. */
export const cobroAlRecoger = (db: Db, d: Domicilio): number =>
  Math.max(0,
    db.cargos.filter((c) => c.domicilioId === d.id && c.concepto === 'domicilio' && c.deudor === 'emprendimiento' && !c.anulado).reduce((s, c) => s + c.importe, 0) -
    db.pagos.filter((p) => p.domicilioId === d.id && p.tipo === 'recogida' && p.estado !== 'rechazado').reduce((s, p) => s + p.importe, 0))
/** La compra se registra una sola vez, aunque el servicio cambie de móvil. */
export const compraPorRegistrar = (db: Db, d: Domicilio): boolean =>
  d.tipo === 'compra' && !db.cargos.some((c) => c.domicilioId === d.id && c.concepto === 'producto' && !c.anulado)

// ------------------------------------------- Producto: del móvil al negocio
/** Lo que el móvil ya le dio al negocio por un producto, salvo lo que el negocio dice no haber recibido. */
export const rendicionesVivas = (db: Db, domicilioId: string): Rendicion[] =>
  db.rendiciones.filter((r) => r.domicilioId === domicilioId && (r.estado === 'informada' || r.estado === 'confirmada'))
/** El móvil puso la plata al recoger: lo que cobre al entregar es para él. */
export const productoAdelantado = (db: Db, domicilioId: string): boolean => rendicionesVivas(db, domicilioId).some((r) => r.momento === 'recoger')
/** Lo cobrado por el producto que el móvil todavía tiene en la mano. */
export function porRendirDe(db: Db, d: Domicilio): number {
  const suyos = new Set(db.cargos.filter((c) => c.domicilioId === d.id && c.acreedor === 'emprendimiento' && !c.anulado).map((c) => c.id))
  const cobrado = db.pagos.filter((p) => p.domicilioId === d.id && p.receptor === 'movil' && p.estado === 'verificado')
    .flatMap((p) => p.aplicaciones).filter((a) => suyos.has(a.cargoId)).reduce((s, a) => s + a.importe, 0)
  return Math.max(0, cobrado - rendicionesVivas(db, d.id).reduce((s, r) => s + r.importe, 0))
}
/** Lo llevó de último: es quien tiene la plata. */
export const ultimoMovil = (db: Db, domicilioId: string): string | undefined => db.asignaciones.filter((a) => a.domicilioId === domicilioId).at(-1)?.movilId
/** Todo lo que un móvil les debe a los negocios. Con servidor llega calculado: ya no ve los pedidos terminados. */
export const porRendir = (db: Db, movilId: string): PorRendir[] =>
  db.alcance?.porRendir ?? db.domicilios.filter((d) => ultimoMovil(db, d.id) === movilId).map((d) => ({ d, importe: porRendirDe(db, d) })).filter((x) => x.importe > 0).map(({ d, importe }) => {
    const e = db.emprendimientos.find((x) => x.id === d.emprendimientoId)!
    return { domicilioId: d.id, codigo: d.codigo, emprendimientoId: e.id, negocio: e.nombre, telefono: db.usuarios.find((u) => u.id === e.id)!.telefono, direccion: e.punto.direccion, importe }
  })
/** Plata que un negocio dice esperar y todavía no confirma: del domiciliario, o transferida por el cliente. */
export interface PorConfirmar { id: string; tipo: 'rendicion' | 'transferencia'; ids: string[]; codigos: string[]; domicilioId: string; movilId?: string; importe: number; medio?: Pago['medio']; referencia: string; alRecoger: boolean; fecha: number }
export function porConfirmar(db: Db, emprendimientoId: string): PorConfirmar[] {
  const codigo = (id: string) => db.domicilios.find((d) => d.id === id)?.codigo ?? ''
  const grupos = new Map<string, PorConfirmar>()
  for (const r of db.rendiciones) {
    if (r.emprendimientoId !== emprendimientoId || r.estado !== 'informada') continue
    // Lo que el móvil entregó de una vez se confirma de una vez.
    const id = `${r.movilId}:${r.fecha}:${r.momento}`, g = grupos.get(id)
    if (g) { g.ids.push(r.id); g.codigos.push(r.codigo); g.importe += r.importe }
    else grupos.set(id, { id, tipo: 'rendicion', ids: [r.id], codigos: [r.codigo], domicilioId: r.domicilioId, movilId: r.movilId, importe: r.importe, referencia: '', alRecoger: r.momento === 'recoger', fecha: r.fecha })
  }
  const suyos = new Set(db.domicilios.filter((d) => d.emprendimientoId === emprendimientoId).map((d) => d.id))
  const pagos = db.pagos.filter((p) => p.estado === 'informado' && p.receptor === 'emprendimiento' && suyos.has(p.domicilioId))
    .map((p): PorConfirmar => ({ id: p.id, tipo: 'transferencia', ids: [p.id], codigos: [codigo(p.domicilioId)], domicilioId: p.domicilioId, importe: p.importe, medio: p.medio, referencia: p.referencia, alRecoger: false, fecha: p.fecha }))
  return [...grupos.values(), ...pagos].sort((a, b) => a.fecha - b.fecha)
}
/** Lo que falta de verdad por cobrar: sin contar lo que ya se pagó y está por confirmar. */
export const faltante = (db: Db, domicilioId: string): number =>
  Math.max(0, saldoDestinatario(db, domicilioId) - db.pagos.filter((p) => p.domicilioId === domicilioId && p.estado === 'informado').reduce((s, p) => s + p.importe, 0))
/** Cuentas al devolver un paquete: el negocio paga la devolución y repone lo que el móvil le había adelantado. */
export function cuentaDevolucion(db: Db, d: Domicilio) {
  const servicio = (d.devolucion?.importe ?? 0) - db.pagos.filter((p) => p.domicilioId === d.id && p.tipo === 'recogida' && p.estado !== 'rechazado').reduce((s, p) => s + p.importe, 0)
  const producto = rendicionesVivas(db, d.id).reduce((s, r) => s + r.importe, 0)
  return { servicio, producto, total: servicio + producto }
}

// ------------------------------------------------------------- Alcance por rol

export function domiciliosVisibles(db: Db, u: Usuario): Domicilio[] {
  if (u.estado !== 'aprobada') return []
  if (u.rol === 'central') return db.domicilios
  if (u.rol === 'emprendimiento') return db.domicilios.filter((d) => d.emprendimientoId === u.id)
  return serviciosActivos(db, u.id)
}

export interface Parada {
  id: string
  domicilio: Domicilio
  tipo: 'recogida' | 'entrega' | 'devolucion'
  punto: Punto
  /** Falso para la entrega de un servicio que aún no se recoge. */
  lista: boolean
  /** Recogida que debe ocurrir antes. */
  despuesDe?: string
  /** Lo que se recoge de una vez. */
  paquetes?: Domicilio[]
}
/** Todo lo que el móvil tiene por hacer, sin ordenar. */
export function paradasPendientes(db: Db, movilId: string): Parada[] {
  const activos = serviciosActivos(db, movilId)
  return activos.flatMap((d): Parada[] => {
    // Un envío se recoge de una vez, por muchas entregas que tenga.
    const paquetes = d.envioId && d.estado === 'asignado' ? activos.filter((x) => x.envioId === d.envioId && x.estado === 'asignado') : [d]
    const recogida = { id: `${paquetes[0].id}-r`, domicilio: d, tipo: 'recogida' as const, punto: d.recogida, lista: true, paquetes }
    const entrega = { id: `${d.id}-e`, domicilio: d, tipo: 'entrega' as const, punto: d.entrega, lista: d.estado === 'recogido', despuesDe: recogida.id }
    if (d.estado === 'recogido') return [entrega]
    if (d.estado === 'devolucion_en_curso') return [{ ...recogida, tipo: 'devolucion' }]
    if (d.estado === 'asignado' && sinDestino(d)) return [recogida]
    return d.estado === 'asignado' ? (paquetes[0] === d ? [recogida, entrega] : [entrega]) : []
  })
}
const escalas = (lista: Parada[]): Escala[] => lista.map((p) => ({ id: p.id, lat: p.punto.lat, lng: p.punto.lng, despuesDe: p.despuesDe }))
/** Paradas en el orden más corto desde donde está el móvil. `primera` es la que la persona decidió atender antes. */
export function paradas(db: Db, movilId: string, primera?: string | null, ahora?: number): Parada[] {
  const lista = paradasPendientes(db, movilId)
  const ubicacion = db.moviles.find((m) => m.id === movilId)?.ubicacion
  return ordenar(escalas(lista), ahora === undefined || ubicacionVigente(ubicacion, ahora) ? ubicacion : undefined, primera).ids.map((id) => lista.find((p) => p.id === id)!)
}
/** Paradas seguidas en un mismo sitio: se atienden de una vez. */
export function porSitio(lista: Parada[]): Parada[][] {
  const sitios: Parada[][] = []
  for (const p of lista) {
    const ultimo = sitios.at(-1)
    if (ultimo && mismoSitio(ultimo[0].punto, p.punto)) ultimo.push(p)
    else sitios.push([p])
  }
  return sitios
}
const escalasDe = (s: ResumenServicio): Escala[] => [{ id: 'nueva-r', lat: s.recogida.lat, lng: s.recogida.lng }, ...s.destinos.map((x, i) => ({ id: `nueva-${i}`, lat: x.lat, lng: x.lng, despuesDe: 'nueva-r' }))]
/** De la recogida a la última entrega, por el orden más corto. */
export const recorridoKm = (s: ResumenServicio) => (s.destinos.length > 1 ? ordenar(escalasDe(s), s.recogida).km : s.distanciaKm)
/** Kilómetros que suma un servicio a lo que el móvil ya lleva. Null si no lleva nada o no comparte su ubicación. */
export function desvioKm(db: Db, movilId: string, s: ResumenServicio): number | null {
  const desde = db.moviles.find((m) => m.id === movilId)?.ubicacion
  const actuales = escalas(paradasPendientes(db, movilId))
  if (!desde || !actuales.length) return null
  const con = ordenar([...actuales, ...escalasDe(s)], desde)
  return Math.max(0, con.km - ordenar(actuales, desde).km)
}

/** Centro de una cuadrícula de unos 550 m: dice hacia dónde es la entrega sin revelar la dirección (RF09, RO11). */
export const sector = (p: { lat: number; lng: number }) => ({ lat: Math.floor(p.lat * 200 + 0.5) / 200, lng: Math.floor(p.lng * 200 + 0.5) / 200 })
/** Cubre toda la cuadrícula: la entrega siempre queda dentro. */
export const RADIO_SECTOR_KM = 0.4

export function serviciosOfertables(db: Db, u: Usuario, ahora = Date.now()): ResumenServicio[] {
  if (u.rol !== 'movil' || u.estado !== 'aprobada' || !tieneAcceso(db, u.id, ahora)) return []
  // Una lectura anterior a los envíos múltiples solo tiene el primer destino.
  if (db.alcance) return db.alcance.ofertables.map((s) => s.destinos?.length ? s : { ...s, destinos: [s.destino] })
  const { ubicacion } = db.moviles.find((m) => m.id === u.id)!
  return db.domicilios
    .filter((d) => d.estado === 'aceptado' && porDecidirJuntas(db, d)[0] === d)
    .map((d) => {
      const zona = zonaDe(db, d.recogida)?.nombre ?? 'Sin zona'
      const destinos = porDecidirJuntas(db, d).map((x) => ({ zona: sinDestino(x) ? 'Por definir' : nombreZona(db, x.zonaId), ...sector(x.entrega) }))
      // La casa de un invitado se protege igual que la de quien recibe.
      const particular = esInvitado(db, d.emprendimientoId)
      const cobra = porDecidirJuntas(db, d).reduce((s, x) => s + saldoProducto(db, x.id), 0)
      const recogida = particular && d.tipo !== 'compra' ? { direccion: `Sector ${zona}`, ...sector(d.recogida) } : d.recogida
      return {
        id: d.id,
        codigo: d.codigo,
        zona: `${zona} → ${destinos[0].zona}`,
        negocio: particular ? 'Invitado' : nombreEmprendimiento(db, d.emprendimientoId),
        recogida,
        destino: destinos[0],
        destinos,
        ...(d.tipo && { tipo: d.tipo }),
        ...(sinDestino(d) && { sinDestino: true }),
        ...(d.tipo === 'compra' && { compra: d.valorProducto }),
        ...(cobra > 0 && { cobra }),
        // Hasta el sector, no hasta la puerta: la distancia exacta permitiría deducirla.
        distanciaKm: Math.floor(distanciaKm(recogida, destinos[0]) * 10 + 0.5) / 10,
        aRecogidaKm: ubicacion ? Math.round(distanciaKm(ubicacion, recogida) * 10) / 10 : null,
        tarifa: porDecidirJuntas(db, d).reduce((s, x) => s + (tarifa(x) ?? 0), 0),
        ofertado: db.ofertas.some((o) => o.domicilioId === d.id && o.movilId === u.id),
      }
    })
}

/** Los mismos, primero los que quedan más cerca. */
export const serviciosCercanos = (db: Db, u: Usuario, ahora?: number) => [...serviciosOfertables(db, u, ahora)].sort((a, b) => (a.aRecogidaKm ?? 0) - (b.aRecogidaKm ?? 0))

/** Lo que le quedó al móvil por un servicio: el domicilio que le pagaron, o la devolución. */
function ganado(db: Db, a: Asignacion, d: Domicilio): number {
  if (d.estado === 'devuelto') return db.asignaciones.filter((x) => x.domicilioId === d.id).at(-1) === a ? d.devolucion!.importe : 0
  const delDomicilio = new Set(db.cargos.filter((c) => c.domicilioId === d.id && c.concepto === 'domicilio').map((c) => c.id))
  return db.pagos.filter((p) => p.domicilioId === d.id && p.movilId === a.movilId && p.receptor === 'movil' && p.estado === 'verificado')
    .reduce((s, p) => s + (p.tipo === 'recogida' ? p.importe : p.aplicaciones.filter((x) => delDomicilio.has(x.cargoId)).reduce((t, x) => t + x.importe, 0)), 0)
}
/** Historial del móvil: sin datos personales, porque el acceso termina con el servicio (RF10). */
export const historialMovil = (db: Db, movilId: string): ServicioTerminado[] =>
  db.alcance?.historial ?? db.asignaciones
    .filter((a) => a.movilId === movilId && a.cerrada)
    .map((a) => {
      const d = db.domicilios.find((x) => x.id === a.domicilioId)!
      const recaudado = db.pagos
        .filter((p) => p.domicilioId === d.id && p.movilId === movilId && p.estado !== 'rechazado')
        .reduce((s, p) => s + p.importe, 0)
      return { id: a.id, domicilioId: d.id, codigo: d.codigo, estado: d.estado, zona: nombreZona(db, d.zonaId), cerrada: a.cerrada!, recaudado, ganado: ganado(db, a, d) }
    })
    .sort((a, b) => b.cerrada - a.cerrada)

export interface VistaPublica {
  codigo: string
  negocio: string
  telefonoNegocio: string
  telefonoCentral: string
  estado: EstadoDomicilio
  saldo: number
  entrega: Punto
  codigoEntrega: string | null
  ubicacion: Ubicacion | null
  movil: string | null
  recepcionConfirmada: boolean
  /** Lo que le corresponde pagar a quien recibe, antes y después de abonos. */
  cobro: { producto: number; domicilio: number; pagado: number }
  /** Pasos cumplidos, sin detalles internos ni nombres. */
  hitos: { titulo: string; fecha: number }[]
}
const HITOS_PUBLICOS = ['Solicitado', 'Asignado', 'Recogido', 'Entregado', 'Cancelado']

/** Seguimiento por enlace: devuelve solo datos mínimos, o null si el enlace no es válido. */
export function vistaPublica(db: Db, token: string, ahora: number): VistaPublica | null {
  const d = db.domicilios.find((x) => x.seguimiento?.token === token)
  if (!d || d.seguimiento!.revocado || d.seguimiento!.vence < ahora) return null
  const asignacion = asignacionVigente(db, d.id)
  const movil = asignacion && db.moviles.find((m) => m.id === asignacion.movilId)
  const enCamino = d.estado === 'recogido'
  const saldo = saldoDestinatario(db, d.id)
  const suyos = cargosDestinatario(db, d.id)
  const total = suyos.reduce((s, c) => s + c.importe, 0)
  const producto = suyos.filter((c) => c.concepto === 'producto').reduce((s, c) => s + c.importe, 0)
  return {
    codigo: d.codigo,
    negocio: db.emprendimientos.find((e) => e.id === d.emprendimientoId)!.nombre,
    telefonoNegocio: db.usuarios.find((u) => u.id === d.emprendimientoId)!.telefono,
    telefonoCentral: db.usuarios.find((u) => u.rol === 'central' && u.subrol === 'despacho')?.telefono ?? '',
    estado: d.estado,
    saldo,
    entrega: d.entrega,
    codigoEntrega: enCamino || d.estado === 'asignado' ? d.codigoEntrega : null,
    ubicacion: enCamino ? (movil?.ubicacion ?? null) : null,
    movil: movil ? `Móvil ${movil.codigo}` : null,
    recepcionConfirmada: !!d.recepcionConfirmada,
    cobro: { producto, domicilio: total - producto, pagado: total - saldo },
    hitos: db.eventos.filter((e) => e.domicilioId === d.id && HITOS_PUBLICOS.includes(e.titulo)).map((e) => ({ titulo: e.titulo, fecha: e.fecha })),
  }
}

export const nombreZona = (db: Db, zonaId: string) => db.zonas.find((z) => z.id === zonaId)?.nombre ?? 'Sin zona'
/** Notas de voz que esta persona puede oír, de la más nueva a la más vieja. */
export const notasDeVoz = (db: Db, u: Usuario, domicilioId?: string): NotaVoz[] =>
  (db.notas ?? []).filter((n) => (u.rol === 'movil' ? n.movilId === u.id : tienePermiso(u, 'despacho')) && (!domicilioId || n.domicilioId === domicilioId)).reverse()
export const nombreMovil = (db: Db, id: string) => `Móvil ${db.moviles.find((m) => m.id === id)?.codigo ?? '—'}`
export const nombreEmprendimiento = (db: Db, id: string) => db.emprendimientos.find((e) => e.id === id)?.nombre ?? '—'
/** Igual, señalando a quien pidió sin cuenta. */
export const quienPide = (db: Db, id: string) => `${nombreEmprendimiento(db, id)}${esInvitado(db, id) ? ' · invitado' : ''}`

/** Clave de la bandeja de avisos del usuario. */
export const bandeja = (u: Usuario) => (u.rol === 'central' ? 'central' : u.id)

export interface ClienteFrecuente { nombre: string; telefono: string; entrega: Punto; indicaciones: string; quienPaga: QuienPaga; veces: number }
/** Destinatarios anteriores de un negocio, del más reciente al más antiguo, con su última dirección. */
export function clientesFrecuentes(db: Db, emprendimientoId: string): ClienteFrecuente[] {
  const r = new Map<string, ClienteFrecuente>()
  for (const d of db.domicilios.filter((x) => x.emprendimientoId === emprendimientoId && !sinDestino(x)).sort((a, b) => b.creado - a.creado)) {
    const clave = d.destinatario.telefono.replace(/\D/g, '').slice(-10)
    const previo = r.get(clave)
    if (previo) previo.veces++
    else r.set(clave, { ...d.destinatario, entrega: d.entrega, indicaciones: d.indicaciones, quienPaga: d.quienPaga, veces: 1 })
  }
  return [...r.values()]
}
