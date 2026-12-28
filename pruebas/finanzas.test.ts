import { beforeEach, describe, expect, it } from 'vitest'
import { cobroAlRecoger, cuentaDevolucion, historialMovil, impedimentoMovil, porRendir, rendicionesVivas, saldoDestinatario, serviciosOfertables } from '../src/dominio/consultas'
import { Escenario, FOTO, T0, efectivo, transferencia } from './ayudas'

let e: Escenario
beforeEach(() => { e = new Escenario() })
const debe = (movil = 'm-012') => porRendir(e.db, movil).reduce((s, x) => s + x.importe, 0)
const gano = (movil = 'm-012') => historialMovil(e.db, movil).reduce((s, x) => s + x.ganado, 0)
const abono = (importe: number, confirmado = true) => ({ importe, medio: 'nequi' as const, referencia: 'NQ-1', confirmado })
const verificar = (verificar = true) =>
  e.db.pagos.filter((p) => p.estado === 'informado').forEach((p) => e.hacer('e-postres', 'revisarPago', { pagoId: p.id, verificar }))

describe('el domicilio es del móvil y el producto es del negocio', () => {
  it('reparte el ejemplo de pago combinado: $34.000 al entregar y $3.000 al recoger', () => {
    const id = e.recogido({ quienPaga: 'mixto', abono: abono(20000) }, 3000)
    expect(saldoDestinatario(e.db, id)).toBe(34000)
    e.entregar(id, [efectivo(34000)])
    expect(saldoDestinatario(e.db, id)).toBe(0)
    expect([gano(), debe()]).toEqual([7000, 30000])
  })
  const casos: [string, ReturnType<typeof transferencia | typeof efectivo>[], number][] = [
    ['todo en efectivo', [efectivo(57000)], 50000],
    ['todo al móvil por transferencia', [transferencia(57000, 'movil')], 50000],
    ['el producto al negocio', [efectivo(7000), transferencia(50000, 'emprendimiento')], 0],
    ['parte del producto al negocio', [efectivo(37000), transferencia(20000, 'emprendimiento')], 30000],
  ]
  it.each(casos)('%s', (_n, recaudos, alNegocio) => {
    const id = e.recogido()
    e.entregar(id, recaudos)
    verificar()
    expect(saldoDestinatario(e.db, id)).toBe(0)
    expect([gano(), debe()]).toEqual([7000, alNegocio])
  })
  it('el domicilio no se le puede transferir al negocio', () => {
    const id = e.recogido()
    expect(() => e.entregar(id, [transferencia(57000, 'emprendimiento')])).toThrow(/solo le transfieren el producto: \$50\.000/)
  })
  it('un negocio que paga el domicilio se lo da al móvil al recoger', () => {
    const id = e.aceptado({ quienPaga: 'emprendimiento' })
    e.asignar(id)
    expect(cobroAlRecoger(e.db, e.dom(id))).toBe(7000)
    expect(() => e.hacer('m-012', 'recoger', { domicilioId: id })).toThrow(/Cobra \$7\.000/)
    e.hacer('m-012', 'recoger', { domicilioId: id, cobro: { medio: 'nequi' } })
    expect(cobroAlRecoger(e.db, e.dom(id))).toBe(0)
    e.entregar(id, [efectivo(50000)])
    expect([gano(), debe()]).toEqual([7000, 50000])
  })
})

