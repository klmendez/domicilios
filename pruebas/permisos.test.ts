import { beforeEach, describe, expect, it } from 'vitest'
import { domiciliosVisibles, historialMovil, serviciosOfertables, vistaPublica } from '../src/dominio/consultas'
import { Escenario, FOTO, efectivo } from './ayudas'

let e: Escenario
beforeEach(() => { e = new Escenario() })
const usuario = (id: string) => e.db.usuarios.find((u) => u.id === id)!

describe('acceso cruzado', () => {
  it('un emprendimiento no ve ni opera domicilios ajenos', () => {
    const id = e.pedir()
    e.hacer('c-despacho', 'cotizar', { domicilioId: id, importe: 7000 })
    expect(domiciliosVisibles(e.db, usuario('e-moda'))).toEqual([])
    expect(() => e.hacer('e-moda', 'responderCotizacion', { domicilioId: id, version: 1, acepta: true })).toThrow(/no existe/)
    expect(() => e.hacer('e-moda', 'cancelar', { domicilioId: id, motivo: 'x', importe: 0 })).toThrow(/no existe/)
    expect(() => e.pedir({ emprendimientoId: 'e-moda' })).toThrow(/permiso/)
  })
  it('el móvil solo ve un resumen antes de la asignación y pierde acceso al terminar', () => {
    const id = e.aceptado()
    const m = usuario('m-012')
    expect(domiciliosVisibles(e.db, m)).toEqual([])
    const resumen = JSON.stringify(serviciosOfertables(e.db, m))
    expect(resumen).toContain('DOM-')
    for (const privado of ['Ana', '0000000', e.dom(id).entrega.direccion]) expect(resumen).not.toContain(privado)
    e.asignar(id)
    expect(domiciliosVisibles(e.db, m)).toHaveLength(1)
    expect(domiciliosVisibles(e.db, usuario('m-023'))).toEqual([])
    e.hacer('m-012', 'recoger', { domicilioId: id })
    e.entregar(id, [efectivo(57000)])
    expect(domiciliosVisibles(e.db, m)).toEqual([])
    expect(JSON.stringify(historialMovil(e.db, 'm-012'))).not.toContain('Ana')
  })
  it('un móvil no opera el servicio de otro', () => {
    const id = e.recogido()
    expect(() => e.hacer('m-023', 'entregar', { domicilioId: id, recaudos: [], prueba: FOTO, nota: 'x' })).toThrow(/no está asignado/)
  })
  it('una cuenta pendiente o suspendida no opera', () => {
    e.hacer('c-admin', 'cambiarEstadoCuenta', { usuarioId: 'e-postres', estado: 'suspendida', motivo: 'Prueba' })
    expect(() => e.pedir()).toThrow(/no está aprobada/)
    expect(domiciliosVisibles(e.db, usuario('e-postres'))).toEqual([])
  })
})

describe('subroles de la central', () => {
  it('despacho no maneja dinero y caja no asigna', () => {
    const id = e.aceptado()
    expect(() => e.hacer('c-despacho', 'registrarAjuste', { contraparte: 'movil', contraparteId: 'm-012', importe: 100, motivo: 'x' })).toThrow(/permiso/)
    expect(() => e.hacer('c-caja', 'asignar', { domicilioId: id, movilId: 'm-012', asignacionPrevia: null, motivo: '' })).toThrow(/permiso/)
  })
  it('nadie eleva sus propios permisos', () => {
    expect(() => e.hacer('c-caja', 'cambiarSubrol', { usuarioId: 'c-caja', subrol: 'administracion' })).toThrow(/permiso/)
    expect(() => e.hacer('c-admin', 'cambiarSubrol', { usuarioId: 'c-admin', subrol: 'administracion' })).toThrow(/propios/)
  })
  it('el emprendimiento no verifica recaudos del servicio', () => {
    const id = e.recogido()
    e.entregar(id, [{ medio: 'nequi', importe: 57000, receptor: 'emprendimiento', referencia: 'N1' }])
    expect(() => e.hacer('e-postres', 'revisarPago', { pagoId: e.db.pagos[0].id, verificar: true })).toThrow(/central/)
  })
})

describe('enlace público', () => {
  it('entrega datos mínimos y ubicación solo en camino', () => {
    const id = e.aceptado()
    const token = e.dom(id).seguimiento!.token
    e.asignar(id)
    expect(vistaPublica(e.db, token, e.ahora)?.ubicacion).toBeNull()
    e.hacer('m-012', 'recoger', { domicilioId: id })
    const v = vistaPublica(e.db, token, e.ahora)!
    expect(v.ubicacion).not.toBeNull()
    expect(v.saldo).toBe(57000)
    expect(JSON.stringify(v)).not.toContain('0000000')
    e.entregar(id, [efectivo(57000)])
    expect(vistaPublica(e.db, token, e.ahora)?.ubicacion).toBeNull()
  })
  it('no muestra nada si el enlace es inválido, revocado o vencido', () => {
    const id = e.aceptado()
    const token = e.dom(id).seguimiento!.token
    expect(vistaPublica(e.db, 'otro', e.ahora)).toBeNull()
    expect(vistaPublica(e.db, token, e.ahora + 49 * 3_600_000)).toBeNull()
    e.hacer('e-postres', 'revocarEnlace', { domicilioId: id })
    expect(vistaPublica(e.db, token, e.ahora)).toBeNull()
    expect(() => e.hacer(null, 'confirmarRecepcion', { token })).toThrow(/no es válido/)
    e.hacer('e-postres', 'renovarEnlace', { domicilioId: id })
    expect(e.dom(id).seguimiento!.token).not.toBe(token)
  })
})
