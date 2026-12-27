import { beforeEach, describe, expect, it } from 'vitest'
import { asignacionVigente, categoriaSolicitud, cotizacionActual, estadoMovil, serviciosActivos, solicitudPorAtender } from '../src/dominio/consultas'
import { crearSemilla } from '../src/dominio/semilla'
import { presentacionSolicitud } from '../src/ui/formato'
import { Escenario, FOTO, T0, efectivo } from './ayudas'

let e: Escenario
beforeEach(() => { e = new Escenario() })

describe('categorías operativas de solicitudes', () => {
  it('distingue lo pendiente de despacho de una respuesta vigente y reclasifica al vencer', () => {
    const id = e.pedir()
    expect(categoriaSolicitud(e.dom(id), e.ahora)).toBe('por-cotizar')
    expect(presentacionSolicitud(e.dom(id), e.ahora)).toMatchObject({ texto: 'Nueva solicitud', tono: 'azul' })
    expect(solicitudPorAtender(e.dom(id), e.ahora)).toBe(true)
    e.hacer('c-despacho', 'cotizar', { domicilioId: id, importe: 7000 })
    const vence = cotizacionActual(e.dom(id))!.vence
    expect(categoriaSolicitud(e.dom(id), vence)).toBe('esperando-respuesta')
    expect(presentacionSolicitud(e.dom(id), vence)).toMatchObject({ texto: 'Esperando al negocio', tono: 'morado' })
    expect(solicitudPorAtender(e.dom(id), vence)).toBe(false)
    e.ahora = vence + 1
    expect(categoriaSolicitud(e.dom(id), e.ahora)).toBe('por-cotizar')
    expect(presentacionSolicitud(e.dom(id), e.ahora)).toMatchObject({ texto: 'Cotización vencida', tono: 'azul' })
    expect(solicitudPorAtender(e.dom(id), e.ahora)).toBe(true)
    e.hacer('c-despacho', 'cotizar', { domicilioId: id, importe: 8000 })
    e.hacer('e-postres', 'responderCotizacion', { domicilioId: id, version: 2, acepta: false })
    expect(categoriaSolicitud(e.dom(id), e.ahora)).toBe('por-cotizar')
    expect(presentacionSolicitud(e.dom(id), e.ahora)).toMatchObject({ texto: 'Cotización rechazada', tono: 'azul' })
  })

  it('mueve la solicitud aceptada a asignación, la novedad a su categoría y excluye el servicio resuelto', () => {
    const id = e.aceptado()
    expect(categoriaSolicitud(e.dom(id), e.ahora)).toBe('por-asignar')
    expect(presentacionSolicitud(e.dom(id), e.ahora)).toMatchObject({ texto: 'Por asignar', tono: 'naranja' })
    e.asignar(id)
    expect(categoriaSolicitud(e.dom(id), e.ahora)).toBeNull()
    e.hacer('m-012', 'reportarNovedad', { domicilioId: id, motivo: 'direccion_errada', detalle: 'No existe' })
    expect(categoriaSolicitud(e.dom(id), e.ahora)).toBe('novedades')
    expect(presentacionSolicitud(e.dom(id), e.ahora)).toMatchObject({ texto: 'Con novedad', tono: 'rojo' })
    expect(solicitudPorAtender(e.dom(id), e.ahora)).toBe(true)
    e.hacer('c-despacho', 'resolverNovedad', { domicilioId: id, decision: 'reintentar', importe: 0, nota: '' })
    expect(categoriaSolicitud(e.dom(id), e.ahora)).toBeNull()
    expect(solicitudPorAtender(e.dom(id), e.ahora)).toBe(false)
  })
})

