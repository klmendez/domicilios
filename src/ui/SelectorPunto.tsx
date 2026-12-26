import { Building2, CircleAlert, CircleCheck, LoaderCircle, LocateFixed, MapPin, MapPinned, Plus, Route, type LucideIcon } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { abrirEnlaceMapa, conServidor } from '../datos/servidor'
import { distanciaKm } from '../dominio/consultas'
import { ErrorDominio } from '../dominio/motor'
import type { Punto } from '../dominio/tipos'
import { cargarCiudad, escribir, interpretar, normal, type Ciudad, type Sugerencia } from '../mapa/direcciones'
import { buscarEnlace, enlaceCorto, esDeGoogle, leerCoordenadas, leerEnlace } from '../mapa/enlaces'
import type { Circulo } from '../mapa/estilo'
import { Mapa } from '../mapa/Mapa'
import { Boton, CONTROL, Campo, Lista, Opciones } from './base'

export type PuntoParcial = { direccion: string; lat: number | null; lng: number | null }
export const PUNTO_VACIO: PuntoParcial = { direccion: '', lat: null, lng: null }
export const puntoCompleto = (p: PuntoParcial): p is Punto => p.lat !== null && p.lng !== null && !!p.direccion.trim()

interface Props {
  etiqueta: string; tipo: 'recogida' | 'entrega'; valor: PuntoParcial; alCambiar: (p: PuntoParcial) => void; circulos?: Circulo[]
  /** El mapa ocupa el alto que sobre en la pantalla. */
  flexible?: boolean
  /** Marcador fijo en el centro: se mueve el mapa, no el marcador. */
  central?: boolean
  /** Botón junto al estado, por ejemplo para abrir el mapa completo. */
  junto?: ReactNode
}

export function SelectorPunto({ guardadas = [], ...p }: Props & { guardadas?: { id: string; etiqueta: string; direccion: string; lat: number; lng: number }[] }) {
  const { valor, alCambiar, etiqueta } = p
  const elegida = guardadas.find((g) => valor.lat !== null && g.lat === valor.lat && g.lng === valor.lng && g.direccion === valor.direccion)
  const elegir = (id: string) => { const g = guardadas.find((x) => x.id === id); alCambiar(g ? { direccion: g.direccion, lat: g.lat, lng: g.lng } : PUNTO_VACIO) }
  return (
    <div className={`min-w-0 gap-3 ${p.flexible ? 'flex grow flex-col *:shrink-0' : 'grid'}`}>
      {guardadas.length > 0 && (p.flexible && guardadas.length > 2
        ? <Lista etiqueta={etiqueta} valor={elegida?.id ?? ''} alCambiar={elegir} opciones={[...guardadas.map((g): [string, string] => [g.id, `${g.etiqueta} · ${g.direccion}`]), ['', 'Otra dirección']]} />
        : <Opciones etiqueta={etiqueta} valor={elegida?.id ?? ''} alCambiar={elegir}
            opciones={[...guardadas.map((g) => ({ v: g.id, t: g.etiqueta, detalle: g.direccion, icono: MapPin })), { v: '', t: 'Otra dirección', icono: Plus }]} />
      )}
      {!elegida && <Editor {...p} rotulo={guardadas.length ? 'Dirección' : etiqueta} />}
    </div>
  )
}

/** De dónde salió el punto. Lo marcado a mano nunca se mueve solo. */
type Origen = 'mano' | 'direccion' | 'lugar' | 'enlace' | 'gps'
const ICONOS: Record<Sugerencia['clase'], LucideIcon> = { direccion: MapPin, via: Route, lugar: Building2, barrio: MapPinned }
const completa = (texto: string) => { const d = interpretar(texto); return d?.cruce ? escribir(d) : null }