describe('contraentrega: el móvil le paga el producto al negocio al recoger', () => {
  it('lo recupera al entregar, más el domicilio, y no le debe nada a nadie', () => {
    const id = e.recogido({}, undefined, true)
    expect(rendicionesVivas(e.db, id)).toMatchObject([{ importe: 50000, momento: 'recoger', estado: 'informada', movilId: 'm-012' }])
    expect(() => e.entregar(id, [efectivo(7000), transferencia(50000, 'emprendimiento')])).toThrow(/debe llegarte a ti/)
    e.entregar(id, [efectivo(57000)])
    expect([gano(), debe()]).toEqual([7000, 0])
  })
  it('si el negocio dice que no lo recibió, el móvil se lo queda debiendo', () => {
    const id = e.recogido({}, undefined, true)
    e.hacer('e-postres', 'revisarRendicion', { rendicionIds: [e.db.rendiciones[0].id], confirmar: false })
    e.entregar(id, [efectivo(57000)])
    expect(debe()).toBe(50000)
    expect(e.db.notificaciones.some((n) => n.para === 'central' && /no recibió/.test(n.texto))).toBe(true)
  })
  it('no se paga de más si hay un abono sin confirmar, ni se registra un abono después', () => {
    const id = e.aceptado({ abono: abono(20000, false) })
    e.asignar(id)
    expect(() => e.hacer('m-012', 'recoger', { domicilioId: id, pagaProducto: true })).toThrow(/abono sin confirmar/)
    verificar()
    e.hacer('m-012', 'recoger', { domicilioId: id, pagaProducto: true })
    expect(e.db.rendiciones[0].importe).toBe(30000)
    expect(() => e.hacer('e-postres', 'registrarPago', { domicilioId: id, importe: 1000, medio: 'efectivo', receptor: 'emprendimiento', referencia: '', confirmado: true })).toThrow(/le corresponde al móvil/)
  })
  it('en una devolución el negocio repone el producto y paga el servicio', () => {
    const id = e.recogido({}, undefined, true)
    e.hacer('m-012', 'reportarNovedad', { domicilioId: id, motivo: 'cliente_ausente', detalle: 'No está' })
    e.hacer('c-despacho', 'resolverNovedad', { domicilioId: id, decision: 'devolver', importe: 10000, nota: 'Ok' })
    expect(cuentaDevolucion(e.db, e.dom(id))).toEqual({ servicio: 10000, producto: 50000, total: 60000 })
    e.hacer('m-012', 'confirmarDevolucion', { domicilioId: id, prueba: FOTO })
    expect([saldoDestinatario(e.db, id), debe(), gano()]).toEqual([0, 0, 10000])
  })
  it('al cambiar de móvil, quien recibe el paquete repone lo adelantado', () => {
    const id = e.recogido({}, undefined, true)
    e.hacer('m-023', 'cambiarDisponibilidad', { disponible: true })
    e.asignar(id, 'm-023', 'Pinchazo')
    expect(e.db.rendiciones[0].movilId).toBe('m-023')
    expect(e.db.notificaciones.filter((n) => /repone|reponle/.test(n.texto)).map((n) => n.para)).toEqual(['m-012', 'm-023'])
    expect(() => e.hacer('m-023', 'recoger', { domicilioId: id, pagaProducto: true })).toThrow(/No hay que pagar/)
    e.hacer('m-023', 'recoger', { domicilioId: id })
    e.hacer('m-023', 'entregar', { domicilioId: id, recaudos: [efectivo(57000)], prueba: FOTO, nota: '' })
    expect([debe(), debe('m-023')]).toEqual([0, 0])
  })
})

describe('entregarle al negocio lo cobrado', () => {
  beforeEach(() => e.entregar(e.recogido(), [efectivo(57000)]))
  const pagar = (esperado: number) => e.hacer('m-012', 'pagarAlNegocio', { emprendimientoId: 'e-postres', esperado })
  it('junta los pedidos del negocio y no se paga dos veces', () => {
    e.entregar(e.recogido(), [efectivo(57000)])
    expect(() => pagar(50000)).toThrow(/cambió/)
    pagar(100000)
    expect(debe()).toBe(0)
    expect(() => pagar(0)).toThrow(/No tienes plata/)
    e.hacer('e-postres', 'revisarRendicion', { rendicionIds: e.db.rendiciones.map((r) => r.id), confirmar: true })
    expect(e.db.rendiciones.every((r) => r.estado === 'confirmada')).toBe(true)
  })
  it('solo confirma el negocio dueño, y una sola vez', () => {
    pagar(50000)
    const x = { rendicionIds: [e.db.rendiciones[0].id], confirmar: true }
    expect(() => e.hacer('e-moda', 'revisarRendicion', x)).toThrow(/no existe/)
    expect(() => e.hacer('c-admin', 'revisarRendicion', x)).toThrow(/permiso/)
    e.hacer('e-postres', 'revisarRendicion', x)
    expect(() => e.hacer('e-postres', 'revisarRendicion', x)).toThrow(/ya fue revisado/)
  })
})

