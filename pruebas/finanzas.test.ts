import { beforeEach, describe, expect, it } from 'vitest'
import { saldoContraparte, saldoDestinatario } from '../src/dominio/consultas'
import { Escenario, FOTO, T0, efectivo, transferencia } from './ayudas'

let e: Escenario
beforeEach(() => { e = new Escenario() })
const saldoE = () => saldoContraparte(e.db, 'emprendimiento', 'e-postres')
const saldoM = () => saldoContraparte(e.db, 'movil', 'm-012')
const abono = (importe: number, confirmado = true) => ({ importe, medio: 'nequi' as const, referencia: 'NQ-1', confirmado })
const verificar = (verificar = true) =>
  e.db.pagos.filter((p) => p.estado === 'informado').forEach((p) => e.hacer('c-caja', 'revisarPago', { pagoId: p.id, verificar }))

describe('ejemplo de pago combinado de la especificación', () => {
  it('cobra $34.000 al destinatario y deja $3.000 a cargo del emprendimiento', () => {
    const id = e.recogido({ quienPaga: 'mixto', abono: abono(20000) }, 3000)
    expect(saldoDestinatario(e.db, id)).toBe(34000)
    e.entregar(id, [efectivo(34000)])
    expect(saldoDestinatario(e.db, id)).toBe(0)
    expect(saldoM()).toBe(34000)
    // La central le debe $30.000 de producto y le cobra $3.000 de domicilio.
    expect(saldoE()).toBe(-27000)
    // Lo que queda en la central tras pagar es exactamente la tarifa.
    expect(saldoM() + saldoE()).toBe(7000)
  })
})

describe('la central siempre retiene exactamente la tarifa, sin importar quién recibe', () => {
  const casos: [string, ReturnType<typeof transferencia | typeof efectivo>[]][] = [
    ['todo en efectivo', [efectivo(57000)]],
    ['todo a la central', [transferencia(57000, 'central')]],
    ['todo al emprendimiento', [transferencia(57000, 'emprendimiento')]],
    ['efectivo y central', [efectivo(20000), transferencia(37000, 'central')]],
    ['efectivo y emprendimiento', [efectivo(7000), transferencia(50000, 'emprendimiento')]],
    ['los tres', [efectivo(10000), transferencia(22000, 'central'), transferencia(25000, 'emprendimiento')]],
  ]
  it.each(casos)('%s', (_n, recaudos) => {
    const id = e.recogido()
    e.entregar(id, recaudos)
    verificar()
    expect(saldoDestinatario(e.db, id)).toBe(0)
    const enCentral = recaudos.filter((r) => r.receptor === 'central').reduce((s, r) => s + r.importe, 0)
    expect(enCentral + saldoM() + saldoE()).toBe(7000)
  })
})

