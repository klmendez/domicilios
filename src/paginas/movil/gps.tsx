// Ubicación del móvil: real con watchPosition mientras la app está visible, o un recorrido
// simulado para la demo que siempre se guarda marcado como simulado.
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { paradas, paradasPendientes, serviciosActivos, tieneAcceso, ubicacionVigente, type Parada } from '../../dominio/consultas'
import { despachar } from '../../datos/almacen'
import { useCuenta } from '../../datos/sesion'
import { avanzar, type Coordenada } from '../../mapa/geometria'
import { pedirRecorrido } from '../../mapa/rutas'

export type ModoGps = 'apagado' | 'real' | 'simulado'
const INTERVALO = 12_000
const INTERVALO_SIMULADO = 5_000
const PASO_KM = 0.07
/** Unos 9 km/h: por encima, la persona va en marcha. */
const EN_MARCHA = 2.5

interface Gps { modo: ModoGps; setModo: (m: ModoGps) => void; actualizar: () => void; error: string; permitido: boolean; enMarcha: boolean
  /** Paradas en el orden de trabajo. */
  lista: Parada[]
  /** Atiende primero la parada con ese id. */
  setPrimero: (id: string) => void }
const Contexto = createContext<Gps>(null!)
export const useGps = () => useContext(Contexto)

export function ProveedorGps({ children }: { children: ReactNode }) {
  const { db, usuario, enLinea, ahora } = useCuenta()
  const [fuente, setFuente] = useState<'real' | 'simulado'>('real')
  const [intento, setIntento] = useState(0)
  const [error, setError] = useState('')
  const [enMarcha, setEnMarcha] = useState(false)
  const [primero, setPrimero] = useState<string | null>(null)
  const m = db.moviles.find((x) => x.id === usuario.id)!
  // RO06: solo se comparte disponible o en servicio. Sin la cuota de hoy no está disponible.
  const permitido = (m.disponible && tieneAcceso(db, m.id, ahora)) || serviciosActivos(db, usuario.id).length > 0
  const modo: ModoGps = permitido ? fuente : 'apagado'
  const setModo = (m: ModoGps) => { setFuente(m === 'simulado' ? 'simulado' : 'real'); setIntento((i) => i + 1) }
  const actualizar = () => setIntento((i) => i + 1)
  // El orden se calcula al cambiar las paradas, no con cada posición: la próxima no debe saltar mientras se va hacia ella.
  const pendientes = paradasPendientes(db, usuario.id)
  const firma = `${pendientes.map((p) => p.id + p.tipo).join()}|${primero}|${ubicacionVigente(m.ubicacion, ahora)}`
  const orden = useRef({ firma: '', ids: [] as string[] })
  if (orden.current.firma !== firma) orden.current = { firma, ids: paradas(db, usuario.id, primero, ahora).map((p) => p.id) }
  const lista = orden.current.ids.map((id) => pendientes.find((p) => p.id === id)!)
  const estado = useRef({ m, enLinea, parada: lista[0] as Parada | undefined })
  estado.current = { m, enLinea, parada: lista[0] }

  useEffect(() => {
    setEnMarcha(false)
    setError('')
    if (modo === 'apagado' || !permitido) return
    let vigente = true
    const enviar = (p: { lat: number; lng: number; precision: number; rumbo?: number; capturada: number }) => {
      if (vigente && estado.current.enLinea) void despachar(usuario.id, 'enviarUbicacion', { ...p, simulada: modo === 'simulado' }).catch(() => {})
    }
    if (modo === 'simulado') {
      // Sigue la vía calculada hacia la próxima parada. Sin recorrido, se queda en su sitio.
      let viaje: { parada: string; via: Coordenada[] | null; km: number } | null = null
      const mover = async () => {
        const { m, parada } = estado.current
        const de = m.ubicacion ?? { lat: 2.4419, lng: -76.6063 }
        if (parada && viaje?.parada !== parada.id) {
          viaje = { parada: parada.id, via: null, km: 0 }
          const r = await pedirRecorrido([{ lat: de.lat, lng: de.lng }, parada.punto])
          if (viaje?.parada === parada.id) { if (r) viaje.via = r.puntos; else viaje = null }
        }
        if (parada && viaje?.via) {
          viaje.km += PASO_KM
          const { punto, rumbo } = avanzar(viaje.via, viaje.km)
          enviar({ ...punto, rumbo, precision: 15, capturada: Date.now() })
        } else enviar({ lat: de.lat, lng: de.lng, precision: 15, capturada: Date.now() })
      }
      void mover()
      const i = setInterval(() => void mover(), INTERVALO_SIMULADO)
      return () => { vigente = false; clearInterval(i) }
    }
    if (!('geolocation' in navigator)) { setError('Este dispositivo no ofrece ubicación.'); return }
    let ultimo = 0
    let espera: ReturnType<typeof setTimeout> | undefined
    let ultimaCaptura = 0
    let permisoDenegado = false
    const recibir = ({ coords: c, timestamp }: GeolocationPosition) => {
        if (!vigente || timestamp <= ultimaCaptura) return
        ultimaCaptura = timestamp
        permisoDenegado = false
        setError('')
        const marcha = (c.speed ?? 0) > EN_MARCHA
        setEnMarcha(marcha)
        const mandar = () => {
          ultimo = Date.now()
          enviar({ lat: c.latitude, lng: c.longitude, precision: Math.round(c.accuracy), rumbo: marcha && c.heading !== null && !Number.isNaN(c.heading) ? c.heading : undefined, capturada: timestamp })
        }
        // Entre envíos se guarda la más reciente: si se detiene, su última posición también llega.
        clearTimeout(espera)
        const falta = INTERVALO - (Date.now() - ultimo)
        if (falta <= 0) mandar()
        else espera = setTimeout(mandar, falta)
    }
    const fallar = (e: GeolocationPositionError) => {
      if (!vigente) return
      permisoDenegado = e.code === e.PERMISSION_DENIED
      setError(permisoDenegado ? 'Sin permiso de ubicación. Actívalo en los ajustes del navegador y vuelve a intentarlo.' : 'No se pudo obtener la ubicación. Revisa el GPS.')
    }
    const opciones = { enableHighAccuracy: true, maximumAge: 5000, timeout: 20_000 }
    const w = navigator.geolocation.watchPosition(recibir, fallar, opciones)
    const i = setInterval(() => { if (!permisoDenegado && Date.now() - ultimaCaptura >= INTERVALO) navigator.geolocation.getCurrentPosition(recibir, fallar, opciones) }, INTERVALO)
    return () => { vigente = false; clearInterval(i); clearTimeout(espera); navigator.geolocation.clearWatch(w) }
  }, [modo, permitido, usuario.id, intento])

  return <Contexto.Provider value={{ modo, setModo, actualizar, error, permitido, enMarcha, lista, setPrimero }}>{children}</Contexto.Provider>
}
