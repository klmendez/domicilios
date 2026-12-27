// Lecturas con alcance por rol. En producción estas reglas pasan a políticas RLS
// y a la función pública de seguimiento; aquí definen qué recibe cada pantalla.
import { mismoSitio, ordenar, type Escala } from './recorrido'
import type {
  Asignacion, Cargo, Cotizacion, Db, Domicilio, EstadoDomicilio, Movil, Movimiento, Punto,
  QuienPaga, ResumenServicio, ServicioTerminado, Subrol, TipoContraparte, Ubicacion, Usuario, Zona,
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

export const cotizacionActual = (d: Domicilio): Cotizacion | undefined => d.cotizaciones[d.cotizaciones.length - 1]

/** Importe aceptado; si aún no hay aceptación, el último cotizado. */
export const tarifa = (d: Domicilio): number | null => cotizacionActual(d)?.importe ?? null

export const serviciosActivos = (db: Db, movilId: string): Domicilio[] =>
  db.asignaciones
    .filter((a) => a.movilId === movilId && !a.cerrada)
    .map((a) => db.domicilios.find((d) => d.id === a.domicilioId)!)

/** Motivo por el que el móvil no puede recibir servicios, o null si puede. */
export function impedimentoMovil(db: Db, movil: Movil, ahora: number): string | null {
  const u = db.usuarios.find((x) => x.id === movil.id)
  if (u?.estado !== 'aprobada') return 'La cuenta no está aprobada'
  const vencido = movil.documentos.find((d) => d.vence < ahora)
  if (vencido) return `${vencido.tipo === 'soat' ? 'SOAT vencido' : 'Licencia vencida'}`
  if (movil.documentos.some((d) => d.estado !== 'aprobado')) return 'Documentos sin aprobar'
  if (!movil.disponible) return 'No está disponible'
  if (serviciosActivos(db, movil.id).length >= db.configuracion.limitePorMovil) return 'Alcanzó el límite de servicios'
  return null
}

export type EstadoMovil = 'disponible' | 'ocupado' | 'sin_senal' | 'desconectado'
export const ubicacionVigente = (u: Ubicacion | undefined, ahora: number) =>
  !!u && ahora - u.capturada <= UBICACION_VIGENTE_MS

export function estadoMovil(db: Db, movil: Movil, ahora: number): EstadoMovil {
  const activos = serviciosActivos(db, movil.id).length
  if (!movil.disponible && activos === 0) return 'desconectado'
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

export const movimientosPendientes = (
  db: Db, contraparte: TipoContraparte, id: string, desde = -Infinity, hasta = Infinity,
): Movimiento[] =>
  db.movimientos.filter(
    (m) => m.contraparte === contraparte && m.contraparteId === id && !m.liquidacionId && m.fecha >= desde && m.fecha <= hasta,
  )

/** Positivo: debe a la central. Negativo: la central le debe. */
export const saldoContraparte = (db: Db, contraparte: TipoContraparte, id: string): number =>
  movimientosPendientes(db, contraparte, id).reduce((s, m) => s + m.importe, 0)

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
}
/** Todo lo que el móvil tiene por hacer, sin ordenar. */
export function paradasPendientes(db: Db, movilId: string): Parada[] {
  return serviciosActivos(db, movilId).flatMap((d): Parada[] => {
    const recogida = { id: `${d.id}-r`, domicilio: d, tipo: 'recogida' as const, punto: d.recogida, lista: true }
    const entrega = { id: `${d.id}-e`, domicilio: d, tipo: 'entrega' as const, punto: d.entrega, lista: d.estado === 'recogido' }
    if (d.estado === 'recogido') return [entrega]
    if (d.estado === 'devolucion_en_curso') return [{ ...recogida, tipo: 'devolucion' }]
    return d.estado === 'asignado' ? [recogida, entrega] : []
  })
}
const escalas = (lista: Parada[]): Escala[] => lista.map((p) => ({ id: p.id, lat: p.punto.lat, lng: p.punto.lng, despuesDe: p.tipo === 'entrega' ? `${p.domicilio.id}-r` : undefined }))
/** Paradas en el orden más corto desde donde está el móvil. `primera` es la que la persona decidió atender antes. */
export function paradas(db: Db, movilId: string, primera?: string | null): Parada[] {
  const lista = paradasPendientes(db, movilId)
  return ordenar(escalas(lista), db.moviles.find((m) => m.id === movilId)?.ubicacion, primera).ids.map((id) => lista.find((p) => p.id === id)!)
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
/** Kilómetros que suma un servicio a lo que el móvil ya lleva. Null si no lleva nada o no comparte su ubicación. */
export function desvioKm(db: Db, movilId: string, s: ResumenServicio): number | null {
  const desde = db.moviles.find((m) => m.id === movilId)?.ubicacion
  const actuales = escalas(paradasPendientes(db, movilId))
  if (!desde || !actuales.length) return null
  const con = ordenar([...actuales, { id: 'nueva-r', lat: s.recogida.lat, lng: s.recogida.lng }, { id: 'nueva-e', lat: s.destino.lat, lng: s.destino.lng, despuesDe: 'nueva-r' }], desde)
  return Math.max(0, con.km - ordenar(actuales, desde).km)
}

/** Centro de una cuadrícula de unos 550 m: dice hacia dónde es la entrega sin revelar la dirección (RF09, RO11). */
export const sector = (p: { lat: number; lng: number }) => ({ lat: Math.floor(p.lat * 200 + 0.5) / 200, lng: Math.floor(p.lng * 200 + 0.5) / 200 })
/** Cubre toda la cuadrícula: la entrega siempre queda dentro. */
export const RADIO_SECTOR_KM = 0.4

export function serviciosOfertables(db: Db, u: Usuario): ResumenServicio[] {
  if (u.rol !== 'movil' || u.estado !== 'aprobada') return []
  if (db.alcance) return db.alcance.ofertables
  const { ubicacion } = db.moviles.find((m) => m.id === u.id)!
  return db.domicilios
    .filter((d) => d.estado === 'aceptado')
    .map((d) => ({
      id: d.id,
      codigo: d.codigo,
      zona: `${zonaDe(db, d.recogida)?.nombre ?? 'Sin zona'} → ${nombreZona(db, d.zonaId)}`,
      negocio: nombreEmprendimiento(db, d.emprendimientoId),
      recogida: d.recogida,
      destino: { zona: nombreZona(db, d.zonaId), ...sector(d.entrega) },
      // Hasta el sector, no hasta la puerta: la distancia exacta permitiría deducirla.
      distanciaKm: Math.floor(distanciaKm(d.recogida, sector(d.entrega)) * 10 + 0.5) / 10,
      aRecogidaKm: ubicacion ? Math.round(distanciaKm(ubicacion, d.recogida) * 10) / 10 : null,
      tarifa: tarifa(d) ?? 0,
      ofertado: db.ofertas.some((o) => o.domicilioId === d.id && o.movilId === u.id),
    }))
}

/** Los mismos, primero los que quedan más cerca. */
export const serviciosCercanos = (db: Db, u: Usuario) => [...serviciosOfertables(db, u)].sort((a, b) => (a.aRecogidaKm ?? 0) - (b.aRecogidaKm ?? 0))

/** Historial del móvil: sin datos personales, porque el acceso termina con el servicio (RF10). */
export const historialMovil = (db: Db, movilId: string): ServicioTerminado[] =>
  db.alcance?.historial ?? db.asignaciones
    .filter((a) => a.movilId === movilId && a.cerrada)
    .map((a) => {
      const d = db.domicilios.find((x) => x.id === a.domicilioId)!
      const recaudado = db.pagos
        .filter((p) => p.domicilioId === d.id && p.movilId === movilId && p.estado !== 'rechazado')
        .reduce((s, p) => s + p.importe, 0)
      return { id: a.id, domicilioId: d.id, codigo: d.codigo, estado: d.estado, zona: nombreZona(db, d.zonaId), cerrada: a.cerrada!, recaudado }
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
export const nombreMovil = (db: Db, id: string) => `Móvil ${db.moviles.find((m) => m.id === id)?.codigo ?? '—'}`
export const nombreEmprendimiento = (db: Db, id: string) => db.emprendimientos.find((e) => e.id === id)?.nombre ?? '—'
export const nombreContraparte = (db: Db, tipo: TipoContraparte, id: string) =>
  tipo === 'movil' ? nombreMovil(db, id) : nombreEmprendimiento(db, id)

/** Clave de la bandeja de avisos del usuario. */
export const bandeja = (u: Usuario) => (u.rol === 'central' ? 'central' : u.id)

export interface ClienteFrecuente { nombre: string; telefono: string; entrega: Punto; indicaciones: string; quienPaga: QuienPaga; veces: number }
/** Destinatarios anteriores de un negocio, del más reciente al más antiguo, con su última dirección. */
export function clientesFrecuentes(db: Db, emprendimientoId: string): ClienteFrecuente[] {
  const r = new Map<string, ClienteFrecuente>()
  for (const d of db.domicilios.filter((x) => x.emprendimientoId === emprendimientoId).sort((a, b) => b.creado - a.creado)) {
    const clave = d.destinatario.telefono.replace(/\D/g, '').slice(-10)
    const previo = r.get(clave)
    if (previo) previo.veces++
    else r.set(clave, { ...d.destinatario, entrega: d.entrega, indicaciones: d.indicaciones, quienPaga: d.quienPaga, veces: 1 })
  }
  return [...r.values()]
}