describe('pagos', () => {
  it('un abono sin confirmar no reduce el saldo hasta verificarlo', () => {
    const id = e.recogido({ abono: abono(20000, false) })
    expect(saldoDestinatario(e.db, id)).toBe(57000)
    verificar()
    expect(saldoDestinatario(e.db, id)).toBe(37000)
  })
  it('una transferencia al negocio no cuenta hasta que él la confirma', () => {
    const id = e.recogido()
    e.entregar(id, [efectivo(7000), transferencia(50000, 'emprendimiento')])
    expect(saldoDestinatario(e.db, id)).toBe(50000)
    verificar(false)
    expect(saldoDestinatario(e.db, id)).toBe(50000)
  })
  it('bloquea abonos superiores al producto, referencias repetidas y decimales', () => {
    expect(() => e.pedir({ abono: abono(50001) })).toThrow(/supera/)
    const id = e.pedir({ abono: abono(1000) })
    const pagar = (importe: number, referencia: string) =>
      e.hacer('e-postres', 'registrarPago', { domicilioId: id, importe, medio: 'nequi', receptor: 'emprendimiento', referencia, confirmado: true })
    expect(() => pagar(1000, 'NQ-1')).toThrow(/referencia/)
    expect(() => pagar(10.5, 'NQ-2')).toThrow(/decimales/)
    expect(() => pagar(-5, 'NQ-2')).toThrow(/mayor que cero/)
  })
  it('las partes del domicilio mixto suman la tarifa', () => {
    e.aceptado({ quienPaga: 'mixto' }, 2500)
    expect(e.db.cargos.filter((c) => c.concepto === 'domicilio').reduce((s, c) => s + c.importe, 0)).toBe(7000)
    expect(() => e.aceptado({ quienPaga: 'mixto' }, 7001)).toThrow(/no puede superar/)
    expect(() => e.aceptado({ quienPaga: 'mixto' })).toThrow(/cada parte/)
  })
  it('un recaudo incompleto exige explicación, y lo que falta se registra después', () => {
    const id = e.recogido()
    expect(() => e.entregar(id, [efectivo(50000)])).toThrow(/Faltan \$7\.000/)
    e.entregar(id, [efectivo(50000)], 'No tenía completo')
    expect(saldoDestinatario(e.db, id)).toBe(7000)
    // Primero se cubre el domicilio: al negocio le faltan 7.000.
    expect([gano(), debe()]).toEqual([7000, 43000])
    const despues = { domicilioId: id, importe: 7000, medio: 'efectivo' as const, referencia: '', confirmado: true }
    expect(() => e.hacer('e-postres', 'registrarPago', { ...despues, receptor: 'movil' })).toThrow(/permiso/)
    e.hacer('e-postres', 'registrarPago', { ...despues, receptor: 'emprendimiento' })
    expect([saldoDestinatario(e.db, id), debe()]).toEqual([0, 43000])
  })
  it('una cancelación solo se cobra si ya iba un móvil', () => {
    const id = e.aceptado()
    const cancelar = () => e.hacer('c-despacho', 'cancelar', { domicilioId: id, motivo: 'Ya no', importe: 3000 })
    expect(cancelar).toThrow(/ya iba un domiciliario/)
    e.asignar(id)
    cancelar()
    expect(e.db.cargos.filter((c) => !c.anulado)).toMatchObject([{ concepto: 'cancelacion', acreedor: 'movil', importe: 3000 }])
    expect(e.db.notificaciones.filter((n) => /\$3\.000/.test(n.texto)).map((n) => n.para)).toEqual(['m-012', 'e-postres'])
  })
})

