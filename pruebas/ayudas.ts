import { asignacionVigente, cobroAlRecoger } from '../src/dominio/consultas'
import { ejecutar } from '../src/dominio/motor'
import { IMAGEN_FICTICIA, PUNTOS, crearSemilla } from '../src/dominio/semilla'
import type { Comandos, Db, TipoComando } from '../src/dominio/tipos'

export const T0 = Date.UTC(2026, 11, 26, 15)
export const FOTO = { tipo: 'foto' as const, valor: IMAGEN_FICTICIA }

/** Escenario limpio: cuentas de la semilla, sin servicios ni dinero previos. */
export class Escenario {
  db: Db
  ahora = T0
  private n = 0
  constructor() {
    this.db = crearSemilla(T0)
    Object.assign(this.db, {
      domicilios: [], ofertas: [], asignaciones: [], eventos: [], cargos: [], pagos: [], rendiciones: [],
      notificaciones: [], auditoria: [], procesados: {},
    })
  }
  hacer<K extends TipoComando>(actorId: string | null, tipo: K, datos: Comandos[K], id = `cmd-${++this.n}`): string {
    const r = ejecutar(this.db, { id, tipo, datos }, { actorId, ahora: this.ahora, nuevoId: () => `id-${++this.n}` })
    this.db = r.db
    return r.resultado ?? ''
  }
  pedir(datos: Partial<Comandos['crearDomicilio']> = {}, emprendimientoId = 'e-postres') {
    return this.hacer(emprendimientoId, 'crearDomicilio', {
      emprendimientoId, referencia: 'R-1', producto: 'Torta', valorProducto: 50000,
      destinatario: { nombre: 'Ana', telefono: '0000000' }, recogida: PUNTOS.centro, entrega: PUNTOS.bolivar,
      indicaciones: '', quienPaga: 'destinatario', ...datos,
    })
  }
  aceptado(datos: Partial<Comandos['crearDomicilio']> = {}, parteEmprendimiento?: number, importe = 7000) {
    const domicilioId = this.pedir(datos)
    this.hacer('c-despacho', 'cotizar', { domicilioId, importe })
    this.hacer('e-postres', 'responderCotizacion', { domicilioId, version: 1, acepta: true, parteEmprendimiento })
    return domicilioId
  }
  asignar(domicilioId: string, movilId = 'm-012', motivo = '') {
    this.hacer('c-despacho', 'asignar', { domicilioId, movilId, motivo, asignacionPrevia: asignacionVigente(this.db, domicilioId)?.id ?? null })
  }
  recogido(datos: Partial<Comandos['crearDomicilio']> = {}, parteEmprendimiento?: number, pagaProducto = false) {
    const id = this.aceptado(datos, parteEmprendimiento)
    this.asignar(id)
    this.hacer('m-012', 'recoger', { domicilioId: id, pagaProducto, ...(cobroAlRecoger(this.db, this.dom(id)) && { cobro: { medio: 'efectivo' } }) })
    return id
  }
  entregar(domicilioId: string, recaudos: Comandos['entregar']['recaudos'], nota = '', id?: string) {
    this.hacer('m-012', 'entregar', { domicilioId, recaudos, prueba: FOTO, nota }, id)
  }
  dom(id: string) {
    return this.db.domicilios.find((d) => d.id === id)!
  }
}
export const efectivo = (importe: number) => ({ medio: 'efectivo' as const, importe, receptor: 'movil' as const, referencia: '' })
export const transferencia = (importe: number, receptor: 'movil' | 'emprendimiento') => ({ medio: 'nequi' as const, importe, receptor, referencia: `N-${importe}` })