describe('cotización', () => {
  it('no permite asignar sin cotización aceptada', () => {
    const id = e.pedir()
    expect(() => e.asignar(id)).toThrow(/cambió de estado/)
    e.hacer('c-despacho', 'cotizar', { domicilioId: id, importe: 7000 })
    expect(() => e.asignar(id)).toThrow(/cambió de estado/)
  })
  it('rechaza una cotización vencida y permite recotizar', () => {
    const id = e.pedir()
    e.hacer('c-despacho', 'cotizar', { domicilioId: id, importe: 7000 })
    e.ahora += 31 * 60_000
    const aceptar = (version: number) => e.hacer('e-postres', 'responderCotizacion', { domicilioId: id, version, acepta: true })
    expect(() => aceptar(1)).toThrow(/venció/)
    e.hacer('c-despacho', 'cotizar', { domicilioId: id, importe: 8000 })
    expect(() => aceptar(1)).toThrow(/cambió/)
    aceptar(2)
    expect(e.dom(id).estado).toBe('aceptado')
  })
  it('cambiar el precio tras la aceptación exige aceptarlo de nuevo y no duplica cargos', () => {
    const id = e.aceptado()
    e.hacer('c-despacho', 'cotizar', { domicilioId: id, importe: 9000 })
    expect(e.dom(id).estado).toBe('cotizado')
    e.hacer('e-postres', 'responderCotizacion', { domicilioId: id, version: 2, acepta: true })
    const vigentes = e.db.cargos.filter((c) => c.concepto === 'domicilio' && !c.anulado)
    expect(vigentes.map((c) => c.importe)).toEqual([9000])
  })
  it('rechaza puntos fuera de cobertura', () => {
    expect(() => e.pedir({ entrega: { direccion: 'Lejos', lat: 4.6, lng: -74.08 } })).toThrow(/cobertura/)
  })
})

describe('asignación', () => {
  it('admite tres servicios simultáneos y bloquea el cuarto', () => {
    const ids = [1, 2, 3, 4].map(() => e.aceptado())
    ids.slice(0, 3).forEach((id) => e.asignar(id))
    expect(serviciosActivos(e.db, 'm-012')).toHaveLength(3)
    expect(() => e.asignar(ids[3])).toThrow(/límite/)
  })
  it('si dos operadores asignan a la vez, solo gana el primero', () => {
    const domicilioId = e.aceptado()
    const orden = (movilId: string) => e.hacer('c-despacho', 'asignar', { domicilioId, movilId, asignacionPrevia: null, motivo: '' })
    orden('m-012')
    expect(() => orden('m-023')).toThrow(/Otra persona/)
    expect(e.db.asignaciones.filter((a) => !a.cerrada)).toHaveLength(1)
  })
  it('reasignar exige motivo, cierra la anterior y quita el acceso', () => {
    const id = e.recogido()
    expect(() => e.asignar(id, 'm-023')).toThrow(/motivo/)
    e.asignar(id, 'm-023', 'Pinchazo')
    expect(asignacionVigente(e.db, id)?.movilId).toBe('m-023')
    expect(e.dom(id).estado).toBe('asignado')
    expect(() => e.hacer('m-012', 'recoger', { domicilioId: id })).toThrow(/ya no está asignado/)
  })
  it('bloquea a un móvil con el SOAT vencido', () => {
    expect(() => e.hacer('m-031', 'cambiarDisponibilidad', { disponible: true })).toThrow(/soat vencido/)
  })
  it('una oferta no crea asignación', () => {
    const id = e.aceptado()
    e.hacer('m-023', 'ofertar', { domicilioId: id })
    expect(asignacionVigente(e.db, id)).toBeUndefined()
    expect(e.dom(id).estado).toBe('aceptado')
  })
})

