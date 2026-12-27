import { estadoMovil, serviciosActivos, ubicacionVigente } from '../dominio/consultas'
import type { Db, Movil } from '../dominio/tipos'
import type { Lugar } from './direcciones'
import { hace } from '../ui/formato'
import type { Circulo, Ruta } from './estilo'
import { partirRuta } from './geometria'
import type { EstadoRecorrido } from './rutas'

export type EstadoMarca = 'disponible' | 'servicio' | 'desactualizado' | 'desconectado'
export interface Marca {
  id: string
  lat: number
  lng: number
  tipo: 'movil' | 'recogida' | 'entrega' | 'parada' | 'yo'
  /** Descripción completa para lectores de pantalla. */
  texto: string
  /** Rótulo visible bajo el marcador. */
  rotulo?: string
  estado?: EstadoMarca
  rumbo?: number
  numero?: number
  siguiente?: boolean
  tarea?: 'recogida' | 'entrega' | 'devolucion'
  completada?: boolean
  /** Un color por cada pedido que se atiende en la parada. */
  colores?: string[]
  capturada?: number
}
export interface Margen { top?: number; right?: number; bottom?: number; left?: number }
export interface PropsMapa {
  marcas?: Marca[]
  rutas?: Ruta[]
  circulos?: Circulo[]
  elegido?: string | null
  alElegir?: (id: string) => void
  /** Si se tocó uno de los `lugares`, llega su nombre y el punto es el suyo. */
  alTocar?: (p: { lat: number; lng: number; lugar?: string }) => void
  /** La persona arrastró el mapa: llega el punto que quedó en el centro. */
  alCentrar?: (p: { lat: number; lng: number }) => void
  /** Comercios y sitios con nombre que se pueden tocar. */
  lugares?: Lugar[]
  /** Cada foco nuevo lleva el mapa a ese punto. */
  foco?: { lat: number; lng: number; zoom?: number }
  /** Al cambiar, el mapa vuelve a encuadrar. Por defecto, el conjunto de marcas. */
  encuadre?: string
  margen?: Margen
  /** Marca que se puede seguir con el centrado automático. */
  seguible?: string
  /** Dentro de una página con desplazamiento: exige dos dedos o Ctrl para mover. */
  incrustado?: boolean
  creditosArriba?: boolean
  /** Mapa pequeño, sin botones encima. */
  sinControles?: boolean
  navegacion?: boolean
  alUbicar?: () => void
  /** Fija el estilo y oculta el selector de día y noche. */
  tema?: 'dia' | 'noche'
  etiqueta: string
  className?: string
}

const TEXTO: Record<EstadoMarca, string> = { disponible: 'disponible', servicio: 'en servicio', desactualizado: 'ubicación desactualizada', desconectado: 'desconectado' }
/** La posición vencida manda sobre todo lo demás: un punto viejo no debe parecer actual. */
export function marcaMovil(db: Db, m: Movil, ahora: number): Marca | null {
  const u = m.ubicacion
  if (!u) return null
  const estado: EstadoMarca = estadoMovil(db, m, ahora) === 'desconectado' ? 'desconectado'
    : !ubicacionVigente(u, ahora) ? 'desactualizado' : serviciosActivos(db, m.id).length ? 'servicio' : 'disponible'
  return {
    id: m.id, lat: u.lat, lng: u.lng, tipo: 'movil', estado, capturada: u.capturada, rumbo: estado === 'desactualizado' || estado === 'desconectado' ? undefined : u.rumbo,
    rotulo: estado === 'desactualizado' ? `${m.codigo} · ${hace(u.capturada, ahora).replace('hace ', '')}` : m.codigo,
    texto: `Móvil ${m.codigo}, ${TEXTO[estado]}, ${hace(u.capturada, ahora)}`,
  }
}

/** Convierte un recorrido calculado en líneas: lo recorrido se atenúa según la posición recibida. */
export function lineas(id: string, r: EstadoRecorrido | undefined, posicion?: { lat: number; lng: number } | null, conAlternativas = false): Ruta[] {
  if (!r || typeof r === 'string') return []
  const corte = posicion && partirRuta(r.puntos, posicion)
  return [
    ...(conAlternativas ? r.alternativas.map((puntos, i): Ruta => ({ id: `${id}-alt${i}`, tipo: 'alternativa', puntos })) : []),
    ...(corte ? [{ id: `${id}-hecha`, tipo: 'recorrida' as const, puntos: corte.recorrida }] : []),
    { id, tipo: 'activa', puntos: corte ? corte.restante : r.puntos },
  ]
}
