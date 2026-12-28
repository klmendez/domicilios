import type { Db, Domicilio, EstadoDomicilio, Medio, MotivoNovedad, QuienPaga, Receptor, Subrol, TipoServicio, Usuario } from '../dominio/tipos'
import { categoriaSolicitud, cercania, esInvitado, rangoTarifas, type EstadoMovil } from '../dominio/consultas'

export const pesos = (n: number) => `${n < 0 ? '−' : ''}$${Math.abs(n).toLocaleString('es-CO')}`
/** Cuánto falta para llegar: "2,9 km · unos 7 min". Recibe la distancia en línea recta. */
export function tramo(rectaKm: number) {
  if (rectaKm < 0.1) return 'menos de 100 m'
  const { km: via, minutos } = cercania(rectaKm)
  return `${km(via)} · unos ${minutos} min`
}
/** Distancia con coma decimal: 2,6 km. */
export const km = (n: number) => `${n.toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`
export const fechaHora = (t: number) => new Date(t).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
export const fecha = (t: number) => new Date(t).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' })

export function hace(t: number, ahora: number) {
  const s = Math.max(0, Math.round((ahora - t) / 1000))
  if (s < 60) return `hace ${s} s`
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h`
  return `hace ${Math.floor(s / 86400)} d`
}

/** AAAA-MM-DD en hora local, para campos de fecha. */
export function diaLocal(t: number) {
  const d = new Date(t)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export const inicioDia = (dia: string) => new Date(`${dia}T00:00:00`).getTime()
export const finDia = (dia: string) => new Date(`${dia}T23:59:59.999`).getTime()

export const ESTADOS: Record<EstadoDomicilio, string> = {
  solicitado: 'Solicitado', cotizado: 'Cotizado', aceptado: 'Por asignar', asignado: 'En recogida', recogido: 'En camino',
  entregado: 'Entregado', rechazado: 'Cotización rechazada', cancelado: 'Cancelado', novedad: 'Con novedad',
  devolucion_en_curso: 'En devolución', devuelto: 'Devuelto',
}

/** El estado operativo de la central distingue una cotización vigente de una vencida. */
export function presentacionSolicitud(d: Domicilio, ahora: number) {
  const categoria = categoriaSolicitud(d, ahora)
  if (categoria === 'por-cotizar') {
    if (d.estado === 'cotizado') return { texto: 'Cotización vencida', corto: 'Cotiz. vencida', tono: 'azul' } as const
    if (d.estado === 'rechazado') return { texto: 'Cotización rechazada', corto: 'Rechazada', tono: 'azul' } as const
    return { texto: 'Nueva solicitud', corto: 'Nueva solicitud', tono: 'azul' } as const
  }
  if (categoria === 'por-asignar') return { texto: 'Por asignar', corto: 'Por asignar', tono: 'naranja' } as const
  if (categoria === 'esperando-respuesta') return { texto: 'Esperando al negocio', corto: 'Espera al negocio', tono: 'morado' } as const
  if (categoria === 'novedades') return { texto: 'Con novedad', corto: 'Con novedad', tono: 'rojo' } as const
  return null
}
export const ESTADOS_MOVIL: Record<EstadoMovil, string> = {
  disponible: 'Disponible', ocupado: 'En servicio', sin_senal: 'Sin señal', desconectado: 'Desconectado',
}
export const MEDIOS: Record<Medio, string> = { efectivo: 'Efectivo', nequi: 'Nequi', daviplata: 'Daviplata', transferencia: 'Transferencia' }
export const RECEPTORES: Record<Receptor, string> = { movil: 'Móvil', central: 'Central', emprendimiento: 'Emprendimiento' }
export const SUBROLES: Record<Subrol, string> = { administracion: 'Administración', despacho: 'Despacho', caja: 'Caja' }
export const PAGADORES: Record<QuienPaga, string> = { destinatario: 'Destinatario', emprendimiento: 'Emprendimiento', mixto: 'Entre los dos' }
/** Quién paga el domicilio, dicho para quien lo lee. Un invitado paga cuando recogen; un negocio lo suma a su cuenta. */
export function pagador(db: Db, d: Domicilio, u: Usuario) {
  const invitado = esInvitado(db, d.emprendimientoId)
  if (d.quienPaga === 'destinatario') return 'el destinatario'
  if (d.quienPaga === 'mixto') return 'entre los dos'
  return u.id === d.emprendimientoId ? (invitado ? 'tú, al recoger' : 'tú') : invitado ? 'el invitado, al recoger' : 'el emprendimiento'
}
/** "entre $5.000 y $9.000", cuando el precio depende de a dónde vaya. */
export function entreTarifas(db: Db) {
  const r = rangoTarifas(db)
  return !r ? 'según la zona' : r.desde === r.hasta ? pesos(r.desde) : `entre ${pesos(r.desde)} y ${pesos(r.hasta)}`
}
export const SERVICIOS: Record<TipoServicio, string> = { compra: 'Compra', vuelta: 'Vuelta o trámite' }
export const MOTIVOS: Record<MotivoNovedad, string> = {
  cliente_ausente: 'Cliente ausente', direccion_errada: 'Dirección errada', cliente_rechaza: 'El cliente no recibe', otro: 'Otro',
}
