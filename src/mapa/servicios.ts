import { sinDestino, type Parada } from '../dominio/consultas'
import type { Domicilio, Punto, Ubicacion } from '../dominio/tipos'
import type { Ruta } from './estilo'
import { useRecorridos, type EstadoRecorrido } from './rutas'
import { lineas, type Marca } from './tipos'

type Lugar = { lat: number; lng: number }
// Origen del tramo hacia la recogida: el primer punto simulado que se vio. Así el tramo se
// calcula una vez y no con cada posición. Una ubicación real nunca llega aquí.
const origenes = new Map<string, Lugar>()

const ida = (d: Domicilio, u?: Ubicacion | null) => {
  if (d.estado !== 'asignado' || !u?.simulada) return null
  if (!origenes.has(d.id)) origenes.set(d.id, { lat: u.lat, lng: u.lng })
  return origenes.get(d.id)!
}

/** Recorridos de varios servicios, ya convertidos en líneas del mapa. */
export function useRutasServicios(lista: { d: Domicilio; ubicacion?: Ubicacion | null }[], conAlternativas = false): { rutas: Ruta[]; recorridos: Record<string, EstadoRecorrido> } {
  const tramos = lista.flatMap(({ d, ubicacion }) => {
    const regreso = d.estado === 'devolucion_en_curso'
    const origen = ida(d, ubicacion)
    return [
      ...(origen ? [{ id: `${d.id}-ida`, lugares: [origen, d.recogida] }] : []),
      ...(sinDestino(d) ? [] : [{ id: d.id, lugares: regreso ? [d.entrega, d.recogida] : [d.recogida, d.entrega] }]),
    ]
  })
  const recorridos = useRecorridos(tramos)
  const rutas = lista.flatMap(({ d, ubicacion }) => {
    const enRuta = d.estado === 'recogido' || d.estado === 'devolucion_en_curso'
    const tipo = enRuta ? null : d.estado === 'entregado' ? 'recorrida' as const : 'pendiente' as const
    return [
      ...lineas(d.id, recorridos[d.id], enRuta ? ubicacion : null, conAlternativas && !tipo).map((r) => (tipo ? { ...r, tipo } : r)),
      ...lineas(`${d.id}-ida`, recorridos[`${d.id}-ida`], ubicacion),
    ]
  })
  return { rutas, recorridos }
}

export const VERBO = { recogida: 'Recoger', entrega: 'Entregar', devolucion: 'Devolver' }
/** "Entregar 104", o "Recoger 3 paquetes" cuando un envío lleva varias entregas. */
export const tareaDe = (p: Parada) => `${VERBO[p.tipo]} ${(p.paquetes?.length ?? 1) > 1 ? `${p.paquetes!.length} paquetes` : numeroDe(p.domicilio.codigo)}`
export const numeroDe = (codigo: string) => codigo.replace('DOM-', '')
/** Un marcador por sitio, con el color de cada pedido que se atiende allí. */
export function marcasSitios(sitios: Parada[][], colores: Record<string, string>, navegacion = false): Marca[] {
  return sitios.map((s, i) => ({
    id: s[0].id, tipo: 'parada', numero: i + 1, siguiente: i === 0, tarea: navegacion ? s[0].tipo : undefined, colores: navegacion ? undefined : [...new Set(s.map((p) => colores[p.domicilio.id]))], lat: s[0].punto.lat, lng: s[0].punto.lng,
    rotulo: s.map(tareaDe).join(' y ').replace(/ y (.)/g, (_, l: string) => ` y ${l.toLowerCase()}`),
    texto: `Parada ${i + 1}: ${s.map((p) => `${VERBO[p.tipo].toLowerCase()} ${p.domicilio.codigo}`).join(' y ')}`,
  }))
}

export const marcaPunto = (id: string, tipo: 'recogida' | 'entrega', p: Punto): Marca =>
  ({ id, tipo, lat: p.lat, lng: p.lng, texto: `${tipo === 'recogida' ? 'Recogida' : 'Entrega'}: ${p.direccion}` })

/** Recorrido del domiciliario por sus paradas, en orden. El tramo inmediato es el activo. */
export function useRutaParadas(paradas: Parada[], u?: Ubicacion) {
  const [primera] = paradas
  let origen: Lugar | null = null
  if (primera && u?.simulada) {
    if (!origenes.has(primera.id)) origenes.set(primera.id, { lat: u.lat, lng: u.lng })
    origen = origenes.get(primera.id)!
  }
  const lugares = [...(origen ? [origen] : []), ...paradas.map((p) => p.punto)]
  const tramos = lugares.slice(1).map((l, i) => ({ id: `tramo-${origen ? i : i + 1}`, lugares: [lugares[i], l] }))
  const recorridos = useRecorridos(tramos)
  const rutas = tramos.flatMap(({ id }) => (id === 'tramo-0' ? lineas(id, recorridos[id], u) : lineas(id, recorridos[id]).map((r) => ({ ...r, tipo: 'pendiente' as const }))))
  return { rutas, inmediato: Object.values(recorridos).includes('sin') ? 'sin' as const : recorridos['tramo-0'] }
}
