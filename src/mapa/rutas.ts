// Recorridos calculados por un servicio de rutas (API de OSRM). Si no responde, no se
// dibuja ningún trazado: nunca se inventa una línea entre dos puntos.
//
// Privacidad: a este servicio solo se envían puntos de recogida y entrega, y posiciones
// simuladas. La ubicación real de un móvil no sale de la aplicación.
import { useEffect, useState } from 'react'
import type { Coordenada } from './geometria'

const SERVICIO = import.meta.env.VITE_RUTAS_URL ?? 'https://router.project-osrm.org/route/v1/driving'

export interface Recorrido { puntos: Coordenada[]; km: number; minutos: number; alternativas: Coordenada[][] }
interface Lugar { lat: number; lng: number }

const memoria = new Map<string, Promise<Recorrido | null>>()
const clave = (p: Lugar[]) => p.map((x) => `${x.lng.toFixed(5)},${x.lat.toFixed(5)}`).join(';')

export function pedirRecorrido(lugares: Lugar[]): Promise<Recorrido | null> {
  const k = clave(lugares)
  let r = memoria.get(k)
  if (!r) {
    r = fetch(`${SERVICIO}/${k}?overview=full&geometries=geojson&alternatives=true`, { signal: AbortSignal.timeout(9000) })
      .then((x) => x.json())
      .then((x: { code: string; routes: { geometry: { coordinates: Coordenada[] }; distance: number; duration: number }[] }) =>
        x.code !== 'Ok' ? null : {
          puntos: x.routes[0].geometry.coordinates, km: x.routes[0].distance / 1000, minutos: Math.max(1, Math.round(x.routes[0].duration / 60)),
          alternativas: x.routes.slice(1).map((y) => y.geometry.coordinates),
        })
      .catch(() => null)
    memoria.set(k, r)
    // Un fallo no se recuerda: se vuelve a intentar la próxima vez.
    void r.then((x) => { if (!x) memoria.delete(k) })
  }
  return r
}

export type EstadoRecorrido = Recorrido | 'cargando' | 'sin'
/** Varios recorridos a la vez, por id. */
export function useRecorridos(tramos: { id: string; lugares: Lugar[] }[], intento = 0): Record<string, EstadoRecorrido> {
  const [lista, setLista] = useState<Record<string, EstadoRecorrido>>({})
  const firma = tramos.map((t) => `${t.id}:${clave(t.lugares)}`).join('|')
  useEffect(() => {
    let vivo = true
    setLista((l) => Object.fromEntries(tramos.map((t) => { const k = clave(t.lugares); return [k, l[k] === 'sin' ? 'cargando' : l[k] ?? 'cargando'] })))
    for (const t of tramos) void pedirRecorrido(t.lugares).then((r) => { if (vivo) setLista((l) => ({ ...l, [clave(t.lugares)]: r ?? 'sin' })) })
    return () => { vivo = false }
  }, [firma, intento])
  return Object.fromEntries(tramos.map((t) => [t.id, lista[clave(t.lugares)] ?? 'cargando']))
}
