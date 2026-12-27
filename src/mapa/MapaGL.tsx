import { AttributionControl, LngLatBounds, Map as MapLibre, Marker, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl'
import trabajador from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { Crosshair, LocateFixed, Maximize2, Minimize2, Minus, Moon, Plus, Scan, Sun, type LucideIcon } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import Supercluster from 'supercluster'
import { distanciaKm } from '../dominio/consultas'
import { movimientoReducido } from '../ui/movimiento'
import { circulosGeoJson, crearEstilo, lugaresGeoJson, rutasGeoJson } from './estilo'
import type { Marca, PropsMapa } from './tipos'

setWorkerUrl(trabajador)

const CENTRO: [number, number] = [-76.606, 2.4478]
const CLAVE_NOCHE = 'domi-mapa-tema-noche'

// Trazos de Lucide (motorbike, store, package, clock) para usarlos fuera de React.
const svg = (d: string, t = 19, g = 2) => `<svg width="${t}" height="${t}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${g}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`
const MOTO = svg('<path d="m18 14-1-3"/><path d="m3 9 6 2a2 2 0 0 1 2-2h2a2 2 0 0 1 1.99 1.81"/><path d="M8 17h3a1 1 0 0 0 1-1 6 6 0 0 1 6-6 1 1 0 0 0 1-1v-.75A5 5 0 0 0 17 5"/><circle cx="19" cy="17" r="3"/><circle cx="5" cy="17" r="3"/>', 21)
const TIENDA = svg('<path d="M15 21v-5a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v5"/><path d="M4 10.5V19a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8.5"/><path d="M3 9l2-5h14l2 5a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0"/>', 17)
const CAJA = svg('<path d="M21 8v8a2 2 0 0 1-1 1.7l-7 4a2 2 0 0 1-2 0l-7-4A2 2 0 0 1 3 16V8a2 2 0 0 1 1-1.7l7-4a2 2 0 0 1 2 0l7 4A2 2 0 0 1 21 8Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>', 16)
const RELOJ = svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', 13, 2.6)

const SIN_LUGARES: NonNullable<PropsMapa['lugares']> = []
/** Punto naranja de los lugares, dibujado una vez al doble de resolución. */
function puntoLugar() {
  const c = document.createElement('canvas')
  c.width = c.height = 22
  const x = c.getContext('2d')!
  x.beginPath(); x.arc(11, 11, 8, 0, 7); x.fillStyle = '#ff8a1f'; x.fill(); x.lineWidth = 4; x.strokeStyle = '#fff'; x.stroke()
  return x.getImageData(0, 0, 22, 22)
}

type Nodo = Omit<Marca, 'tipo'> & { tipo: Marca['tipo'] | 'grupo' }
interface Viva { marcador: Marker; boton: HTMLButtonElement; firma: string; en: { lat: number; lng: number }; capturada?: number; cuadro?: number }

function pintar(b: HTMLButtonElement, n: Nodo, elegido: boolean, navegacion = false) {
  b.dataset.tipo = n.tipo
  if (n.estado) b.dataset.estado = n.estado
  else delete b.dataset.estado
  b.toggleAttribute('data-elegido', elegido)
  b.toggleAttribute('data-siguiente', !!n.siguiente)
  b.toggleAttribute('data-completada', !!n.completada)
  if (n.tarea) b.dataset.tarea = n.tarea
  else delete b.dataset.tarea
  b.setAttribute('aria-label', n.texto)
  // El rumbo se actualiza sobre el mismo nodo para que gire en vez de saltar.
  const previo = b.querySelector<HTMLElement>('.marcador-rumbo')
  const cuerpo = document.createElement('span')
  cuerpo.className = 'marcador-cuerpo'
  if (n.tipo === 'movil') cuerpo.innerHTML = MOTO + (n.estado === 'desactualizado' ? `<span class="marcador-reloj">${RELOJ}</span>` : '')
  else if (n.tipo === 'recogida') cuerpo.innerHTML = TIENDA
  else if (n.tipo === 'entrega') cuerpo.innerHTML = CAJA
  else if (n.completada) cuerpo.innerHTML = svg('<path d="m5 12 4 4L19 6"/>', 17, 3)
  else if (n.numero !== undefined) cuerpo.textContent = String(n.numero)
  if (n.colores) cuerpo.style.background = n.colores.length > 1 ? `linear-gradient(90deg, ${n.colores.map((c, i, a) => `${c} ${(i / a.length) * 100}% ${((i + 1) / a.length) * 100}%`).join(', ')})` : n.colores[0]
  const hijos: HTMLElement[] = [cuerpo]
  if (n.rumbo !== undefined) {
    const r = previo ?? document.createElement('span')
    r.className = 'marcador-rumbo'
    r.style.transform = `rotate(${n.rumbo}deg)`
    hijos.unshift(r)
  }
  if (n.rotulo && (!navegacion || elegido)) {
    const t = document.createElement('span')
    t.className = 'marcador-texto'
    t.textContent = n.rotulo
    hijos.push(t)
  }
  b.replaceChildren(...hijos)
}

export default function MapaGL({
  marcas = [], rutas = [], circulos = [], lugares = SIN_LUGARES, foco, elegido = null, alElegir, alTocar, alCentrar, encuadre, margen = {}, seguible, incrustado, creditosArriba, sinControles, navegacion, alUbicar, tema, etiqueta, className = 'h-64',
}: PropsMapa) {
  const nodo = useRef<HTMLDivElement>(null)
  const mapa = useRef<MapLibre | null>(null)
  const vivas = useRef(new Map<string, Viva>())
  const [estado, setEstado] = useState<'cargando' | 'listo' | 'sin_teselas' | 'sin_mapa'>('cargando')
  const [vista, setVista] = useState(0)
  const [noche, setNoche] = useState(() => tema ? tema === 'noche' : localStorage.getItem(CLAVE_NOCHE) === '1')
  const [completa, setCompleta] = useState(false)
  const [seguir, setSeguir] = useState(false)
  const [yo, setYo] = useState<Marca | null>(null)
  const [aviso, setAviso] = useState('')

  const actual = useRef({ marcas, rutas, circulos, lugares, alElegir, alTocar, alCentrar, margen })
  actual.current = { marcas, rutas, circulos, lugares, alElegir, alTocar, alCentrar, margen }
  const duracion = (ms: number) => (movimientoReducido() ? 0 : ms)

  // -------------------------------------------------------------- Cámara
  const encuadrar = useCallback((ms = 600) => {
    const m = mapa.current
    const { marcas, rutas, circulos, margen } = actual.current
    if (!m || !nodo.current) return
    const caja = new LngLatBounds()
    marcas.filter((x) => !x.completada).forEach((x) => caja.extend([x.lng, x.lat]))
    // El recorrido también debe verse entero, no solo sus extremos.
    if (marcas.length) rutas.forEach((r) => r.puntos.forEach((p) => caja.extend(p as [number, number])))
    if (!marcas.length) circulos.forEach((z) => caja.extend([z.lng - z.radioKm / 111, z.lat - z.radioKm / 111]).extend([z.lng + z.radioKm / 111, z.lat + z.radioKm / 111]))
    if (caja.isEmpty()) return
    const { clientWidth: w, clientHeight: h } = nodo.current
    const aire = Math.min(56, w / 8, h / 6)
    // Si los paneles dejan poco mapa libre, se recorta el margen para que el encuadre sea posible.
    const cabe = (a = 0, b = 0, total: number) => { const f = Math.min(1, (total * 0.6) / Math.max(1, a + b)); return [a * f + aire, b * f + aire] }
    // Los créditos del mapa ocupan una franja: ningún marcador debe quedar debajo.
    const [top, bottom] = cabe((margen.top ?? 0) + (creditosArriba ? 30 : 8), (margen.bottom ?? 0) + (creditosArriba ? 0 : 20), h)
    const [left, right] = cabe(margen.left, (margen.right ?? 0) + 44, w)
    m.fitBounds(caja, { padding: { top, bottom, left, right }, maxZoom: navegacion ? 17 : 15.5, duration: duracion(ms) })
  }, [creditosArriba, navegacion])
  /** La persona movió el mapa: no se vuelve a encuadrar por un cambio de tamaño. */
  const movido = useRef(false)

  useEffect(() => {
    let m: MapLibre
    try {
      m = new MapLibre({
        container: nodo.current!, center: CENTRO, zoom: 12.6, minZoom: 9, maxZoom: 18.5, attributionControl: false,
        style: crearEstilo(noche, rutasGeoJson(actual.current.rutas), circulosGeoJson(actual.current.circulos), lugaresGeoJson(actual.current.lugares)),
        dragRotate: false, pitchWithRotate: false, touchPitch: false, cooperativeGestures: !!incrustado,
        locale: {
          'AttributionControl.ToggleAttribution': 'Créditos del mapa', 'Map.Title': etiqueta,
          'CooperativeGesturesHandler.WindowsHelpText': 'Usa Ctrl y la rueda para acercar el mapa',
          'CooperativeGesturesHandler.MacHelpText': 'Usa ⌘ y la rueda para acercar el mapa',
          'CooperativeGesturesHandler.MobileHelpText': 'Usa dos dedos para mover el mapa',
        },
      })
    } catch {
      setEstado('sin_mapa')
      return
    }
    m.touchZoomRotate.disableRotation()
    m.addControl(new AttributionControl({ compact: true }), creditosArriba ? 'top-left' : 'bottom-left')
    m.on('error', () => setEstado((e) => (e === 'listo' ? e : 'sin_teselas')))
    // Con la primera tesela ya hay algo que mirar: no se espera a que llegue todo.
    m.on('sourcedata', (e) => { if (e.sourceId === 'base' && e.tile) setEstado('listo') })
    m.on('resize', () => { if (!movido.current) encuadrar(0) })
    m.on('movestart', (e) => { if (e.originalEvent) movido.current = true })
    m.on('moveend', (e) => { setVista((v) => v + 1); if ((e as { originalEvent?: unknown }).originalEvent) actual.current.alCentrar?.({ lat: m.getCenter().lat, lng: m.getCenter().lng }) })
    m.on('dragstart', () => setSeguir(false))
    m.setMissingStyleImageResolver((id) => { if (id === 'punto-lugar' && !m.hasImage(id)) m.addImage(id, puntoLugar(), { pixelRatio: 2 }) })
    const lugarEn = ({ x, y }: { x: number; y: number }) => m.getLayer('lugares') ? m.queryRenderedFeatures([[x - 9, y - 9], [x + 9, y + 9]], { layers: ['lugares'] })[0] : undefined
    m.on('click', (e) => {
      const l = lugarEn(e.point)
      if (l?.geometry.type === 'Point') {
        const [lng, lat] = l.geometry.coordinates
        actual.current.alTocar?.({ lat, lng, lugar: l.properties.nombre })
        // Se pudo tocar el rótulo con el punto fuera de la vista.
        const { x, y } = m.project([lng, lat]), { clientWidth: w, clientHeight: h } = m.getContainer()
        if (x < 24 || y < 44 || x > w - 70 || y > h - 40) m.easeTo({ center: [lng, lat], duration: duracion(400) })
      } else actual.current.alTocar?.({ lat: e.lngLat.lat, lng: e.lngLat.lng })
    })
    m.on('mousemove', (e) => { if (actual.current.lugares.length) m.getCanvas().style.cursor = lugarEn(e.point) ? 'pointer' : '' })
    mapa.current = m
    const listado = vivas.current
    return () => {
      listado.forEach((v) => cancelAnimationFrame(v.cuadro ?? 0))
      listado.clear()
      mapa.current = null
      m.remove()
    }
  }, [])

  const primera = useRef(true)
  useEffect(() => {
    if (primera.current) { primera.current = false; return }
    // Un tema fijo, como el de la entrada, no es una preferencia de la persona.
    if (!tema) localStorage.setItem(CLAVE_NOCHE, noche ? '1' : '0')
    mapa.current?.setStyle(crearEstilo(noche, rutasGeoJson(actual.current.rutas), circulosGeoJson(actual.current.circulos), lugaresGeoJson(actual.current.lugares)))
  }, [noche])

  useEffect(() => {
    const m = mapa.current
    if (!m || !lugares.length) return
    const poner = () => { (m.getSource('lugares') as GeoJSONSource | undefined)?.setData(lugaresGeoJson(lugares)) }
    if (m.getSource('lugares')) poner()
    else { m.once('styledata', poner); return () => { m.off('styledata', poner) } }
  }, [lugares])

  const firmaRutas = JSON.stringify(rutas)
  const firmaCirculos = JSON.stringify(circulos)
  useEffect(() => {
    const m = mapa.current
    if (!m) return
    const poner = () => {
      (m.getSource('rutas') as GeoJSONSource | undefined)?.setData(rutasGeoJson(actual.current.rutas));
      (m.getSource('circulos') as GeoJSONSource | undefined)?.setData(circulosGeoJson(actual.current.circulos))
    }
    if (m.getSource('rutas')) poner()
    else { m.once('styledata', poner); return () => { m.off('styledata', poner) } }
  }, [firmaRutas, firmaCirculos])

  // ------------------------------------------------------------ Marcadores
  const firmaMarcas = JSON.stringify([marcas, yo])
  useEffect(() => {
    const m = mapa.current
    if (!m) return
    const agrupables = marcas.filter((x) => x.tipo === 'movil' && x.id !== elegido && x.id !== seguible)
    const nodos: Nodo[] = marcas.filter((x) => !agrupables.includes(x))
    if (yo) nodos.push(yo)
    const indice = new Supercluster<{ id: string }>({ radius: 46, maxZoom: 15, minPoints: 3 })
    indice.load(agrupables.map((x) => ({ type: 'Feature', properties: { id: x.id }, geometry: { type: 'Point', coordinates: [x.lng, x.lat] } })))
    for (const f of indice.getClusters([-180, -85, 180, 85], Math.floor(m.getZoom()))) {
      const p = f.properties
      if ('cluster' in p && p.cluster) nodos.push({ id: `grupo-${p.cluster_id}`, tipo: 'grupo', lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], numero: p.point_count as number, texto: `${p.point_count} móviles en esta zona. Acercar` })
      else nodos.push(agrupables.find((x) => x.id === (p as { id: string }).id)!)
    }

    const lista = vivas.current
    const presentes = new Set(nodos.map((n) => n.id))
    lista.forEach((v, id) => { if (!presentes.has(id)) { cancelAnimationFrame(v.cuadro ?? 0); v.marcador.remove(); lista.delete(id) } })
    for (const n of nodos) {
      const firma = JSON.stringify([n.tipo, n.estado, n.rumbo, n.rotulo, n.texto, n.numero, n.siguiente, n.colores, n.tarea, n.completada, n.id === elegido, navegacion])
      let v = lista.get(n.id)
      if (!v) {
        const boton = document.createElement('button')
        boton.type = 'button'
        boton.className = 'marcador'
        const id = n.id
        if (!actual.current.alElegir && n.tipo !== 'grupo') { boton.tabIndex = -1; boton.style.cursor = 'default' }
        boton.addEventListener('click', (e) => {
          e.stopPropagation()
          if (id.startsWith('grupo-')) { const x = lista.get(id)!; m.easeTo({ center: [x.en.lng, x.en.lat], zoom: m.getZoom() + 2, duration: duracion(400) }) }
          else actual.current.alElegir?.(id)
        })
        v = { boton, firma: '', en: { lat: n.lat, lng: n.lng }, marcador: new Marker({ element: boton, anchor: n.tipo === 'entrega' ? 'bottom' : 'center' }).setLngLat([n.lng, n.lat]).addTo(m) }
        lista.set(n.id, v)
      }
      if (v.firma !== firma) { pintar(v.boton, n, n.id === elegido, navegacion); v.firma = firma }
      if (v.en.lat !== n.lat || v.en.lng !== n.lng) mover(v, n)
      v.capturada = n.capturada
    }
    // Desliza entre dos posiciones recibidas y se detiene ahí: no proyecta hacia adelante.
    function mover(v: Viva, n: Nodo) {
      cancelAnimationFrame(v.cuadro ?? 0)
      const desde = v.marcador.getLngLat()
      const a = { lat: desde.lat, lng: desde.lng }
      v.en = { lat: n.lat, lng: n.lng }
      const lapso = Math.min(4000, Math.max(600, ((n.capturada ?? 0) - (v.capturada ?? 0)) * 0.6))
      if (n.tipo !== 'movil' || !duracion(1) || distanciaKm(a, n) > 3) { v.marcador.setLngLat([n.lng, n.lat]); return }
      const inicio = performance.now()
      const paso = (ahora: number) => {
        const t = Math.min(1, (ahora - inicio) / lapso)
        const s = t * t * (3 - 2 * t)
        v.marcador.setLngLat([a.lng + (n.lng - a.lng) * s, a.lat + (n.lat - a.lat) * s])
        if (t < 1) v.cuadro = requestAnimationFrame(paso)
      }
      v.cuadro = requestAnimationFrame(paso)
    }
  }, [firmaMarcas, elegido, vista, seguible, navegacion])

  const claveEncuadre = encuadre ?? marcas.map((m) => m.id).join()
  const hecho = useRef(false)
  useEffect(() => { movido.current = false; setSeguir(false); encuadrar(hecho.current ? 600 : 0); hecho.current = true }, [claveEncuadre, margen.top, margen.bottom, margen.right, encuadrar])
  // El recorrido llega después que los marcadores: se vuelve a encuadrar una vez, si la persona no movió el mapa.
  const trazados = rutas.map((r) => r.id.replace(/-(hecha|alt\d+)$/, '')).filter((x, i, a) => a.indexOf(x) === i).join()
  useEffect(() => { if (trazados && !movido.current && !seguir) encuadrar(300) }, [trazados])

  useEffect(() => {
    if (!foco) return
    movido.current = true
    mapa.current?.easeTo({ center: [foco.lng, foco.lat], zoom: foco.zoom ?? mapa.current.getZoom(), duration: duracion(700) })
  }, [foco])

  const seguido = marcas.find((m) => m.id === seguible)
  useEffect(() => {
    if (seguir && seguido) mapa.current?.easeTo({ center: [seguido.lng, seguido.lat], zoom: Math.max(15, mapa.current.getZoom()), padding: { bottom: margen.bottom ?? 0, top: 0, left: 0, right: 0 }, duration: duracion(800) })
  }, [seguir, seguido?.lat, seguido?.lng])

  useEffect(() => {
    if (!completa) return
    const salir = (e: KeyboardEvent) => e.key === 'Escape' && setCompleta(false)
    addEventListener('keydown', salir)
    return () => removeEventListener('keydown', salir)
  }, [completa])
  useEffect(() => { if (aviso) { const t = setTimeout(() => setAviso(''), 5000); return () => clearTimeout(t) } }, [aviso])

  function ubicarme() {
    navigator.geolocation?.getCurrentPosition(
      ({ coords: c }) => {
        setYo({ id: 'yo', tipo: 'yo', lat: c.latitude, lng: c.longitude, texto: `Tu ubicación, precisión de ${Math.round(c.accuracy)} metros` })
        mapa.current?.easeTo({ center: [c.longitude, c.latitude], zoom: 15, duration: duracion(700) })
      },
      (e) => setAviso(e.code === e.PERMISSION_DENIED ? 'Sin permiso de ubicación. Actívalo en el navegador.' : 'No se pudo obtener tu ubicación.'),
      { enableHighAccuracy: true, timeout: 10_000 },
    )
  }

  const control = (Icono: LucideIcon, texto: string, accion: () => void, activo?: boolean) => (
    <button key={texto} type="button" title={texto} aria-label={texto} aria-pressed={activo} onClick={accion}
      className={`grid size-11 place-items-center transition-colors first:rounded-t-md last:rounded-b-md lg:size-10 ${activo ? 'bg-azul text-white' : 'bg-white text-tinta hover:bg-azul-claro'}`}>
      <Icono size={18} strokeWidth={2} />
    </button>
  )
  const grupo = 'flex flex-col divide-y divide-borde rounded-md shadow-flota'
  return (
    <div className={completa ? 'fixed inset-0 z-50 bg-fondo' : `relative isolate overflow-hidden ${className}`}>
      <div ref={nodo} className="absolute! inset-0" />
      {estado === 'cargando' && <div className="pointer-events-none absolute inset-0 grid place-items-center text-sm font-medium text-suave" style={{ paddingBottom: margen.bottom }} role="status">Cargando el mapa…</div>}
      {(estado === 'sin_teselas' || estado === 'sin_mapa' || aviso) && (
        <p role="status" className="absolute left-1/2 top-3 z-10 w-max max-w-[calc(100%-8rem)] -translate-x-1/2 rounded-md bg-white px-3 py-2 text-sm font-medium shadow-flota">
          {aviso || (estado === 'sin_mapa' ? 'Este navegador no puede mostrar el mapa.' : 'No se pudo cargar la cartografía. Revisa tu conexión.')}
        </p>
      )}
      {estado !== 'sin_mapa' && !sinControles && (
        <div className="absolute right-3 top-3 z-10 flex flex-col gap-2">
          {!navegacion && <div className={grupo}>
            {control(completa ? Minimize2 : Maximize2, completa ? 'Salir de pantalla completa' : 'Pantalla completa', () => { setCompleta(!completa); setTimeout(() => mapa.current?.resize(), 0) })}
            {!tema && control(noche ? Sun : Moon, noche ? 'Mapa de día' : 'Mapa nocturno', () => setNoche(!noche))}
          </div>}
          <div className={grupo}>
            {marcas.length > 0 && control(Scan, navegacion ? 'Ajustar al recorrido' : 'Mostrar todo', () => { setSeguir(false); encuadrar() })}
            {seguido ? control(Crosshair, seguir ? 'Dejar de seguir' : 'Centrar ubicación', () => setSeguir(!seguir), seguir) : control(LocateFixed, alUbicar ? 'Actualizar ubicación' : 'Ir a mi ubicación', alUbicar ?? ubicarme)}
            {navegacion && !tema && control(noche ? Sun : Moon, noche ? 'Mapa de día' : 'Mapa nocturno', () => setNoche(!noche))}
          </div>
          {!navegacion && <div className={`${grupo} max-lg:hidden`}>
            {control(Plus, 'Acercar', () => mapa.current?.zoomIn({ duration: duracion(250) }))}
            {control(Minus, 'Alejar', () => mapa.current?.zoomOut({ duration: duracion(250) }))}
          </div>}
        </div>
      )}
    </div>
  )
}