describe('entrega y novedades', () => {
  it('un reintento con el mismo id no duplica la entrega', () => {
    const id = e.recogido()
    e.entregar(id, [efectivo(57000)], '', 'entrega-1')
    const antes = e.db
    e.entregar(id, [efectivo(57000)], '', 'entrega-1')
    expect(e.db).toBe(antes)
    expect(e.db.pagos).toHaveLength(1)
  })
  it('un comando fallido no deja cambios parciales', () => {
    const id = e.recogido()
    const antes = structuredClone(e.db)
    expect(() => e.entregar(id, [efectivo(30000), efectivo(30000)])).toThrow(/supera/)
    expect(e.db).toEqual(antes)
  })
  it('valida el código de entrega', () => {
    const id = e.recogido({ valorProducto: 0, quienPaga: 'emprendimiento' })
    const con = (valor: string) => e.hacer('m-012', 'entregar', { domicilioId: id, recaudos: [], prueba: { tipo: 'codigo', valor }, nota: '' })
    expect(() => con('xxxx')).toThrow(/código/)
    con(e.dom(id).codigoEntrega)
    expect(e.dom(id).estado).toBe('entregado')
  })
  it('la devolución exige autorización y evidencia', () => {
    const id = e.recogido()
    e.hacer('m-012', 'reportarNovedad', { domicilioId: id, motivo: 'cliente_ausente', detalle: 'No abre' })
    expect(() => e.hacer('m-012', 'confirmarDevolucion', { domicilioId: id, prueba: FOTO })).toThrow(/devolución en curso/)
    expect(() => e.hacer('c-despacho', 'resolverNovedad', { domicilioId: id, decision: 'cancelar', importe: 0, nota: 'x' })).toThrow(/recogido/)
    e.hacer('c-despacho', 'resolverNovedad', { domicilioId: id, decision: 'devolver', importe: 10000, nota: 'Retornar' })
    expect(() => e.hacer('m-012', 'confirmarDevolucion', { domicilioId: id, prueba: { tipo: 'foto', valor: '' } })).toThrow(/prueba/)
    e.hacer('m-012', 'confirmarDevolucion', { domicilioId: id, prueba: FOTO })
    expect(e.dom(id).estado).toBe('devuelto')
  })
  it('un nuevo intento vuelve al estado anterior', () => {
    const id = e.recogido()
    e.hacer('m-012', 'reportarNovedad', { domicilioId: id, motivo: 'direccion_errada', detalle: 'No existe' })
    e.hacer('c-despacho', 'resolverNovedad', { domicilioId: id, decision: 'reintentar', importe: 0, nota: '' })
    expect(e.dom(id).estado).toBe('recogido')
  })
  it('el emprendimiento no cancela solo cuando ya hay móvil asignado', () => {
    const id = e.aceptado()
    e.asignar(id)
    expect(() => e.hacer('e-postres', 'cancelar', { domicilioId: id, motivo: 'Error', importe: 0 })).toThrow(/central/)
  })
})

describe('ubicación', () => {
  it('no se registra si el móvil no está disponible ni en servicio', () => {
    e.hacer('m-012', 'cambiarDisponibilidad', { disponible: false })
    expect(() => e.hacer('m-012', 'enviarUbicacion', { lat: 2.44, lng: -76.6, precision: 10, capturada: T0, simulada: false })).toThrow(/solo se comparte/)
  })
  it('una posición atrasada no reemplaza a la reciente', () => {
    const enviar = (lat: number, capturada: number) => e.hacer('m-012', 'enviarUbicacion', { lat, lng: -76.6, precision: 10, capturada, simulada: false })
    enviar(2.45, T0)
    enviar(2.4, T0 - 30_000)
    expect(e.db.moviles[0].ubicacion?.lat).toBe(2.45)
  })
  it('pasa a sin señal cuando la posición envejece', () => {
    const m = e.db.moviles[0]
    expect(estadoMovil(e.db, m, T0)).toBe('disponible')
    expect(estadoMovil(e.db, m, T0 + 5 * 60_000)).toBe('sin_senal')
  })
})

it('la semilla deja un estado por cada etapa de trabajo', () => {
  expect(crearSemilla(T0).domicilios.map((d) => d.estado)).toEqual([
    'entregado', 'entregado', 'recogido', 'asignado', 'aceptado', 'cotizado', 'solicitado',
  ])
})
