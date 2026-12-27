import { beforeEach, describe, expect, it } from 'vitest'
import { agrupar, asignacionVigente, cuposUsados, paradas, porSitio, saldoContraparte, saldoDestinatario, serviciosOfertables, vistaPublica } from '../src/dominio/consultas'
import { PUNTOS } from '../src/dominio/semilla'
import type { Comandos, EntregaEntrada } from '../src/dominio/tipos'
import { Escenario, FOTO, efectivo } from './ayudas'

let e: Escenario
beforeEach(() => { e = new Escenario() })
const otra = (nombre: string, entrega: EntregaEntrada['entrega'], x: Partial<EntregaEntrada> = {}): EntregaEntrada =>
  ({ referencia: '', producto: 'Galletas', valorProducto: 0, destinatario: { nombre, telefono: '0000001' }, entrega, indicaciones: '', quienPaga: 'destinatario', ...x })
const envio = () => { e.pedir({ valorProducto: 0, otras: [otra('Beto', PUNTOS.norte, { quienPaga: 'emprendimiento' }), otra('Caro', PUNTOS.occidente, { valorProducto: 30000 })] }); return e.db.domicilios.slice(-3).map((d) => d.id) }
const cotizar = (ids: string[], valores = [4000, 5000, 6000]) => e.hacer('c-despacho', 'cotizar', { domicilioId: ids[0], importe: valores[0], otras: ids.slice(1).map((domicilioId, i) => ({ domicilioId, importe: valores[i + 1] })) })
const aceptar = (ids: string[], quien = 'e-postres') => e.hacer(quien, 'responderCotizacion', { domicilioId: ids[0], version: 1, acepta: true, otras: ids.slice(1).map((domicilioId) => ({ domicilioId, version: 1 })) })
const estados = (ids: string[]) => ids.map((id) => e.dom(id).estado)
const movil = () => e.db.usuarios.find((u) => u.id === 'm-012')!

describe('un envío con varias entregas', () => {
  it('se cotiza por entrega, sin cobrar la recogida, y se responde entero', () => {
    const ids = envio()
    expect(new Set(ids.map((id) => e.dom(id).envioId)).size).toBe(1)
    expect(agrupar(e.db.domicilios).map((d) => d.id)).toEqual([ids[0]])
    expect(() => e.hacer('c-despacho', 'cotizar', { domicilioId: ids[0], importe: 4000 })).toThrow('Cotiza juntas las 3 entregas')
    cotizar(ids)
    expect(e.db.notificaciones.at(-1)!.texto).toContain('con 3 entregas cotizado en $15.000')
    expect(() => e.hacer('e-postres', 'responderCotizacion', { domicilioId: ids[1], version: 1, acepta: true })).toThrow('Responde juntas')
    aceptar(ids)
    // Cada quien paga lo suyo.
    expect(ids.map((id) => saldoDestinatario(e.db, id))).toEqual([4000, 0, 36000])
  })
  it('es una sola oferta, un solo cupo y una sola recogida', () => {
    const ids = envio(); cotizar(ids); aceptar(ids)
    const [s, ...mas] = serviciosOfertables(e.db, movil())
    expect([mas.length, s.tarifa, s.destinos.length]).toEqual([0, 15000, 3])
    e.hacer('m-012', 'ofertar', { domicilioId: ids[0] })
    e.hacer('m-023', 'ofertar', { domicilioId: ids[0] })
    e.asignar(ids[1])
    expect(ids.map((id) => asignacionVigente(e.db, id)?.movilId)).toEqual(['m-012', 'm-012', 'm-012'])
    expect(cuposUsados(e.db, 'm-012')).toBe(1)
    expect(e.db.notificaciones.filter((n) => n.para === 'm-023' && n.texto.includes('quedó con otro'))).toHaveLength(1)
    const p = porSitio(paradas(e.db, 'm-012'))
    expect(p.flat().filter((x) => x.tipo === 'recogida')).toHaveLength(1)
    expect(p[0][0].paquetes).toHaveLength(3)
    expect(p.flat()).toHaveLength(4)
    e.hacer('m-012', 'recoger', { domicilioId: ids[2] })
    expect(estados(ids)).toEqual(['recogido', 'recogido', 'recogido'])
  })
  it('si una entrega falla o se cancela, las demás siguen', () => {
    const ids = envio(); cotizar(ids); aceptar(ids)
    e.hacer('m-023', 'ofertar', { domicilioId: ids[0] })
    e.hacer('e-postres', 'cancelar', { domicilioId: ids[0], motivo: 'Ya no', importe: 0 })
    expect(serviciosOfertables(e.db, movil())[0]).toMatchObject({ id: ids[1], tarifa: 11000 })
    expect(e.db.ofertas.map((o) => o.domicilioId)).toEqual([ids[1], ids[2]])
    e.asignar(ids[1]); e.hacer('m-012', 'recoger', { domicilioId: ids[1] })
    e.hacer('m-012', 'reportarNovedad', { domicilioId: ids[1], motivo: 'cliente_ausente', detalle: 'No abre' })
    expect(() => e.asignar(ids[2], 'm-023', 'Pinchazo')).toThrow('Resuelve primero la novedad')
    e.entregar(ids[2], [efectivo(36000)])
    expect(estados(ids)).toEqual(['cancelado', 'novedad', 'entregado'])
    expect(cuposUsados(e.db, 'm-012')).toBe(1)
  })
  it('admite hasta 5 entregas', () => {
    const cuatro = Array.from({ length: 4 }, (_, i) => otra(`P${i}`, PUNTOS.sur))
    e.pedir({ otras: cuatro })
    expect(() => e.pedir({ otras: [...cuatro, otra('P5', PUNTOS.sur)] })).toThrow('hasta 5 entregas')
  })
})

