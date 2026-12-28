import { beforeEach, describe, expect, it } from 'vitest'
import { cercania, serviciosCercanos, serviciosOfertables } from '../src/dominio/consultas'
import { PUNTOS } from '../src/dominio/semilla'
import { tramo } from '../src/ui/formato'
import { Escenario, T0 } from './ayudas'

let e: Escenario
beforeEach(() => { e = new Escenario() })
const movil = () => e.db.usuarios.find((u) => u.id === 'm-012')!
const estar = (p: { lat: number; lng: number } | undefined) => { e.db.moviles.find((m) => m.id === 'm-012')!.ubicacion = p && { lat: p.lat, lng: p.lng, precision: 10, capturada: T0, recibida: T0, simulada: false } }

describe('a cuánto queda un servicio disponible', () => {
  it('mide desde la ubicación del móvil hasta la recogida y pone primero lo más cercano', () => {
    const lejos = e.aceptado({ recogida: PUNTOS.bolivar, entrega: PUNTOS.centro })
    const cerca = e.aceptado({ recogida: PUNTOS.centro })
    estar(PUNTOS.centro)
    const lista = serviciosCercanos(e.db, movil(), e.ahora)
    expect(lista.map((s) => s.id)).toEqual([cerca, lejos])
    expect(lista[0].aRecogidaKm).toBe(0)
    expect(lista[1].aRecogidaKm).toBeGreaterThan(0.5)
  })
  it('sin ubicación no inventa una distancia', () => {
    e.aceptado(); estar(undefined)
    expect(serviciosOfertables(e.db, movil(), e.ahora)[0].aRecogidaKm).toBeNull()
  })
  it('muestra el negocio y solo el sector de la entrega antes de asignar', () => {
    e.aceptado(); estar(PUNTOS.bolivar)
    const [s] = serviciosOfertables(e.db, movil(), e.ahora)
    expect(Object.keys(s).sort()).toEqual(['aRecogidaKm', 'cobra', 'codigo', 'destino', 'destinos', 'distanciaKm', 'id', 'negocio', 'ofertado', 'recogida', 'tarifa', 'zona'])
    expect(s.destinos).toEqual([s.destino])
    expect(Object.keys(s.destino).sort()).toEqual(['lat', 'lng', 'zona'])
    expect(JSON.stringify(s)).not.toMatch(/Carrera 6 # 13N-08|Ana|0000000/)
    expect(s.aRecogidaKm! * 10).toBeCloseTo(Math.round(s.aRecogidaKm! * 10), 9)
  })
  it('estima la vía más larga que la línea recta y nunca menos de un minuto', () => {
    for (const recta of [0.1, 0.5, 1, 2.5, 6]) expect(cercania(recta).km).toBeGreaterThan(recta)
    expect(cercania(0.1).minutos).toBe(1)
    expect(tramo(0.04)).toBe('menos de 100 m')
    expect(tramo(2)).toBe('2,7 km · unos 6 min')
  })
})
