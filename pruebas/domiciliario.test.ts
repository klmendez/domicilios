import { beforeEach, describe, expect, it } from 'vitest'
import { asignacionVigente, categoriaSolicitud, clientesFrecuentes, paradas, rangoTarifas, saldoContraparte, saldoDestinatario, serviciosOfertables, tarifa, vistaPublica, zonaDe } from '../src/dominio/consultas'
import { PUNTOS } from '../src/dominio/semilla'
import type { Comandos } from '../src/dominio/tipos'
import { Escenario, efectivo } from './ayudas'

let e: Escenario
beforeEach(() => { e = new Escenario() })
const pedir = (x: Partial<Comandos['pedirMovil']> = {}, quien = 'e-postres') => e.hacer(quien, 'pedirMovil', { recogida: PUNTOS.centro, producto: '', quienPaga: 'destinatario', ...x })
const anotar = (domicilioId: string, x: Partial<Comandos['completarEntrega']> = {}, quien = 'm-012') =>
  e.hacer(quien, 'completarEntrega', { domicilioId, destinatario: { nombre: 'Ana', telefono: '0000000' }, entrega: PUNTOS.norte, indicaciones: '', valorProducto: 0, ...x })
const movil = () => e.db.usuarios.find((u) => u.id === 'm-012')!

describe('un negocio pide solo el domiciliario', () => {
  it('se ofrece enseguida, sin destino ni precio, y la central asigna', () => {
    const id = pedir()
    expect(e.dom(id)).toMatchObject({ estado: 'aceptado', destino: 'pendiente', producto: 'Paquete' })
    expect(categoriaSolicitud(e.dom(id), e.ahora)).toBe('por-asignar')
    expect(serviciosOfertables(e.db, movil())[0]).toMatchObject({ id, sinDestino: true, tarifa: 0, negocio: expect.any(String), destino: { zona: 'Por definir' } })
    expect(e.db.notificaciones.some((n) => n.para === 'm-012' && n.texto.startsWith('Nuevo servicio disponible'))).toBe(true)
    expect(() => e.hacer('c-despacho', 'cotizar', { domicilioId: id, importe: 5000 })).toThrow('aún no tiene destino')
    e.hacer('m-012', 'ofertar', { domicilioId: id })
    e.asignar(id)
    expect(asignacionVigente(e.db, id)?.movilId).toBe('m-012')
    // Mientras no se sepa a dónde va, solo hay una parada.
    expect(paradas(e.db, 'm-012').map((p) => p.tipo)).toEqual(['recogida'])
    expect(clientesFrecuentes(e.db, 'e-postres')).toEqual([])
  })
  it('el domiciliario anota la entrega: el precio sale de la zona y el negocio se entera', () => {
    const id = pedir(); e.asignar(id)
    expect(() => e.hacer('m-012', 'recoger', { domicilioId: id })).toThrow('Anota primero a dónde va')
    anotar(id, { valorProducto: 30000 })
    const zona = zonaDe(e.db, PUNTOS.norte)!
    expect(tarifa(e.dom(id))).toBe(zona.tarifa)
    expect(saldoDestinatario(e.db, id)).toBe(30000 + zona.tarifa)
    expect(e.db.notificaciones.filter((n) => n.para === 'e-postres').at(-1)!.texto).toContain('$30.000 por el producto')
    expect(vistaPublica(e.db, e.dom(id).seguimiento!.token, e.ahora)?.entrega.direccion).toBe(PUNTOS.norte.direccion)
    expect(paradas(e.db, 'm-012').map((p) => p.tipo)).toEqual(['recogida', 'entrega'])
    e.hacer('m-012', 'recoger', { domicilioId: id })
    e.entregar(id, [efectivo(30000 + zona.tarifa)])
    expect(saldoContraparte(e.db, 'emprendimiento', 'e-postres')).toBe(-30000)
    expect(saldoContraparte(e.db, 'movil', 'm-012')).toBe(30000 + zona.tarifa)
  })
  it('puede corregirla antes de recoger, sin cobrar dos veces', () => {
    const id = pedir({ quienPaga: 'emprendimiento' }); e.asignar(id)
    anotar(id, { valorProducto: 30000 }); anotar(id, { valorProducto: 20000, entrega: PUNTOS.sur })
    expect(saldoDestinatario(e.db, id)).toBe(20000)
    expect(e.dom(id).cotizaciones).toHaveLength(2)
    e.hacer('m-012', 'recoger', { domicilioId: id })
    expect(() => anotar(id)).toThrow('cambió de estado')
  })
  it('solo la anota quien lo lleva, y nunca en un pedido que ya traía su destino', () => {
    const id = pedir(); e.asignar(id)
    expect(() => anotar(id, {}, 'm-023')).toThrow('ya no está asignado a ti')
    expect(() => anotar(id, {}, 'e-postres')).toThrow('no tiene permiso')
    expect(() => anotar(id, { entrega: { direccion: 'Bogotá', lat: 4.6, lng: -74 } })).toThrow('fuera de la zona')
    const otro = e.aceptado(); e.asignar(otro)
    expect(() => anotar(otro)).toThrow('la indicó quien lo pidió')
  })
  it('es solo para negocios registrados', () => {
    const i = e.hacer(null, 'registrarInvitado', { nombre: 'Rosa', telefono: '0000020', punto: PUNTOS.sur })
    expect(() => pedir({}, i)).toThrow('Solo un negocio registrado')
    expect(() => pedir({}, 'c-despacho')).toThrow('no tiene permiso')
  })
  it('se puede cancelar antes de que lo asignen', () => {
    const id = pedir()
    e.hacer('e-postres', 'cancelar', { domicilioId: id, motivo: 'Ya no', importe: 0 })
    expect(e.dom(id).estado).toBe('cancelado')
  })
  it('dice entre cuánto puede costar', () => {
    const r = rangoTarifas(e.db)!
    expect(r.desde).toBeGreaterThan(0); expect(r.hasta).toBeGreaterThanOrEqual(r.desde)
  })
})