describe('cuota diaria', () => {
  const u = () => e.db.usuarios.find((x) => x.id === 'm-012')!
  const impedimento = () => impedimentoMovil(e.db, e.db.moviles.find((m) => m.id === 'm-012')!, e.ahora)
  const habilitar = (como: 'pagada' | 'sin_pago' | 'quitar') => e.hacer('c-despacho', 'habilitarMovil', { movilId: 'm-012', como, medio: 'efectivo' })
  it('al día siguiente no le llega nada hasta que la central confirme el pago', () => {
    e.aceptado()
    expect(serviciosOfertables(e.db, u(), e.ahora)).toHaveLength(1)
    e.ahora = T0 + 86_400_000
    expect(impedimento()).toBe('Falta la cuota de hoy')
    expect(serviciosOfertables(e.db, u(), e.ahora)).toHaveLength(0)
    expect(() => e.hacer('m-012', 'cambiarDisponibilidad', { disponible: true })).toThrow(/falta la cuota de hoy/)
    const cuotaId = e.hacer('m-012', 'pagarCuota', { medio: 'nequi', referencia: 'Q-1' })
    expect(impedimento()).toBe('Falta la cuota de hoy')
    expect(() => e.hacer('m-012', 'pagarCuota', { medio: 'nequi', referencia: 'Q-1' })).toThrow(/revisando/)
    e.hacer('c-caja', 'revisarCuota', { cuotaId, verificar: true })
    expect(serviciosOfertables(e.db, u(), e.ahora)).toHaveLength(1)
  })
  it('el día cambia a medianoche en Colombia', () => {
    e.ahora = Date.UTC(2026, 11, 27, 4, 59)
    expect(impedimento()).not.toBe('Falta la cuota de hoy')
    e.ahora = Date.UTC(2026, 11, 27, 5, 0)
    expect(impedimento()).toBe('Falta la cuota de hoy')
  })
  it('sin pagar termina lo que ya lleva', () => {
    const id = e.recogido()
    e.ahora = T0 + 86_400_000
    e.entregar(id, [efectivo(57000)])
    expect(e.dom(id).estado).toBe('entregado')
  })
  it('la central lo puede dejar trabajar sin pagar, y retirarle el acceso', () => {
    e.ahora = T0 + 86_400_000
    habilitar('sin_pago')
    expect(impedimento()).not.toBe('Falta la cuota de hoy')
    expect(e.db.cuotas.at(-1)).toMatchObject({ estado: 'habilitada', importe: 0 })
    habilitar('quitar')
    expect(impedimento()).toBe('Falta la cuota de hoy')
    expect(e.db.moviles.find((m) => m.id === 'm-012')!.disponible).toBe(false)
  })
  it('un pago informado y recibido en persona cuenta una sola vez', () => {
    e.ahora = T0 + 86_400_000
    e.hacer('m-012', 'pagarCuota', { medio: 'efectivo', referencia: '' })
    habilitar('pagada')
    expect(e.db.cuotas.filter((c) => c.dia === '2026-12-27').map((c) => c.estado)).toEqual(['rechazada', 'pagada'])
    expect(() => habilitar('pagada')).toThrow(/ya pagó/)
  })
  it('la fija cualquiera de la central y nadie más; en cero no se cobra', () => {
    expect(() => e.hacer('m-012', 'fijarCuota', { importe: 0 })).toThrow(/permiso/)
    expect(() => e.hacer('e-postres', 'habilitarMovil', { movilId: 'm-012', como: 'pagada', medio: 'efectivo' })).toThrow(/permiso/)
    e.hacer('c-despacho', 'fijarCuota', { importe: 0 })
    e.ahora = T0 + 86_400_000
    expect(impedimento()).not.toBe('Falta la cuota de hoy')
    e.hacer('c-admin', 'guardarConfiguracion', { limitePorMovil: 4, vigenciaCotizacionMin: 30, vigenciaEnlaceHoras: 48, abre: '07:00', cierra: '21:00' })
    expect(e.db.configuracion.cuotaDiaria).toBe(0)
  })
})
