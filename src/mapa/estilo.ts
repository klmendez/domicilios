// Estilo cartográfico propio sobre teselas vectoriales con esquema OpenMapTiles.
// Sin puntos de interés ni edificios marcados: el protagonismo es de móviles y recorridos.
// Los lugares solo aparecen donde se elige un punto, que es cuando sirven de referencia.
import type { Lugar } from './direcciones'
import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl'

// OpenFreeMap permite uso público sin clave. Para operar conviene un proveedor con acuerdo de servicio.
const TESELAS = import.meta.env.VITE_MAPA_TESELAS ?? 'https://tiles.openfreemap.org/planet'
const LETRAS = import.meta.env.VITE_MAPA_LETRAS ?? 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf'

const DIA = {
  fondo: '#f4f6f9', urbano: '#f0f3f7', verde: '#dcefdc', agua: '#cfe2f5', rio: '#b9d5f0', edificio: '#e8ecf2',
  calle: '#ffffff', borde: '#dde3eb', principal: '#ffffff', bordePrincipal: '#c3cedd', sendero: '#e3e7ee', pista: '#e4e9f0',
  texto: '#7a869a', barrio: '#51607a', ciudad: '#24344f', halo: '#f7f9fc', textoAgua: '#6a97c4',
}
const NOCHE: typeof DIA = {
  fondo: '#0d1b38', urbano: '#0f1f40', verde: '#12313a', agua: '#0a2a55', rio: '#13407a', edificio: '#132547',
  calle: '#1f3459', borde: '#0f1f40', principal: '#335083', bordePrincipal: '#0d1b38', sendero: '#182b4d', pista: '#1a2d50',
  texto: '#8296ba', barrio: '#a9b9d6', ciudad: '#e0e8f6', halo: '#0d1b38', textoAgua: '#5f93cf',
}

export type TipoRuta = 'activa' | 'recorrida' | 'pendiente' | 'alternativa'
export interface Ruta { id: string; tipo: TipoRuta; puntos: [number, number][] }
export interface Circulo { lat: number; lng: number; radioKm: number }

export const rutasGeoJson = (rutas: Ruta[]): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: rutas.filter((r) => r.puntos.length > 1).map((r) => ({ type: 'Feature', properties: { tipo: r.tipo }, geometry: { type: 'LineString', coordinates: r.puntos } })),
})
export const circulosGeoJson = (circulos: Circulo[]): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: circulos.map((c) => ({
    type: 'Feature', properties: {},
    geometry: {
      type: 'Polygon',
      coordinates: [Array.from({ length: 65 }, (_, i) => {
        const a = (i / 64) * 2 * Math.PI
        return [c.lng + (c.radioKm / (111.32 * Math.cos((c.lat * Math.PI) / 180))) * Math.cos(a), c.lat + (c.radioKm / 110.57) * Math.sin(a)]
      })],
    },
  })),
})

export const lugaresGeoJson = (lugares: Lugar[]): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: lugares.filter((l) => l.tipo !== 'Barrio').map((l) => ({ type: 'Feature', properties: { nombre: l.nombre, rango: l.rango }, geometry: { type: 'Point', coordinates: [l.lng, l.lat] } })),
})

const ancho = (...p: number[]): ExpressionSpecification => ['interpolate', ['exponential', 1.5], ['zoom'], ...p] as unknown as ExpressionSpecification
const clase = (...c: string[]): ExpressionSpecification => ['match', ['get', 'class'], c, true, false]
const NOMBRE: ExpressionSpecification = ['coalesce', ['get', 'name:es'], ['get', 'name']]