describe('pagos', () => {
  it('un abono sin confirmar no reduce el saldo hasta verificarlo', () => {
    const id = e.recogido({ abono: abono(20000, false) })
    expect(saldoDestinatario(e.db, id)).toBe(57000)
    verificar()
    expect(saldoDestinatario(e.db, id)).toBe(37000)
  })
  it('una transferencia informada no cuenta como dinero confirmado', () => {
    const id = e.recogido()
    e.entregar(id, [transferencia(57000, 'central')])
    expect(saldoE()).toBe(0)
    expect(saldoDestinatario(e.db, id)).toBe(57000)
    verificar(false)
    expect(saldoE()).toBe(0)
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
  it('un recaudo incompleto exige explicación y queda marcado', () => {
    const id = e.recogido()
    expect(() => e.entregar(id, [efectivo(50000)])).toThrow(/Faltan \$7\.000/)
    e.entregar(id, [efectivo(50000)], 'No tenía completo')
    expect(saldoDestinatario(e.db, id)).toBe(7000)
    expect(e.db.eventos.some((x) => x.inconsistencia)).toBe(true)
  })
  it('la devolución se cobra al emprendimiento y anula lo del destinatario', () => {
    const id = e.recogido()
    e.hacer('m-012', 'reportarNovedad', { domicilioId: id, motivo: 'cliente_ausente', detalle: 'No está' })
    e.hacer('c-despacho', 'resolverNovedad', { domicilioId: id, decision: 'devolver', importe: 10000, nota: 'Ok' })
    e.hacer('m-012', 'confirmarDevolucion', { domicilioId: id, prueba: FOTO })
    expect(saldoDestinatario(e.db, id)).toBe(0)
    expect(saldoE()).toBe(10000)
    expect(saldoM()).toBe(0)
  })
})

describe('liquidación', () => {
  const liquidar = (contraparte: 'movil' | 'emprendimiento', esperado: number, pagado: number, nota = '') =>
    e.hacer('c-caja', 'liquidar', {
      contraparte, contraparteId: contraparte === 'movil' ? 'm-012' : 'e-postres', desde: 0, hasta: T0 + 1, esperado, pagado, nota,
    })
  beforeEach(() => e.entregar(e.recogido(), [efectivo(57000)]))

  it('cierra en cero y no liquida dos veces', () => {
    liquidar('movil', 57000, 57000)
    liquidar('emprendimiento', -50000, 50000)
    expect([saldoM(), saldoE()]).toEqual([0, 0])
    expect(() => liquidar('movil', 0, 0)).toThrow(/No hay movimientos/)
  })
  it('un faltante exige nota y queda pendiente, sin descuento automático', () => {
    expect(() => liquidar('movil', 57000, 50000)).toThrow(/diferencia/)
    liquidar('movil', 57000, 50000, 'Revisar billete')
    expect(saldoM()).toBe(7000)
    expect(e.db.liquidaciones[0].diferencia).toBe(-7000)
  })
  it('un pago incompleto al emprendimiento sigue debiéndose', () => {
    liquidar('emprendimiento', -50000, 40000, 'Resto mañana')
    expect(saldoE()).toBe(-10000)
  })
  it('rechaza el cierre si el total cambió mientras se revisaba', () => {
    e.entregar(e.recogido(), [efectivo(57000)])
    expect(() => liquidar('movil', 57000, 57000)).toThrow(/movimientos nuevos/)
  })
  it('las entregas de dinero solo descuentan al verificarse y se revisan antes del cierre', () => {
    const entregaId = e.hacer('m-012', 'informarEntregaDinero', { importe: 40000, medio: 'efectivo', referencia: '' })
    expect(saldoM()).toBe(57000)
    expect(() => liquidar('movil', 57000, 57000)).toThrow(/entregas de dinero/)
    e.hacer('c-caja', 'revisarEntregaDinero', { entregaId, verificar: true })
    expect(saldoM()).toBe(17000)
    expect(() => e.hacer('c-caja', 'revisarEntregaDinero', { entregaId, verificar: true })).toThrow(/ya fue revisada/)
  })
})

describe('acuerdos comerciales', () => {
  const acuerdo = (a: Partial<{ mensualidad: number; comisionPct: number; baseComision: 'producto'; activo: boolean }>) =>
    e.hacer('c-admin', 'guardarAcuerdo', { emprendimientoId: 'e-postres', acuerdo: { mensualidad: null, comisionPct: null, baseComision: null, activo: true, ...a } })
  it('no activa el cobro con reglas incompletas', () => {
    expect(() => acuerdo({})).toThrow(/Define/)
    expect(() => acuerdo({ comisionPct: 10 })).toThrow(/Define/)
  })
  it('sin acuerdo activo no cobra comisión; con acuerdo sí', () => {
    e.entregar(e.recogido(), [efectivo(57000)])
    expect(saldoE()).toBe(-50000)
    acuerdo({ comisionPct: 10, baseComision: 'producto' })
    e.entregar(e.recogido(), [efectivo(57000)])
    expect(saldoE()).toBe(-95000)
  })
  it('cobra la mensualidad una sola vez por período', () => {
    acuerdo({ mensualidad: 30000 })
    const cobrar = () => e.hacer('c-caja', 'cobrarMensualidad', { emprendimientoId: 'e-postres', periodo: '2026-12' })
    cobrar()
    expect(cobrar).toThrow(/ya fue cobrada/)
    expect(saldoE()).toBe(30000)
  })
})
