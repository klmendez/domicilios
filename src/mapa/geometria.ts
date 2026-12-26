import { distanciaKm } from '../dominio/consultas'

export type Coordenada = [lng: number, lat: number]
interface Lugar { lat: number; lng: number }
const lugar = ([lng, lat]: Coordenada): Lugar => ({ lat, lng })

/** Fuera de esta distancia, el móvil no va por la ruta y no se marca nada como recorrido. */
const TOLERANCIA_KM = 0.2

/** Divide la ruta en el punto más cercano a una posición recibida; null si está lejos de ella. */
export function partirRuta(ruta: Coordenada[], posicion: Lugar): { recorrida: Coordenada[]; restante: Coordenada[] } | null {
  const escala = Math.cos((posicion.lat * Math.PI) / 180)
  let mejor = { d: Infinity, i: 0, punto: ruta[0] }
  for (let i = 0; i < ruta.length - 1; i++) {
    const [ax, ay] = [ruta[i][0] * escala, ruta[i][1]]
    const [bx, by] = [ruta[i + 1][0] * escala, ruta[i + 1][1]]
    const [px, py] = [posicion.lng * escala, posicion.lat]
    const largo = (bx - ax) ** 2 + (by - ay) ** 2
    const t = largo ? Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / largo)) : 0
    const punto: Coordenada = [(ax + t * (bx - ax)) / escala, ay + t * (by - ay)]
    const d = distanciaKm(lugar(punto), posicion)
    if (d < mejor.d) mejor = { d, i, punto }
  }
  if (mejor.d > TOLERANCIA_KM) return null
  return { recorrida: [...ruta.slice(0, mejor.i + 1), mejor.punto], restante: [mejor.punto, ...ruta.slice(mejor.i + 1)] }
}

/** Avanza cierta distancia por la ruta. Lo usa solo el recorrido simulado de la demo. */
export function avanzar(ruta: Coordenada[], km: number): { punto: Lugar; rumbo: number } {
  let resta = km
  for (let i = 0; i < ruta.length - 1; i++) {
    const [a, b] = [lugar(ruta[i]), lugar(ruta[i + 1])]
    const tramo = distanciaKm(a, b)
    if (tramo >= resta && tramo > 0) {
      const t = resta / tramo
      return { punto: { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t }, rumbo: rumbo(a, b) }
    }
    resta -= tramo
  }
  return { punto: lugar(ruta[ruta.length - 1]), rumbo: ruta.length > 1 ? rumbo(lugar(ruta[ruta.length - 2]), lugar(ruta[ruta.length - 1])) : 0 }
}

/** Grados desde el norte, en sentido horario. */
export function rumbo(a: Lugar, b: Lugar): number {
  const r = Math.PI / 180
  const y = Math.sin((b.lng - a.lng) * r) * Math.cos(b.lat * r)
  const x = Math.cos(a.lat * r) * Math.sin(b.lat * r) - Math.sin(a.lat * r) * Math.cos(b.lat * r) * Math.cos((b.lng - a.lng) * r)
  return (Math.atan2(y, x) / r + 360) % 360
}
