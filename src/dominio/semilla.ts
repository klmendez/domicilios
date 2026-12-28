// Datos ficticios. Se construyen ejecutando comandos reales del motor, de modo que
// los saldos, eventos y auditoría de la demo siempre son coherentes con las reglas.
import { asignacionVigente } from './consultas'
import { ejecutar } from './motor'
import type { Comandos, Db, Punto, TipoComando } from './tipos'

/** Cambia cuando los datos guardados antes ya no sirven. */
export const VERSION_DB = 2
const MIN = 60_000
const DIA = 86_400_000

/** Imagen de 1×1 para las pruebas de entrega ficticias. */
export const IMAGEN_FICTICIA =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

export const PUNTOS: Record<string, Punto> = {
  centro: { direccion: 'Calle 5 # 6-20, Centro', lat: 2.4419, lng: -76.6063 },
  norte: { direccion: 'Carrera 9 # 60N-15, Norte', lat: 2.4745, lng: -76.5832 },
  bolivar: { direccion: 'Carrera 6 # 13N-08, Bolívar', lat: 2.4502, lng: -76.6025 },
  sur: { direccion: 'Calle 13 # 17-42, Sur', lat: 2.4338, lng: -76.6165 },
  occidente: { direccion: 'Carrera 32 # 4-11, Occidente', lat: 2.4452, lng: -76.6292 },
}

