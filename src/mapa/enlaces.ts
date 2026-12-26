// Lee el punto que trae un enlace de Google Maps o unas coordenadas pegadas.
export interface PuntoEnlace { lat?: number; lng?: number; nombre?: string }

const ENLACE = /(?:https?:\/\/)?(?:maps\.app\.goo\.gl|goo\.gl\/maps|(?:www\.|maps\.)?google\.[a-z]{2,3}(?:\.[a-z]{2})?(?=\/|\?))[^\s<>"]*|https?:\/\/[^\s<>"]+/i
/** El enlace que haya dentro del texto pegado; el celular suele añadir el nombre antes. */
export function buscarEnlace(texto: string): string | null {
  const m = ENLACE.exec(texto)
  return m && (/^https?:/i.test(m[0]) ? m[0] : `https://${m[0]}`)
}
const abrir = (enlace: string) => { try { return new URL(enlace) } catch { return null } }
export const esDeGoogle = (enlace: string) => /^((www|maps)\.)?google\.[a-z]{2,3}(\.[a-z]{2})?$|^(maps\.app\.)?goo\.gl$/.test(abrir(enlace)?.hostname ?? '')
/** Los enlaces cortos no dicen el punto: hay que preguntarle a Google a dónde llevan. */
export function enlaceCorto(enlace: string): string | null {
  const u = abrir(enlace)
  const m = u && (u.hostname === 'maps.app.goo.gl' ? /^\/([\w-]{5,60})\/?$/ : u.hostname === 'goo.gl' ? /^\/(maps\/[\w-]{5,60})\/?$/ : null)?.exec(u.pathname)
  return m ? `https://${u!.hostname}/${m[1]}` : null
}

const valido = (lat: number, lng: number) => (Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat || lng) ? { lat, lng } : null)
/** "2.4416, -76.6063" o 2°26'29.8"N 76°36'22.0"W */
export function leerCoordenadas(texto: string) {
  const t = texto.trim().replace(/^\((.*)\)$/, '$1')
  const d = /^(-?\d{1,2}\.\d{2,})°?\s*[,;\s]\s*\+?(-?\d{1,3}\.\d{2,})°?$/.exec(t)
  if (d) return valido(Number(d[1]), Number(d[2]))
  const g = /^(\d{1,2})°\s*(\d{1,2})['′’]\s*([\d.]+)["″”]\s*([NS])[\s,+]*(\d{1,3})°\s*(\d{1,2})['′’]\s*([\d.]+)["″”]\s*([EWO])$/i.exec(t)
  if (!g) return null
  const grados = (i: number) => Number(g[i]) + Number(g[i + 1]) / 60 + Number(g[i + 2]) / 3600
  return valido(grados(1) * (/s/i.test(g[4]) ? -1 : 1), grados(5) * (/e/i.test(g[8]) ? 1 : -1))
}
/** Google añade ciudad, código postal y país: en DOMI sobran. */
const limpiar = (t: string) => t.replace(/(,\s*(\d{6}\s*)?(popay[aá]n|cauca|colombia))+\s*$/i, '').replace(/\s+/g, ' ').trim()

export function leerEnlace(enlace: string): PuntoEnlace | null {
  const u = abrir(enlace)
  if (!u || !esDeGoogle(enlace)) return null
  const deco = (t: string) => { try { return decodeURIComponent(t.replace(/\+/g, ' ')) } catch { return t } }
  const ruta = deco(u.pathname)
  const [, seccion, lugar = ''] = /\/maps\/(place|search|dir)\/([^/]*)/.exec(ruta) ?? []
  const consulta = ['q', 'query', 'destination', 'daddr', 'll', 'center'].map((k) => u.searchParams.get(k)?.replace(/^loc:/, '')).find(Boolean) ?? ''
  const texto = [seccion === 'dir' ? '' : lugar, consulta].find((t) => t && !leerCoordenadas(t))
  const nombre = texto ? limpiar(texto) : undefined

  // Del más preciso al menos: el lugar, el destino de una ruta, unas coordenadas escritas y el centro de la vista.
  const datos = [...ruta.matchAll(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/g)].pop()
  const destino = seccion === 'dir' ? [...ruta.matchAll(/!1d(-?\d+\.\d+)!2d(-?\d+\.\d+)/g)].pop() : undefined
  const paradas = seccion === 'dir' ? ruta.split('/dir/')[1].split('/').map(leerCoordenadas).filter(Boolean).pop() : null
  const vista = seccion === 'dir' || (nombre && !lugar) ? null : /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(ruta)
  const punto = (datos && valido(Number(datos[1]), Number(datos[2]))) ?? (destino && valido(Number(destino[2]), Number(destino[1])))
    ?? paradas ?? leerCoordenadas(lugar) ?? leerCoordenadas(consulta) ?? (vista && valido(Number(vista[1]), Number(vista[2])))
  return punto || nombre ? { ...punto, nombre } : null
}