function Editor({ etiqueta, rotulo, tipo, valor, alCambiar, circulos, flexible, central, junto }: Props & { rotulo: string }) {
  const id = useId()
  const [ciudad, setCiudad] = useState<Ciudad | null>(null)
  const [lista, setLista] = useState<Sugerencia[]>([])
  const [abierta, setAbierta] = useState(false)
  const [activa, setActiva] = useState(-1)
  const [leyendo, setLeyendo] = useState(false)
  const [error, setError] = useState('')
  const [pista, setPista] = useState('')
  const [foco, setFoco] = useState<{ lat: number; lng: number; zoom?: number } | undefined>(central && valor.lat !== null ? { lat: valor.lat, lng: valor.lng!, zoom: 16.5 } : undefined)
  const [origen, setOrigen] = useState<Origen>('mano')
  /** Texto con el que se obtuvo el punto: si cambia de verdad, el punto deja de valer. */
  const base = useRef(valor.lat === null ? '' : valor.direccion)
  /** Texto que puso la aplicación; vacío si lo escribió la persona. */
  const puesto = useRef('')
  const entrada = useRef<HTMLInputElement>(null)
  const ultimo = useRef(valor)
  ultimo.current = valor
  const turno = useRef(0)
  const espera = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => {
    let vivo = true
    cargarCiudad().then((c) => vivo && setCiudad(c)).catch(() => { /* sin datos de la ciudad, el punto se marca en el mapa */ })
    return () => { vivo = false; turno.current++; clearTimeout(espera.current) }
  }, [])

  function fijar(p: { lat: number; lng: number }, direccion: string, de: Origen, mover = true) {
    base.current = direccion
    puesto.current = de === 'direccion' || direccion === ultimo.current.direccion ? puesto.current : direccion
    ultimo.current = { direccion, lat: p.lat, lng: p.lng }
    alCambiar(ultimo.current)
    setOrigen(de)
    setError('')
    setPista('')
    if (mover) setFoco({ lat: p.lat, lng: p.lng, zoom: 16.5 })
  }
  const cerrar = () => { setAbierta(false); setActiva(-1) }

  function buscar(texto: string, c: Ciudad) {
    const r = c.buscar(texto)
    setLista(r)
    setActiva(-1)
    const unica = r.length === 1 && r[0].segura
    // Una sola coincidencia exacta se marca sin preguntar. Lo dudoso o repetido lo elige la persona.
    if (unica && ultimo.current.lat === null) fijar(r[0], texto, 'direccion')
    // Si la persona ya pasó a otra cosa, la lista no se abre encima.
    setAbierta(r.length > 0 && !unica && document.activeElement === entrada.current)
  }
  // Lo escrito antes de que cargaran los datos también se busca.
  useEffect(() => {
    const { lat, direccion } = ultimo.current
    if (!ciudad || lat !== null || !direccion) return
    if (buscarEnlace(direccion)) return escrito(direccion)
    buscar(direccion, ciudad)
    if (ultimo.current.lat === null && document.activeElement !== entrada.current) setPista('Toca la dirección para elegir el sitio, o marca el mapa')
  }, [ciudad])

  function escrito(texto: string) {
    const mio = ++turno.current
    clearTimeout(espera.current)
    setError('')
    setPista('')
    setLeyendo(false)
    const enlace = buscarEnlace(texto), coordenadas = leerCoordenadas(texto)
    if (enlace || coordenadas) {
      cerrar()
      ultimo.current = { direccion: texto, lat: null, lng: null }
      alCambiar(ultimo.current)
      void (coordenadas ? cargarCiudad().catch(() => null).then((c) => { if (mio === turno.current) fijar(coordenadas, c?.describir(coordenadas.lat, coordenadas.lng) ?? '', 'enlace') }) : abrir(enlace!, mio))
      return
    }
    const v = ultimo.current
    const clave = completa(texto)
    const sigue = v.lat !== null && (origen === 'mano' || origen === 'gps' || (clave ? clave === completa(base.current) : !!base.current && normal(texto).includes(normal(base.current))))
    ultimo.current = sigue ? { ...v, direccion: texto } : { direccion: texto, lat: null, lng: null }
    alCambiar(ultimo.current)
    if (!texto.trim()) { setLista([]); cerrar(); return }
    espera.current = setTimeout(() => { if (ciudad) buscar(texto, ciudad) }, 180)
  }

  async function abrir(enlace: string, mio: number) {
    if (!esDeGoogle(enlace)) return setError('Ese enlace no es de Google Maps.')
    let largo = enlace
    const corto = enlaceCorto(enlace)
    if (corto) {
      if (!conServidor) return setError('En la demostración no se pueden abrir enlaces cortos. Ábrelo y pega la dirección larga que aparece en el navegador.')
      setLeyendo(true)
      try { largo = await abrirEnlaceMapa(corto) } catch (e) {
        if (mio === turno.current) setError(e instanceof ErrorDominio ? e.message : 'No se pudo leer ese enlace. Marca el punto en el mapa.')
        return
      } finally { if (mio === turno.current) setLeyendo(false) }
      if (mio !== turno.current) return
    }
    const p = leerEnlace(largo)
    const ciudad = await cargarCiudad().catch(() => null)
    if (mio !== turno.current) return
    if (p?.lat !== undefined && p.lng !== undefined) {
      const cruce = ciudad?.describir(p.lat, p.lng) ?? ''
      const nombre = p.nombre ?? ''
      return fijar({ lat: p.lat, lng: p.lng }, nombre && cruce && !interpretar(nombre) ? `${nombre}, ${cruce}` : nombre || cruce, 'enlace')
    }
    if (!p?.nombre) return setError('Ese enlace no trae ningún lugar. Marca el punto en el mapa.')
    // Trae solo el nombre: se busca aquí, y la persona confirma cuál es.
    const nombre = p.nombre
    const partes = [nombre, ...nombre.split(',')].map((t) => t.trim()).filter(Boolean)
    const r = partes.map((t) => ciudad?.buscar(t).filter((s) => s.clase !== 'via') ?? []).find((x) => x.length) ?? []
    ultimo.current = { direccion: nombre, lat: null, lng: null }
    alCambiar(ultimo.current)
    setLista(r)
    setAbierta(r.length > 0)
    setPista(r.length ? 'El enlace trae el nombre, pero no el punto. Elige cuál es.' : 'El enlace trae el nombre, pero no el punto. Toca el mapa para marcarlo.')
  }

  function elegir(s: Sugerencia) {
    clearTimeout(espera.current)
    cerrar()
    if (s.clase === 'direccion') {
      const resto = interpretar(ultimo.current.direccion)?.resto
      return fijar(s, s.titulo + (resto ? `, ${resto}` : ''), 'direccion')
    }
    if (s.clase === 'lugar') return fijar(s, [s.titulo, ciudad?.describir(s.lat, s.lng)].filter(Boolean).join(', '), 'lugar')
    // Una vía o un barrio no son un punto: se muestran y la persona marca el sitio exacto.
    base.current = ''
    ultimo.current = { direccion: s.titulo, lat: null, lng: null }
    alCambiar(ultimo.current)
    setFoco({ lat: s.lat, lng: s.lng, zoom: 15.5 })
    setPista(s.clase === 'barrio' ? 'Este es el barrio. Toca el mapa en el sitio exacto.' : 'Esta es la vía. Completa el número o toca el mapa en el sitio exacto.')
  }

  function tocado(p: { lat: number; lng: number; lugar?: string }) {
    clearTimeout(espera.current)
    cerrar()
    const cruce = ciudad?.describir(p.lat, p.lng) ?? ''
    const { direccion } = ultimo.current
    // Lo que escribió la persona se respeta; lo que puso la aplicación se actualiza.
    const propia = direccion.trim() && !buscarEnlace(direccion) && direccion !== puesto.current
    const conservar = propia && (!p.lugar || completa(direccion))
    fijar(p, conservar ? direccion : [p.lugar, cruce].filter(Boolean).join(', '), 'mano', false)
  }

  function tecla(e: KeyboardEvent) {
    if (e.key === 'Escape' && abierta) { e.preventDefault(); e.stopPropagation(); cerrar() }
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && lista.length) {
      e.preventDefault()
      setAbierta(true)
      setActiva((i) => e.key === 'ArrowDown' ? (i + 1) % lista.length : (i <= 0 ? lista.length : i) - 1)
    } else if (e.key === 'Enter' && abierta) { e.preventDefault(); elegir(lista[Math.max(0, activa)]) }
  }
  useEffect(() => { if (activa >= 0) document.getElementById(`${id}-${activa}`)?.scrollIntoView({ block: 'nearest' }) }, [activa])

  // La dirección escrita y el punto puesto a mano pueden no hablar del mismo sitio.
  const aMano = valor.lat !== null && (origen === 'mano' || origen === 'gps')
  const escrita = useMemo(() => (ciudad && aMano && completa(valor.direccion) ? ciudad.buscar(valor.direccion) : []), [ciudad, aMano, valor.direccion])
  const lejos = escrita.length === 1 && escrita[0].segura && distanciaKm(escrita[0], { lat: valor.lat!, lng: valor.lng! }) > 0.5 ? escrita[0] : null

  const estado = pista || (valor.lat === null ? (central ? 'Mueve el mapa hasta el sitio' : 'Toca el mapa para marcar el punto')
    : origen === 'direccion' ? 'Punto aproximado. Toca el mapa si no es ahí' : origen === 'enlace' ? 'Punto tomado de Google Maps' : 'Punto marcado')
  const firme = valor.lat !== null && origen !== 'direccion'
  return (
    <div className={`gap-3 ${flexible ? 'flex grow flex-col *:shrink-0' : 'grid'}`}>
      <Campo etiqueta={rotulo} error={error || undefined} ayuda={leyendo ? 'Abriendo el enlace…' : 'Dirección, lugar o enlace de Google Maps.'}>
        {(campo, a) => (
          <div className="relative" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) cerrar() }}>
            <input {...a} ref={entrada} id={campo} required value={valor.direccion} onChange={(e) => escrito(e.target.value)} onKeyDown={tecla} onFocus={(e) => { if (buscarEnlace(e.target.value)) e.target.select(); else if (valor.lat === null && lista.length) setAbierta(true) }}
              placeholder="Calle 5 # 6-20" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="search" className={`${CONTROL} pr-11!`}
              role="combobox" aria-expanded={abierta} aria-controls={`${id}-lista`} aria-autocomplete="list" aria-activedescendant={activa >= 0 ? `${id}-${activa}` : undefined} />
            {leyendo && <LoaderCircle size={18} aria-hidden className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-azul" />}
            {abierta && (
              <ul id={`${id}-lista`} role="listbox" aria-label="Resultados" className="absolute inset-x-0 top-full z-30 mt-1 max-h-72 animate-sube overflow-y-auto overscroll-contain rounded-md bg-white py-1 shadow-flota ring-1 ring-borde">
                {lista.map((s, i) => {
                  const Icono = ICONOS[s.clase]
                  return (
                    // `mousedown` se cancela para que el campo no pierda el foco antes del toque.
                    <li key={s.id} id={`${id}-${i}`} role="option" aria-selected={i === activa} onMouseDown={(e) => e.preventDefault()} onClick={() => elegir(s)}
                      className={`flex min-h-11 cursor-pointer items-center gap-3 px-3 py-1.5 ${i === activa ? 'bg-azul-claro' : 'hover:bg-fondo'}`}>
                      <Icono size={18} strokeWidth={1.9} aria-hidden className="shrink-0 text-azul" />
                      <span className="min-w-0"><span className="block truncate text-sm font-medium">{s.titulo}</span><span className="block truncate text-xs text-suave">{s.detalle}</span></span>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        )}
      </Campo>
      <div className={flexible ? 'flex grow flex-col' : ''}>
        <div className="mb-1.5 flex min-h-11 items-center justify-between gap-2 lg:min-h-9">
          <p role="status" className={`flex min-w-0 items-center gap-1.5 text-sm font-medium ${firme ? 'text-verde-texto' : valor.lat !== null ? 'text-ambar-texto' : ''}`}>
            {valor.lat !== null && (firme ? <CircleCheck size={16} className="shrink-0" aria-hidden /> : <CircleAlert size={16} className="shrink-0" aria-hidden />)}{estado}
          </p>
          <div className="-mr-2 flex shrink-0">{junto}
          {'geolocation' in navigator && (
            <Boton variante="texto" icono={LocateFixed} className="shrink-0 px-2!" aria-label="Usar mi ubicación" title="Usar mi ubicación" onClick={() => new Promise<void>((listo) => navigator.geolocation.getCurrentPosition(
              (g) => { const p = { lat: g.coords.latitude, lng: g.coords.longitude }; fijar(p, ultimo.current.direccion.trim() || (ciudad?.describir(p.lat, p.lng) ?? ''), 'gps'); listo() },
              () => { setError('No se pudo obtener tu ubicación. Marca el punto en el mapa.'); listo() }, { enableHighAccuracy: true, timeout: 10_000 }))}>
              <span className={junto ? 'max-lg:hidden' : ''}>Mi ubicación</span>
            </Boton>
          )}</div>
        </div>
        <div className={flexible ? 'relative min-h-28 grow' : 'relative h-72'}>
          <Mapa className="absolute! inset-0 rounded-md ring-1 ring-borde" incrustado={!flexible} sinControles={flexible && !central} etiqueta={`Mapa: ${etiqueta.toLowerCase()}`} circulos={circulos} encuadre="fijo" foco={foco} lugares={ciudad?.lugares}
            marcas={central || valor.lat === null ? [] : [{ id: 'punto', lat: valor.lat, lng: valor.lng!, texto: etiqueta, tipo }]}
            alCentrar={central ? tocado : undefined} alTocar={(p) => { tocado(p); if (central) setFoco({ lat: p.lat, lng: p.lng }) }} />
          {central && <span aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-full text-azul drop-shadow-lg"><MapPin size={44} strokeWidth={1.6} fill="#ff8a1f" stroke="#fff" /></span>}
        </div>
        {lejos && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md bg-ambar-claro py-1 pl-3 pr-1 text-sm text-ambar-texto">
            <p className="py-1.5">La dirección escrita queda lejos del punto marcado.</p>
            <Boton variante="texto" onClick={() => fijar(lejos, valor.direccion, 'direccion')}>Mover el punto</Boton>
          </div>
        )}
      </div>
    </div>
  )
}
