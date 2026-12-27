// Orden de las paradas de un móvil que lleva varios domicilios. Sin servicios externos: usa la misma estimación de cercanía.
import { cercania, distanciaKm } from './consultas'

export interface Escala { id: string; lat: number; lng: number; /** Parada que debe ir antes: no se entrega lo que no se ha recogido. */ despuesDe?: string }
interface Lugar { lat: number; lng: number }

/** Por debajo de esto, dos paradas son el mismo sitio. */
const MISMO_SITIO_KM = 0.06
export const mismoSitio = (a: Lugar, b: Lugar) => distanciaKm(a, b) <= MISMO_SITIO_KM
const viaje = (a: Lugar, b: Lugar) => (mismoSitio(a, b) ? 0 : cercania(distanciaKm(a, b)).km)

/** El recorrido más corto que respeta recoger antes de entregar. Con más de ocho paradas toma siempre la más cercana. */
export function ordenar(escalas: Escala[], desde?: Lugar, primera?: string | null): { ids: string[]; km: number } {
  // A igual recorrido, en un mismo sitio primero se entrega y luego se recoge.
  escalas = [...escalas].sort((a, b) => Number(!!b.despuesDe) - Number(!!a.despuesDe))
  const porId = new Set(escalas.map((e) => e.id))
  const lista = (e: Escala, hechas: string[]) => !e.despuesDe || !porId.has(e.despuesDe) || hechas.includes(e.despuesDe)
  const fija = escalas.find((e) => e.id === primera && lista(e, []))
  const exacto = escalas.length <= 8
  let mejor = { ids: [] as string[], km: Infinity }
  const seguir = (hechas: string[], en: Lugar | undefined, km: number) => {
    if (km >= mejor.km) return
    if (hechas.length === escalas.length) { mejor = { ids: hechas, km }; return }
    let opciones = !hechas.length && fija ? [fija] : escalas.filter((e) => !hechas.includes(e.id) && lista(e, hechas))
    if (!exacto && en) opciones = [opciones.reduce((a, b) => (viaje(en, b) < viaje(en, a) ? b : a))]
    else if (!exacto) opciones = opciones.slice(0, 1)
    for (const e of opciones) seguir([...hechas, e.id], e, km + (en ? viaje(en, e) : 0))
  }
  seguir([], desde, 0)
  return mejor
}