export function crearEstilo(noche: boolean, rutas: GeoJSON.FeatureCollection, circulos: GeoJSON.FeatureCollection, lugares: GeoJSON.FeatureCollection): StyleSpecification {
  const c = noche ? NOCHE : DIA
  const via = (id: string, clases: string[], color: string, borde: string, a: number[], minzoom: number): [LayerSpecification, LayerSpecification] => {
    const base = { type: 'line' as const, source: 'base', 'source-layer': 'transportation', minzoom, filter: clase(...clases), layout: { 'line-cap': 'round' as const, 'line-join': 'round' as const } }
    return [
      { ...base, id: `${id}-borde`, paint: { 'line-color': borde, 'line-width': ancho(...a.map((v, i) => (i % 2 ? v + (v > 3 ? 2 : 1.1) : v))) } },
      { ...base, id, paint: { 'line-color': color, 'line-width': ancho(...a) } },
    ]
  }
  const menores = via('menores', ['minor', 'service'], c.calle, c.borde, [12, 0.4, 14, 2, 16, 7, 18, 18], 12)
  const medias = via('medias', ['tertiary', 'secondary'], c.calle, c.borde, [10, 0.6, 13, 2.4, 16, 10, 18, 24], 10)
  const mayores = via('mayores', ['primary', 'trunk', 'motorway'], c.principal, c.bordePrincipal, [8, 0.8, 12, 2.6, 14, 5, 16, 13, 18, 28], 7)
  const texto = (color: string, halo = 1.4) => ({ 'text-color': color, 'text-halo-color': c.halo, 'text-halo-width': halo })
  const linea = (id: string, tipo: TipoRuta, paint: Record<string, unknown>): LayerSpecification[] => [
    { id: `${id}-halo`, type: 'line', source: 'rutas', filter: ['==', ['get', 'tipo'], tipo], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': noche ? '#0d1b38' : '#ffffff', 'line-width': ancho(11, 6, 15, 10), 'line-opacity': 0.9 } },
    { id, type: 'line', source: 'rutas', filter: ['==', ['get', 'tipo'], tipo], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint },
  ] as LayerSpecification[]
  const azul = noche ? '#5b9bff' : '#1553b7'

  return {
    version: 8,
    glyphs: LETRAS,
    sources: {
      base: { type: 'vector', url: TESELAS },
      rutas: { type: 'geojson', data: rutas },
      circulos: { type: 'geojson', data: circulos },
      lugares: { type: 'geojson', data: lugares },
    },
    layers: [
      { id: 'fondo', type: 'background', paint: { 'background-color': c.fondo } },
      { id: 'urbano', type: 'fill', source: 'base', 'source-layer': 'landuse', filter: clase('residential', 'commercial', 'retail', 'industrial'), paint: { 'fill-color': c.urbano } },
      { id: 'vegetacion', type: 'fill', source: 'base', 'source-layer': 'landcover', filter: clase('wood', 'grass', 'forest'), paint: { 'fill-color': c.verde, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 9, 0.4, 14, 0.75] } },
      { id: 'parques', type: 'fill', source: 'base', 'source-layer': 'park', paint: { 'fill-color': c.verde, 'fill-opacity': 0.8 } },
      { id: 'zonas-verdes', type: 'fill', source: 'base', 'source-layer': 'landuse', filter: clase('pitch', 'playground', 'stadium', 'cemetery'), paint: { 'fill-color': c.verde } },
      { id: 'agua', type: 'fill', source: 'base', 'source-layer': 'water', paint: { 'fill-color': c.agua } },
      { id: 'rios', type: 'line', source: 'base', 'source-layer': 'waterway', layout: { 'line-cap': 'round' }, paint: { 'line-color': c.rio, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, ['match', ['get', 'class'], 'river', 1.5, 0.3], 16, ['match', ['get', 'class'], 'river', 9, 2]] } },
      { id: 'edificios', type: 'fill', source: 'base', 'source-layer': 'building', minzoom: 15, paint: { 'fill-color': c.edificio, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 15, 0, 16, 1] } },
      { id: 'pista', type: 'line', source: 'base', 'source-layer': 'aeroway', filter: clase('runway', 'taxiway'), paint: { 'line-color': c.pista, 'line-width': ancho(11, 2, 15, ['match', ['get', 'class'], 'runway', 26, 8] as unknown as number) } },
      { id: 'senderos', type: 'line', source: 'base', 'source-layer': 'transportation', minzoom: 15, filter: clase('path', 'track'), paint: { 'line-color': c.sendero, 'line-width': 1.2 } },
      menores[0], medias[0], mayores[0], menores[1], medias[1], mayores[1],
      { id: 'circulos-fondo', type: 'fill', source: 'circulos', paint: { 'fill-color': '#2563eb', 'fill-opacity': 0.07 } },
      { id: 'circulos-borde', type: 'line', source: 'circulos', paint: { 'line-color': '#2563eb', 'line-width': 1.2, 'line-opacity': 0.55 } },
      ...linea('ruta-alternativa', 'alternativa', { 'line-color': noche ? '#6b7da0' : '#a4afc0', 'line-width': ancho(11, 3, 15, 5) }),
      ...linea('ruta-pendiente', 'pendiente', { 'line-color': azul, 'line-width': ancho(11, 2.5, 15, 4), 'line-dasharray': [0.2, 2] }),
      ...linea('ruta-recorrida', 'recorrida', { 'line-color': noche ? '#34588f' : '#a9c3ec', 'line-width': ancho(11, 3.5, 15, 6) }),
      ...linea('ruta-activa', 'activa', { 'line-color': azul, 'line-width': ancho(11, 4, 15, 6.5) }),
      { id: 'nombre-rio', type: 'symbol', source: 'base', 'source-layer': 'waterway', minzoom: 13, filter: clase('river'), layout: { 'symbol-placement': 'line', 'text-field': NOMBRE, 'text-font': ['Noto Sans Italic'], 'text-size': 11, 'symbol-spacing': 500 }, paint: texto(c.textoAgua) },
      // Antes que los nombres de las calles: si no caben los dos, gana la calle.
      {
        id: 'lugares', type: 'symbol', source: 'lugares', minzoom: 13.5,
        filter: ['>=', ['get', 'rango'], ['step', ['zoom'], 3, 14.5, 2, 15.5, 1]] as unknown as ExpressionSpecification,
        layout: { 'icon-image': 'punto-lugar', 'text-field': ['get', 'nombre'], 'text-font': ['Noto Sans Regular'], 'text-size': 11, 'text-max-width': 8, 'text-variable-anchor': ['top', 'left', 'right', 'bottom'], 'text-radial-offset': 0.75, 'text-justify': 'auto', 'text-optional': true, 'text-padding': 6, 'icon-padding': 4, 'symbol-sort-key': ['-', ['get', 'rango']] },
        paint: texto(noche ? '#f5b47c' : '#8a4310', 1.6),
      },
      { id: 'nombre-calle', type: 'symbol', source: 'base', 'source-layer': 'transportation_name', minzoom: 15, filter: clase('minor', 'service'), layout: { 'symbol-placement': 'line', 'text-field': NOMBRE, 'text-font': ['Noto Sans Regular'], 'text-size': 10.5, 'symbol-spacing': 320 }, paint: texto(c.texto) },
      { id: 'nombre-via', type: 'symbol', source: 'base', 'source-layer': 'transportation_name', minzoom: 12.5, filter: clase('primary', 'secondary', 'tertiary', 'trunk', 'motorway'), layout: { 'symbol-placement': 'line', 'text-field': NOMBRE, 'text-font': ['Noto Sans Regular'], 'text-size': ['interpolate', ['linear'], ['zoom'], 13, 10, 17, 13], 'symbol-spacing': 420 }, paint: texto(c.barrio, 1.6) },
      { id: 'barrios', type: 'symbol', source: 'base', 'source-layer': 'place', minzoom: 12, maxzoom: 17, filter: clase('suburb', 'quarter', 'neighbourhood', 'hamlet', 'village'), layout: { 'text-field': NOMBRE, 'text-font': ['Noto Sans Regular'], 'text-size': ['interpolate', ['linear'], ['zoom'], 12, 10.5, 16, 13], 'text-max-width': 7, 'text-padding': 14, 'symbol-sort-key': ['coalesce', ['get', 'rank'], 99] }, paint: texto(c.barrio, 1.6) },
      { id: 'ciudades', type: 'symbol', source: 'base', 'source-layer': 'place', maxzoom: 14, filter: clase('city', 'town'), layout: { 'text-field': NOMBRE, 'text-font': ['Noto Sans Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 7, 12, 13, 17] }, paint: texto(c.ciudad, 1.8) },
    ],
  }
}
