// Descarga de OpenStreetMap las calles y los lugares con nombre de Popayán y los deja en
// src/mapa/popayan.json, para buscar direcciones sin enviarlas a ningún servicio.
// Uso: npm run mapa:actualizar            (o con la ruta de una descarga ya hecha)
// Datos © colaboradores de OpenStreetMap, licencia ODbL.
import { readFileSync, writeFileSync } from 'node:fs'

const CAJA = '2.395,-76.665,2.515,-76.535'
const CONSULTA = `[out:json][timeout:90][bbox:${CAJA}];
(way[highway][name];nwr[name][~"^(amenity|shop|tourism|leisure|office|healthcare|historic|building|public_transport|craft|aeroway|place)$"~"."];);
out tags geom;`

const TIPOS = {
  3: { hospital: 'Hospital', mall: 'Centro comercial', university: 'Universidad', bus_station: 'Terminal', station: 'Terminal', transportation: 'Terminal', aerodrome: 'Aeropuerto', stadium: 'Estadio' },
  2: {
    park: 'Parque', hotel: 'Hotel', hostel: 'Hostal', guest_house: 'Hospedaje', clinic: 'Clínica', place_of_worship: 'Iglesia', church: 'Iglesia', supermarket: 'Supermercado', school: 'Colegio',
    college: 'Instituto', kindergarten: 'Jardín infantil', bank: 'Banco', museum: 'Museo', theatre: 'Teatro', library: 'Biblioteca', government: 'Oficina pública', townhall: 'Oficina pública',
    courthouse: 'Juzgado', police: 'Policía', fire_station: 'Bomberos', marketplace: 'Mercado', sports_centre: 'Centro deportivo', monument: 'Monumento', attraction: 'Sitio turístico', fuel: 'Gasolinera',
    neighbourhood: 'Barrio', suburb: 'Barrio', quarter: 'Barrio', residential: 'Conjunto residencial', apartments: 'Edificio',
  },
  1: {
    restaurant: 'Restaurante', fast_food: 'Comidas rápidas', cafe: 'Café', bar: 'Bar', pub: 'Bar', nightclub: 'Discoteca', ice_cream: 'Heladería', pharmacy: 'Farmacia', chemist: 'Farmacia', bakery: 'Panadería', pastry: 'Pastelería',
    convenience: 'Tienda', hardware: 'Ferretería', clothes: 'Ropa', shoes: 'Calzado', car_repair: 'Taller', motorcycle: 'Motos', motorcycle_repair: 'Taller', bicycle: 'Bicicletas', stationery: 'Papelería', copyshop: 'Papelería',
    hairdresser: 'Peluquería', beauty: 'Belleza', veterinary: 'Veterinaria', pet: 'Mascotas', dentist: 'Odontología', doctors: 'Consultorio', fitness_centre: 'Gimnasio', pitch: 'Cancha', playground: 'Parque infantil',
    parking: 'Parqueadero', parking_entrance: 'Parqueadero', community_centre: 'Salón comunal', alcohol: 'Licorera', butcher: 'Carnicería', greengrocer: 'Frutas y verduras', furniture: 'Muebles', electronics: 'Electrónica', mobile_phone: 'Celulares',
    motel: 'Motel', viewpoint: 'Mirador', apartment: 'Alojamiento', storage_rental: 'Bodega', atm: 'Cajero', bookmaker: 'Apuestas', farm: 'Finca', hamlet: 'Vereda', village: 'Vereda', memorial: 'Monumento', office: 'Oficina',
  },
}
const ETIQUETA = new Map(Object.entries(TIPOS).flatMap(([rango, t]) => Object.entries(t).map(([k, v]) => [k, [v, Number(rango)]])))
const CLAVES = ['amenity', 'shop', 'tourism', 'leisure', 'healthcare', 'aeroway', 'place', 'office', 'historic', 'craft', 'public_transport', 'building']

let datos
if (process.argv[2]) datos = JSON.parse(readFileSync(process.argv[2], 'utf8'))
else {
  const r = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', headers: { 'User-Agent': 'generador-de-mapa/1.0' }, body: new URLSearchParams({ data: CONSULTA }), signal: AbortSignal.timeout(120_000) })
  if (!r.ok) throw new Error(`OpenStreetMap respondió ${r.status}. Inténtalo de nuevo en unos minutos.`)
  datos = await r.json()
}

const SIN_CARROS = ['cycleway', 'footway', 'path', 'steps', 'construction', 'proposed', 'corridor']
const entero = (n) => Math.round(n * 1e5)
const vias = new Map()
const lugares = []
for (const e of datos.elements) {
  const t = e.tags ?? {}
  const nombre = t.name?.replace(/\s+/g, ' ').trim()
  if (!nombre) continue
  if (e.type === 'way' && t.highway) {
    if (SIN_CARROS.includes(t.highway)) continue
    // Coordenadas enteras y en diferencias: ocupa una fracción.
    let previo = [0, 0]
    const linea = e.geometry.flatMap((g) => { const p = [entero(g.lat), entero(g.lon)]; const d = [p[0] - previo[0], p[1] - previo[1]]; previo = p; return d })
    const clave = `${nombre}|${t.alt_name ?? ''}`
    if (!vias.has(clave)) vias.set(clave, [nombre, t.alt_name ?? '', []])
    vias.get(clave)[2].push(linea)
    continue
  }
  const k = CLAVES.find((c) => t[c])
  if (!k || t.amenity === 'telephone' || t.place === 'city' || t.place === 'town' || nombre.length < 3) continue
  const [tipo, rango] = CLAVES.map((c) => ETIQUETA.get(t[c])).find(Boolean) ?? [k === 'office' ? 'Oficina' : k === 'shop' ? 'Tienda' : 'Lugar', 1]
  const c = e.bounds ?? { minlat: e.lat, maxlat: e.lat, minlon: e.lon, maxlon: e.lon }
  const [lat, lng] = [entero((c.minlat + c.maxlat) / 2), entero((c.minlon + c.maxlon) / 2)]
  const repetido = lugares.find((x) => x[0].toLowerCase() === nombre.toLowerCase() && Math.hypot(x[2] - lat, x[3] - lng) < 90)
  if (repetido) { if (rango > repetido[4]) { repetido[1] = tipo; repetido[4] = rango } continue }
  const otros = [t.alt_name, t.short_name, t.official_name].filter(Boolean).join(' ')
  lugares.push(otros ? [nombre, tipo, lat, lng, rango, otros] : [nombre, tipo, lat, lng, rango])
}
if (vias.size < 300 || lugares.length < 500) throw new Error(`Llegaron muy pocos datos (${vias.size} calles, ${lugares.length} lugares). No se cambió nada.`)
lugares.sort((a, b) => b[4] - a[4] || a[0].localeCompare(b[0], 'es'))
writeFileSync('src/mapa/popayan.json', JSON.stringify({ vias: [...vias.values()], lugares }))
console.log(`${vias.size} calles y ${lugares.length} lugares guardados.`)
