import { describe, expect, it } from 'vitest'
import { paradas } from '../src/dominio/consultas'
import { avanzar, partirRuta, rumbo, type Coordenada } from '../src/mapa/geometria'
import { lineas, marcaMovil } from '../src/mapa/tipos'
import { Escenario } from './ayudas'

const ruta: Coordenada[] = [[-76.61, 2.44], [-76.6, 2.44], [-76.6, 2.45]]

describe('recorrido', () => {
  it('se divide en la posición recibida sin perder la ruta', () => {
    const p = partirRuta(ruta, { lat: 2.4401, lng: -76.605 })!
    expect(p.recorrida[0]).toEqual(ruta[0])
    expect(p.restante.at(-1)).toEqual(ruta[2])
    expect(p.restante[0][0]).toBeCloseTo(-76.605, 4)
    expect(p.recorrida.at(-1)).toEqual(p.restante[0])
  })
  it('no marca avance si el móvil está lejos de la ruta', () => {
    expect(partirRuta(ruta, { lat: 2.48, lng: -76.55 })).toBeNull()
  })
  it('sin respuesta del servicio no dibuja ninguna línea', () => {
    expect(lineas('x', 'sin')).toEqual([])
    expect(lineas('x', 'cargando')).toEqual([])
  })
  it('avanza por la vía y termina en el destino', () => {
    const p = avanzar(ruta, 0.5)
    expect(p.punto.lat).toBeCloseTo(2.44, 5)
    expect(p.rumbo).toBeCloseTo(90, 0)
    expect(avanzar(ruta, 99).punto).toEqual({ lat: 2.45, lng: -76.6 })
  })
  it('calcula el rumbo desde el norte', () => {
    expect(rumbo({ lat: 0, lng: 0 }, { lat: 1, lng: 0 })).toBeCloseTo(0)
    expect(rumbo({ lat: 0, lng: 0 }, { lat: 0, lng: -1 })).toBeCloseTo(270)
  })
})

describe('marcadores', () => {
  it('distingue disponible, en servicio, desactualizado y desconectado', () => {
    const e = new Escenario()
    const estado = (mas = 0) => marcaMovil(e.db, e.db.moviles[0], e.ahora + mas)?.estado
    expect(estado()).toBe('disponible')
    expect(estado(5 * 60_000)).toBe('desactualizado')
    const id = e.aceptado()
    e.asignar(id)
    expect(estado()).toBe('servicio')
    e.hacer('c-despacho', 'cancelar', { domicilioId: id, motivo: 'x', importe: 0 })
    e.hacer('m-012', 'cambiarDisponibilidad', { disponible: false })
    expect(estado()).toBe('desconectado')
  })
})

describe('orden de paradas', () => {
  it('junta las entregas de un mismo sitio y respeta la elección del móvil', () => {
    const e = new Escenario()
    const a = e.aceptado()
    e.asignar(a)
    const b = e.recogido()
    const lista = (p?: string) => paradas(e.db, 'm-012', p).map((x) => `${x.domicilio.id === a ? 'a' : 'b'}-${x.tipo}`)
    expect(lista()[0]).toBe('a-recogida')
    expect(lista().slice(1).sort()).toEqual(['a-entrega', 'b-entrega'])
    expect(lista(`${b}-e`)).toEqual(['b-entrega', 'a-recogida', 'a-entrega'])
    e.hacer('m-012', 'reportarNovedad', { domicilioId: b, motivo: 'otro', detalle: 'x' })
    expect(lista()).toEqual(['a-recogida', 'a-entrega'])
  })
})