export function crearSemilla(ahora: number): Db {
  let n = 0
  const nuevoId = () => `demo-${++n}`
  const inicio = ahora - 5 * 60 * MIN

  let db: Db = {
    version: VERSION_DB,
    consecutivo: { domicilio: 100, movil: 31 },
    configuracion: { limitePorMovil: 3, vigenciaCotizacionMin: 30, vigenciaEnlaceHoras: 48, abre: '07:00', cierra: '21:00', cuotaDiaria: 0 },
    zonas: [
      { id: 'z-centro', nombre: 'Centro', lat: 2.4419, lng: -76.6063, radioKm: 1.6, tarifa: 6000, activa: true },
      { id: 'z-norte', nombre: 'Norte', lat: 2.4745, lng: -76.5832, radioKm: 3.2, tarifa: 9000, activa: true },
      { id: 'z-sur', nombre: 'Sur', lat: 2.4285, lng: -76.6165, radioKm: 1.8, tarifa: 7000, activa: true },
      { id: 'z-occidente', nombre: 'Occidente', lat: 2.4452, lng: -76.6292, radioKm: 1.8, tarifa: 8000, activa: true },
    ],
    usuarios: [
      { id: 'c-admin', nombre: 'Administración', correo: 'admin@demo.invalid', telefono: '000 000 0001', rol: 'central', subrol: 'administracion', estado: 'aprobada', creado: inicio },
      { id: 'c-despacho', nombre: 'Despacho', correo: 'despacho@demo.invalid', telefono: '000 000 0002', rol: 'central', subrol: 'despacho', estado: 'aprobada', creado: inicio },
      { id: 'c-caja', nombre: 'Caja', correo: 'caja@demo.invalid', telefono: '000 000 0003', rol: 'central', subrol: 'caja', estado: 'aprobada', creado: inicio },
      { id: 'e-postres', nombre: 'Postres Luna', correo: 'postres@demo.invalid', telefono: '000 000 0011', rol: 'emprendimiento', estado: 'aprobada', creado: inicio },
      { id: 'e-moda', nombre: 'Tejidos Pubenza', correo: 'tejidos@demo.invalid', telefono: '000 000 0012', rol: 'emprendimiento', estado: 'aprobada', creado: inicio },
      { id: 'm-012', nombre: 'Móvil Uno', correo: 'movil012@demo.invalid', telefono: '000 000 0021', rol: 'movil', estado: 'aprobada', creado: inicio },
      { id: 'm-023', nombre: 'Móvil Dos', correo: 'movil023@demo.invalid', telefono: '000 000 0022', rol: 'movil', estado: 'aprobada', creado: inicio },
      { id: 'm-031', nombre: 'Móvil Tres', correo: 'movil031@demo.invalid', telefono: '000 000 0023', rol: 'movil', estado: 'aprobada', creado: inicio },
    ],
    moviles: [
      movil('m-012', '012', 'DEM01A', 200, 120),
      movil('m-023', '023', 'DEM02B', 400, 12),
      movil('m-031', '031', 'DEM03C', 300, -3),
    ],
    emprendimientos: [
      {
        id: 'e-postres', nombre: 'Postres Luna', punto: PUNTOS.centro,
        direcciones: [{ id: 'dir-1', etiqueta: 'Clienta frecuente', ...PUNTOS.bolivar }],
      },
      { id: 'e-moda', nombre: 'Tejidos Pubenza', punto: PUNTOS.occidente, direcciones: [] },
    ],
    domicilios: [], ofertas: [], asignaciones: [], eventos: [], cargos: [], pagos: [], cuotas: [], rendiciones: [],
    notificaciones: [], auditoria: [], procesados: {},
  }

  function movil(id: string, codigo: string, placa: string, licencia: number, soat: number) {
    return {
      id, codigo, placa, identificacion: `DEMO-${codigo}`, disponible: false,
      documentos: [
        { tipo: 'licencia' as const, numero: `LIC-${codigo}`, vence: ahora + licencia * DIA, estado: 'aprobado' as const },
        { tipo: 'soat' as const, numero: `SOAT-${codigo}`, vence: ahora + soat * DIA, estado: 'aprobado' as const },
      ],
    }
  }
  let reloj = inicio
  function hacer<K extends TipoComando>(actorId: string | null, tipo: K, datos: Comandos[K], minutos = 2): string {
    reloj += minutos * MIN
    const r = ejecutar(db, { id: nuevoId(), tipo, datos }, { actorId, ahora: reloj, nuevoId })
    db = r.db
    return r.resultado ?? ''
  }
  function pedir(emprendimientoId: string, datos: Partial<Comandos['crearDomicilio']>) {
    return hacer(emprendimientoId, 'crearDomicilio', {
      emprendimientoId, referencia: '', producto: 'Caja de postres', valorProducto: 50000,
      destinatario: { nombre: 'Persona Demo', telefono: '000 000 0100' },
      recogida: db.emprendimientos.find((e) => e.id === emprendimientoId)!.punto,
      entrega: PUNTOS.norte, indicaciones: '', quienPaga: 'destinatario', ...datos,
    })
  }
  function hastaAceptar(emprendimientoId: string, importe: number, datos: Partial<Comandos['crearDomicilio']>, parteEmprendimiento?: number) {
    const domicilioId = pedir(emprendimientoId, datos)
    hacer('c-despacho', 'cotizar', { domicilioId, importe })
    hacer(emprendimientoId, 'responderCotizacion', { domicilioId, version: 1, acepta: true, parteEmprendimiento })
    return domicilioId
  }
  const asignar = (domicilioId: string, movilId: string) =>
    hacer('c-despacho', 'asignar', { domicilioId, movilId, asignacionPrevia: asignacionVigente(db, domicilioId)?.id ?? null, motivo: '' })

  hacer('m-012', 'cambiarDisponibilidad', { disponible: true })
  hacer('m-023', 'cambiarDisponibilidad', { disponible: true })

  // DOM-101: entregado, con el pago combinado que trae de ejemplo la especificación.
  const d101 = hastaAceptar('e-postres', 7000, {
    referencia: 'PL-88', quienPaga: 'mixto', destinatario: { nombre: 'Clienta Uno', telefono: '000 000 0101' }, entrega: PUNTOS.sur,
    abono: { importe: 20000, medio: 'nequi', referencia: 'NQ-1001', confirmado: true },
  }, 3000)
  asignar(d101, 'm-012')
  hacer('m-012', 'recoger', { domicilioId: d101, cobro: { medio: 'efectivo' } }, 12)
  hacer('m-012', 'entregar', {
    domicilioId: d101, recaudos: [{ medio: 'efectivo', importe: 34000, receptor: 'movil', referencia: '' }],
    prueba: { tipo: 'foto', valor: IMAGEN_FICTICIA }, nota: '',
  }, 18)

  // DOM-102: entregado. Le transfirieron el producto al negocio, que aún debe confirmarlo.
  const d102 = hastaAceptar('e-moda', 9000, {
    referencia: 'TP-14', producto: 'Ruana tejida', valorProducto: 85000, destinatario: { nombre: 'Cliente Dos', telefono: '000 000 0102' },
  })
  asignar(d102, 'm-023')
  hacer('m-023', 'recoger', { domicilioId: d102 }, 10)
  hacer('m-023', 'entregar', {
    domicilioId: d102, recaudos: [{ medio: 'nequi', importe: 85000, receptor: 'emprendimiento', referencia: 'NQ-2040' }, { medio: 'efectivo', importe: 9000, receptor: 'movil', referencia: '' }],
    prueba: { tipo: 'foto', valor: IMAGEN_FICTICIA }, nota: '',
  }, 25)

  // Servicios en curso.
  const d103 = hastaAceptar('e-postres', 9000, {
    referencia: 'PL-90', valorProducto: 48000, destinatario: { nombre: 'Clienta Tres', telefono: '000 000 0103' },
    abono: { importe: 20000, medio: 'nequi', referencia: 'NQ-1007', confirmado: true },
  })
  asignar(d103, 'm-012')
  // Contraentrega: el móvil le paga el producto al negocio y lo recupera al entregar.
  hacer('m-012', 'recoger', { domicilioId: d103, pagaProducto: true }, 9)
  db.domicilios.find((d) => d.id === d103)!.seguimiento!.token = 'demo-en-camino'

  const d104 = hastaAceptar('e-moda', 6000, {
    referencia: 'TP-15', producto: 'Bufanda', valorProducto: 40000, entrega: PUNTOS.bolivar, quienPaga: 'emprendimiento',
    destinatario: { nombre: 'Cliente Cuatro', telefono: '000 000 0104' },
  })
  asignar(d104, 'm-012')

  // Pendientes para la central: una por asignar con oferta, una por responder y una por cotizar.
  const d105 = hastaAceptar('e-postres', 8000, {
    referencia: 'PL-91', valorProducto: 32000, entrega: PUNTOS.occidente, destinatario: { nombre: 'Cliente Cinco', telefono: '000 000 0105' },
  })
  hacer('m-023', 'ofertar', { domicilioId: d105 })

  reloj = ahora - 12 * MIN
  const d106 = pedir('e-postres', {
    referencia: 'PL-92', valorProducto: 65000, entrega: PUNTOS.bolivar, quienPaga: 'mixto', destinatario: { nombre: 'Clienta Seis', telefono: '000 000 0106' },
  })
  hacer('c-despacho', 'cotizar', { domicilioId: d106, importe: 7000 })
  pedir('e-moda', {
    referencia: 'TP-16', producto: 'Cojines (2)', valorProducto: 72000, entrega: PUNTOS.sur, destinatario: { nombre: 'Clienta Siete', telefono: '000 000 0107' },
  })

  // Cuenta por aprobar.
  hacer(null, 'registrarCuenta', {
    rol: 'movil', nombre: 'Móvil Aspirante', correo: 'aspirante@demo.invalid', telefono: '000 000 0024', identificacion: 'DEMO-032',
    placa: 'DEM04D', licencia: { numero: 'LIC-032', vence: ahora + 500 * DIA }, soat: { numero: 'SOAT-032', vence: ahora + 150 * DIA },
  }, 1)

  // La cuota es de ejemplo. Dos móviles ya la pagaron hoy.
  reloj = ahora
  hacer('c-caja', 'fijarCuota', { importe: 5000 }, 0)
  for (const movilId of ['m-012', 'm-023']) hacer('c-caja', 'habilitarMovil', { movilId, como: 'pagada', medio: 'efectivo' }, 0)

  const ubicar = (id: string, lat: number, lng: number, haceSeg: number) => {
    const t = ahora - haceSeg * 1000
    db.moviles.find((m) => m.id === id)!.ubicacion = { lat, lng, precision: 15, capturada: t, recibida: t, simulada: true }
  }
  ubicar('m-012', 2.464228, -76.581222, 5)
  ubicar('m-023', 2.4395, -76.6148, 45)
  return db
}
