import { beforeEach, describe, expect, it } from 'vitest'
import { RADIO_SECTOR_KM, desvioKm, distanciaKm, paradas, porSitio, sector, serviciosOfertables } from '../src/dominio/consultas'
import { ordenar, type Escala } from '../src/dominio/recorrido'
import { PUNTOS } from '../src/dominio/semilla'
import { Escenario, T0 } from './ayudas'

let e: Escenario
beforeEach(() => { e = new Escenario(); estar(PUNTOS.norte) })
const estar = (p: { lat: number; lng: number } | undefined) => { e.db.moviles.find((m) => m.id === 'm-012')!.ubicacion = p && { lat: p.lat, lng: p.lng, precision: 10, capturada: T0, recibida: T0, simulada: false } }
const orden = (primera?: string) => paradas(e.db, 'm-012', primera).map((p) => p.id)
/** Tres servicios: uno ya recogido hacia el norte, otro sale de donde termina el tercero. */
function tres() {
  const a = e.recogido({ entrega: PUNTOS.norte }), b = e.aceptado({ recogida: PUNTOS.occidente, entrega: PUNTOS.bolivar }), c = e.aceptado({ recogida: PUNTOS.centro, entrega: PUNTOS.occidente })
  e.asignar(b); e.asignar(c)
  return { a, b, c }
}

describe('orden de las paradas', () => {
  it('no pasa dos veces por el mismo sitio y junta lo que se hace allí', () => {
    const { a, b, c } = tres()
    expect(orden()).toEqual([`${a}-e`, `${c}-r`, `${c}-e`, `${b}-r`, `${b}-e`])
    expect(porSitio(paradas(e.db, 'm-012')).map((s) => s.length)).toEqual([1, 1, 2, 1])
  })
  it('respeta la parada que la persona pone primero, pero nunca entrega sin recoger', () => {
    const { b } = tres()
    expect(orden(`${b}-r`)[0]).toBe(`${b}-r`)
    expect(orden(`${b}-e`)).toEqual(orden())
  })
  it('sin ubicación también ordena, y sin servicios no hay paradas', () => {
    expect(orden()).toEqual([])
    const { b } = tres(); estar(undefined)
    expect(orden()).toHaveLength(5)
    expect(orden().indexOf(`${b}-r`)).toBeLessThan(orden().indexOf(`${b}-e`))
  })
  it('recoge antes de entregar con cualquier cantidad de paradas', () => {
    let x = 7
    const azar = () => (x = (x * 48271) % 2147483647) / 2147483647
    for (let n = 1; n <= 10; n++) {
      const escalas = Array.from({ length: n }, (_, i): Escala[] => [{ id: `${i}-r`, lat: 2.43 + azar() / 20, lng: -76.62 + azar() / 20 }, { id: `${i}-e`, lat: 2.43 + azar() / 20, lng: -76.62 + azar() / 20, despuesDe: `${i}-r` }]).flat()
      const { ids } = ordenar(escalas, PUNTOS.centro)
      expect(new Set(ids).size).toBe(n * 2)
      for (let i = 0; i < n; i++) expect(ids.indexOf(`${i}-r`)).toBeLessThan(ids.indexOf(`${i}-e`))
    }
  })
})

describe('solicitud antes de asignarse', () => {
  const movil = () => e.db.usuarios.find((u) => u.id === 'm-012')!
  it('el sector contiene la entrega sin coincidir con ella', () => {
    for (const p of Object.values(PUNTOS)) expect(distanciaKm(p, sector(p))).toBeLessThan(RADIO_SECTOR_KM)
    e.aceptado({ entrega: PUNTOS.sur })
    const { destino } = serviciosOfertables(e.db, movil(), e.ahora)[0]
    expect([destino.lat, destino.lng]).not.toEqual([PUNTOS.sur.lat, PUNTOS.sur.lng])
  })
  it('dice cuánto suma a lo que ya lleva', () => {
    e.aceptado({ recogida: PUNTOS.centro, entrega: PUNTOS.bolivar })
    const s = serviciosOfertables(e.db, movil(), e.ahora)[0]
    expect(desvioKm(e.db, 'm-012', s)).toBeNull()
    e.recogido({ entrega: PUNTOS.centro })
    const extra = desvioKm(e.db, 'm-012', s)!
    expect(extra).toBeGreaterThan(0)
    expect(extra).toBeLessThan(3)
    estar(undefined)
    expect(desvioKm(e.db, 'm-012', s)).toBeNull()
  })
  it('avisa a quien se ofreció y no quedó, y no a quien sí', () => {
    const id = e.aceptado()
    e.hacer('m-023', 'ofertar', { domicilioId: id }); e.hacer('m-012', 'ofertar', { domicilioId: id })
    e.asignar(id)
    const para = (m: string) => e.db.notificaciones.filter((n) => n.para === m).at(-1)!.texto
    expect(para('m-023')).toMatch(/quedó con otro móvil/)
    expect(para('m-012')).toMatch(/Te asignaron/)
    expect(e.db.ofertas).toHaveLength(0)
  })
  it('avisa cuando el servicio cambia de precio o se cancela', () => {
    const id = e.aceptado()
    e.hacer('m-023', 'ofertar', { domicilioId: id })
    e.hacer('c-despacho', 'cotizar', { domicilioId: id, importe: 9000 })
    expect(e.db.notificaciones.filter((n) => n.para === 'm-023').at(-1)!.texto).toMatch(/ya no está disponible/)
  })
})