describe('invitados', () => {
  let i: string
  beforeEach(() => { i = e.hacer(null, 'registrarInvitado', { nombre: 'Rosa', telefono: '0000020', punto: PUNTOS.sur }) })
  const pedir = (x: Partial<Comandos['crearDomicilio']> = {}) => e.pedir({ valorProducto: 0, recogida: PUNTOS.sur, ...x }, i)
  const hastaAsignar = (id: string) => { cotizar([id], [7000]); aceptar([id], i); e.asignar(id) }

  it('permite al invitado autorizar la primera tarifa o desactivar la autorización antes de cotizar', () => {
    const id = pedir({ aceptarPrimeraCotizacion: true, quienPaga: 'mixto' })
    cotizar([id], [7001])
    expect(e.dom(id).estado).toBe('aceptado')
    expect(saldoDestinatario(e.db, id)).toBe(3501)
    expect(e.dom(id).cotizaciones[0].respuesta?.actorId).toBe(i)
    e.hacer('m-012', 'ofertar', { domicilioId: id })
    const otro = pedir({ aceptarPrimeraCotizacion: true })
    e.hacer(i, 'preferenciaCotizacion', { domicilioId: otro, activar: false })
    cotizar([otro])
    expect(e.dom(otro).estado).toBe('cotizado')
  })
  it('paga al domiciliario al recoger y no queda debiendo', () => {
    const id = pedir({ quienPaga: 'emprendimiento' }); hastaAsignar(id)
    expect(() => e.hacer('m-012', 'recoger', { domicilioId: id })).toThrow('Cobra $7.000')
    e.hacer('m-012', 'recoger', { domicilioId: id, cobro: { medio: 'efectivo', referencia: '' } })
    e.entregar(id, [])
    expect([saldoContraparte(e.db, 'emprendimiento', i), saldoContraparte(e.db, 'movil', 'm-012')]).toEqual([0, 7000])
  })
  it('si paga por transferencia, cuenta cuando caja la verifica', () => {
    const id = pedir({ quienPaga: 'emprendimiento' }); hastaAsignar(id)
    expect(() => e.hacer('m-012', 'recoger', { domicilioId: id, cobro: { medio: 'nequi', referencia: '' } })).toThrow('referencia')
    e.hacer('m-012', 'recoger', { domicilioId: id, cobro: { medio: 'nequi', referencia: 'N1' } })
    e.entregar(id, [])
    expect(saldoContraparte(e.db, 'emprendimiento', i)).toBe(7000)
    e.hacer('c-caja', 'revisarPago', { pagoId: e.db.pagos[0].id, verificar: true })
    expect([saldoContraparte(e.db, 'emprendimiento', i), saldoContraparte(e.db, 'movil', 'm-012')]).toEqual([0, 0])
  })
  it('no paga dos veces si el servicio cambia de móvil', () => {
    const id = pedir({ quienPaga: 'emprendimiento' }); hastaAsignar(id)
    e.hacer('m-012', 'recoger', { domicilioId: id, cobro: { medio: 'efectivo', referencia: '' } })
    e.asignar(id, 'm-023', 'Pinchazo'); e.hacer('m-023', 'recoger', { domicilioId: id })
    expect(e.db.pagos).toHaveLength(1)
  })
  it('en una compra el móvil adelanta el dinero y lo recupera al entregar', () => {
    const id = pedir({ tipo: 'compra', valorProducto: 30000, recogida: PUNTOS.centro, entrega: PUNTOS.sur }); hastaAsignar(id)
    expect(saldoDestinatario(e.db, id)).toBe(7000)
    expect(() => e.hacer('m-012', 'recoger', { domicilioId: id, compra: 30001 })).toThrow('supera los $30.000')
    e.hacer('m-012', 'recoger', { domicilioId: id, compra: 26500 })
    expect([saldoDestinatario(e.db, id), saldoContraparte(e.db, 'movil', 'm-012')]).toEqual([33500, -26500])
    e.entregar(id, [efectivo(33500)])
    // Le queda a la central solo el domicilio; a Rosa nadie le debe nada.
    expect([saldoContraparte(e.db, 'movil', 'm-012'), saldoContraparte(e.db, 'emprendimiento', i)]).toEqual([7000, 0])
  })
  it('su casa no se muestra antes de asignar, la tienda sí', () => {
    const a = pedir(); cotizar([a], [7000]); aceptar([a], i)
    const b = pedir({ tipo: 'compra', valorProducto: 30000, recogida: PUNTOS.centro, entrega: PUNTOS.sur }); cotizar([b], [7000]); aceptar([b], i)
    const [x, y] = serviciosOfertables(e.db, movil())
    expect([x.negocio, x.recogida.direccion, x.compra]).toEqual(['Invitado', 'Sector Sur', undefined])
    expect(x.recogida.lat).not.toBe(PUNTOS.sur.lat)
    expect([y.recogida.direccion, y.compra]).toEqual([PUNTOS.centro.direccion, 30000])
    expect(vistaPublica(e.db, e.dom(a).seguimiento!.token, e.ahora)).not.toBeNull()
  })
  it('tiene un límite de pedidos y sus servicios especiales no los pide un negocio', () => {
    for (let k = 0; k < 3; k++) pedir()
    expect(() => pedir()).toThrow('3 pedidos en curso')
    expect(() => e.pedir({ tipo: 'vuelta', valorProducto: 0 })).toThrow('solo para invitados')
  })
  it('entrega con prueba como cualquier otro', () => {
    const id = pedir({ tipo: 'vuelta' }); hastaAsignar(id)
    e.hacer('m-012', 'recoger', { domicilioId: id }); e.hacer('m-012', 'entregar', { domicilioId: id, recaudos: [efectivo(7000)], prueba: FOTO, nota: '' })
    expect(e.dom(id).estado).toBe('entregado')
  })
})
