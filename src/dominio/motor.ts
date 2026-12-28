// Motor de reglas de negocio (RO01–RO12, RFN01–RFN12).
// Función pura: recibe el estado y un comando, y devuelve el estado nuevo o lanza ErrorDominio.
// Cada comando equivale a una transacción de servidor: o se aplica entero o no se aplica.
import {
  ESTADOS_CERRADOS, MAXIMO_ENTREGAS, MAXIMO_INVITADO, SEGUNDOS_NOTA, asignacionVigente, cargosDestinatario, cobroAlRecoger, compraPorRegistrar, cotizacionActual, cuentaDevolucion, cuotaDeHoy, delEnvio, diaColombia,
  esInvitado, impedimentoMovil, nombreEmprendimiento, nombreMovil, porDecidirJuntas, porRendir, productoAdelantado, rendicionesVivas, saldoCargo, saldoDestinatario, saldoProducto, sinDestino, tieneAcceso, tienePermiso, ultimoMovil, zonaDe,
  type Permiso,
} from './consultas'
import type {
  Cargo, Comando, Comandos, Db, Domicilio, EstadoDomicilio, Evento, Pago, Prueba, Rendicion, TipoComando, Usuario,
} from './tipos'

export class ErrorDominio extends Error {}

export interface Contexto {
  /** Usuario autenticado, o null para acciones públicas (registro y enlace de seguimiento). */
  actorId: string | null
  ahora: number
  nuevoId: () => string
}

const HORA = 3_600_000
const MEDIOS_TEXTO = { efectivo: 'efectivo', nequi: 'Nequi', daviplata: 'Daviplata', transferencia: 'transferencia' }
const pesos = (n: number) => `$${Math.abs(n).toLocaleString('es-CO')}`

function exigir(condicion: unknown, mensaje: string): asserts condicion {
  if (!condicion) throw new ErrorDominio(mensaje)
}
const exigirImporte = (n: number, nombre: string, minimo = 0) =>
  exigir(Number.isSafeInteger(n) && n >= minimo, `${nombre} debe ser un valor en pesos sin decimales${minimo ? ' mayor que cero' : ''}.`)
const exigirTexto = (t: string, nombre: string) => exigir(t.trim(), `${nombre} es obligatorio.`)

/** Operaciones disponibles para los manejadores, ligadas al borrador y al actor. */
class Transaccion {
  constructor(readonly db: Db, readonly ctx: Contexto, readonly capturado?: number) {}

  get ahora() { return this.ctx.ahora }

  get actor(): Usuario {
    const u = this.db.usuarios.find((x) => x.id === this.ctx.actorId)
    exigir(u, 'Inicia sesión para continuar.')
    exigir(u.estado === 'aprobada', 'Tu cuenta no está aprobada para operar.')
    return u
  }
  central(permiso: Permiso): Usuario {
    const u = this.actor
    exigir(tienePermiso(u, permiso), 'Tu perfil no tiene permiso para esta acción.')
    return u
  }
  rol(rol: Usuario['rol']): Usuario {
    const u = this.actor
    exigir(u.rol === rol, 'Tu perfil no tiene permiso para esta acción.')
    return u
  }

  domicilio(id: string): Domicilio {
    const d = this.db.domicilios.find((x) => x.id === id)
    exigir(d, 'El domicilio no existe.')
    return d
  }
  /** El emprendimiento solo opera lo suyo. No revela si el registro ajeno existe. */
  domicilioPropio(id: string): Domicilio {
    const u = this.rol('emprendimiento')
    const d = this.db.domicilios.find((x) => x.id === id && x.emprendimientoId === u.id)
    exigir(d, 'El domicilio no existe.')
    return d
  }
  domicilioAsignado(id: string): Domicilio {
    const u = this.rol('movil')
    exigir(asignacionVigente(this.db, id)?.movilId === u.id, 'Este servicio ya no está asignado a ti.')
    return this.domicilio(id)
  }
  movil(id: string) {
    const m = this.db.moviles.find((x) => x.id === id)
    exigir(m, 'El móvil no existe.')
    return m
  }
  emprendimiento(id: string) {
    const e = this.db.emprendimientos.find((x) => x.id === id)
    exigir(e, 'El emprendimiento no existe.')
    return e
  }

  nombreActor(): string {
    const u = this.db.usuarios.find((x) => x.id === this.ctx.actorId)
    if (!u) return 'Público'
    if (u.rol === 'movil') return nombreMovil(this.db, u.id)
    return u.rol === 'central' ? `Central · ${u.nombre}` : u.nombre
  }
  evento(d: Domicilio, titulo: string, detalle = '', extra: Partial<Evento> = {}, actor = this.nombreActor()) {
    this.db.eventos.push({
      id: this.ctx.nuevoId(), domicilioId: d.id, titulo, detalle, actor, fecha: this.ahora, capturado: this.capturado, ...extra,
    })
  }
  auditar(accion: string, detalle: string) {
    this.db.auditoria.push({ id: this.ctx.nuevoId(), fecha: this.ahora, actor: this.nombreActor(), accion, detalle })
  }
  avisar(para: string, texto: string, domicilioId?: string) {
    this.db.notificaciones.push({ id: this.ctx.nuevoId(), para, texto, domicilioId, fecha: this.ahora, leida: false })
  }

  pasar(d: Domicilio, desde: EstadoDomicilio[], hacia: EstadoDomicilio) {
    exigir(desde.includes(d.estado), `El domicilio ${d.codigo} cambió de estado. Revisa la información actualizada.`)
    this.auditar('Estado', `${d.codigo}: ${d.estado} → ${hacia}`)
    d.estado = hacia
  }
  cargo(c: Omit<Cargo, 'id' | 'fecha' | 'anulado'>): Cargo {
    const cargo: Cargo = { ...c, id: this.ctx.nuevoId(), fecha: this.ahora, anulado: false }
    this.db.cargos.push(cargo)
    return cargo
  }
  anularCargos(d: Domicilio, filtro: (c: Cargo) => boolean = () => true) {
    for (const c of this.db.cargos) if (c.domicilioId === d.id && filtro(c)) c.anulado = true
  }
  /** Lo que quien pidió le paga al móvil fuera del domicilio: una devolución o una cancelación. */
  cobrarAEmprendimiento(d: Domicilio, concepto: Cargo['concepto'], importe: number) {
    if (importe > 0) this.cargo({ emprendimientoId: d.emprendimientoId, domicilioId: d.id, concepto, deudor: 'emprendimiento', acreedor: 'movil', importe })
  }
  /** Quien se ofreció y no lo lleva se entera: no debe quedarse esperando. Un aviso por envío. */
  soltarOfertas(lista: Domicilio[], texto: string, menos?: string) {
    const suya = (o: { domicilioId: string }) => lista.some((d) => d.id === o.domicilioId)
    for (const m of new Set(this.db.ofertas.filter(suya).map((o) => o.movilId))) if (m !== menos) this.avisar(m, `${this.rotulo(lista)} ${texto}`)
    this.db.ofertas = this.db.ofertas.filter((o) => !suya(o))
  }
  rotulo = (lista: Domicilio[]) => (lista.length > 1 ? `${lista[0].codigo} con ${lista.length} entregas` : lista[0].codigo)
  /** Las entregas de un envío se deciden juntas: nadie responde o cotiza solo una parte. */
  exigirTodas(d: Domicilio, ids: string[], verbo: string): Domicilio[] {
    const lista = porDecidirJuntas(this.db, d)
    exigir(ids.length === lista.length && lista.every((x) => ids.includes(x.id)), `${verbo} juntas las ${lista.length} entregas de ${lista[0].codigo}.`)
    return lista
  }
  cerrarAsignacion(d: Domicilio) {
    const a = asignacionVigente(this.db, d.id)
    if (a) a.cerrada = this.ahora
  }
  cerrar(d: Domicilio) {
    this.cerrarAsignacion(d)
    // Si el envío sigue con sus otras entregas, quien se ofreció sigue en pie.
    if (delEnvio(this.db, d).some((x) => x.id !== d.id && x.estado === 'aceptado')) this.db.ofertas = this.db.ofertas.filter((o) => o.domicilioId !== d.id)
    else this.soltarOfertas([d], 'ya no está disponible.')
    d.cerrado = this.ahora
    // El enlace deja de servir poco después de terminar el servicio.
    if (d.seguimiento) d.seguimiento.vence = Math.min(d.seguimiento.vence, this.ahora + 2 * HORA)
  }

  /** Aplica un pago verificado a los cargos del destinatario y genera los movimientos que origina. */
  aplicarPago(p: Pago) {
    const d = this.domicilio(p.domicilioId)
    if (p.tipo === 'recogida') {
      p.estado = 'verificado'
      return
    }
    let cargos = cargosDestinatario(this.db, d.id)
    // RFN04: lo que recibe el negocio solo reduce el saldo de su producto.
    if (p.receptor === 'emprendimiento') cargos = cargos.filter((c) => c.acreedor === 'emprendimiento')
    // Primero lo que se debe al propio receptor, para reducir los cruces de dinero.
    const prioridad = (c: Cargo) => (p.receptor === c.acreedor ? 0 : 1)
    cargos.sort((a, b) => prioridad(a) - prioridad(b))
    const saldo = cargos.reduce((s, c) => s + saldoCargo(this.db, c), 0)
    exigir(p.importe <= saldo, `El pago de ${pesos(p.importe)} supera el saldo pendiente de ${pesos(saldo)}.`)

    let resto = p.importe
    const aplicaciones: Pago['aplicaciones'] = []
    for (const c of cargos) {
      const importe = Math.min(resto, saldoCargo(this.db, c))
      if (importe <= 0) continue
      aplicaciones.push({ cargoId: c.id, importe })
      resto -= importe
    }
    p.aplicaciones = aplicaciones
    p.estado = 'verificado'
  }
  rendir(d: Domicilio, movilId: string, importe: number, momento: Rendicion['momento']) {
    this.db.rendiciones.push({ id: this.ctx.nuevoId(), domicilioId: d.id, codigo: d.codigo, movilId, emprendimientoId: d.emprendimientoId, importe, momento, estado: 'informada', fecha: this.ahora })
  }

  exigirPrueba(d: Domicilio, p: Prueba) {
    exigir(p.valor, 'Registra una prueba para continuar.')
    if (p.tipo === 'codigo') exigir(p.valor === d.codigoEntrega, 'El código no coincide con el del destinatario.')
    else exigir(p.valor.startsWith('data:image/'), 'La prueba debe ser una imagen.')
  }
}

type Manejador<K extends TipoComando> = (t: Transaccion, datos: Comandos[K]) => string | void

function responderPrecio(t: Transaccion, una: Domicilio, { domicilioId, version, acepta, parteEmprendimiento, motivo, otras = [] }: Comandos['responderCotizacion'], automatica = false) {
  exigir(una.estado === 'cotizado', `El domicilio ${una.codigo} no tiene una cotización por responder.`)
  const respuestas = [{ domicilioId, version, parteEmprendimiento }, ...otras]
  const lista = t.exigirTodas(una, respuestas.map((x) => x.domicilioId), 'Responde')
  for (const d of lista) {
    const r = respuestas.find((x) => x.domicilioId === d.id)!
    const c = cotizacionActual(d)!
    exigir(c.version === r.version, 'La cotización cambió. Revisa el nuevo valor.')
    c.respuesta = { acepta, actorId: d.emprendimientoId, fecha: t.ahora, motivo }
    if (!acepta) {
      t.pasar(d, ['cotizado'], 'rechazado')
      t.evento(d, 'Cotización rechazada', motivo ?? '')
      continue
    }
    exigir(c.vence >= t.ahora, 'La cotización venció. Pide una nueva a la central.')
    const parte = d.quienPaga === 'emprendimiento' ? c.importe : d.quienPaga === 'destinatario' ? 0 : r.parteEmprendimiento
    exigir(parte !== undefined, 'Indica cuánto paga cada parte.')
    exigirImporte(parte, 'La parte del emprendimiento')
    exigir(parte <= c.importe, 'La parte del emprendimiento no puede superar el valor del domicilio.')
    const base = { domicilioId: d.id, emprendimientoId: d.emprendimientoId, concepto: 'domicilio', acreedor: 'movil' } as const
    if (c.importe - parte > 0) t.cargo({ ...base, deudor: 'destinatario', importe: c.importe - parte })
    if (parte > 0) t.cargo({ ...base, deudor: 'emprendimiento', importe: parte })
    t.pasar(d, ['cotizado'], 'aceptado')
    d.seguimiento ??= { token: t.ctx.nuevoId(), revocado: false, vence: 0 }
    d.seguimiento.vence = t.ahora + t.db.configuracion.vigenciaEnlaceHoras * HORA
    t.evento(d, automatica ? 'Cotización aceptada automáticamente' : 'Cotización aceptada', `${pesos(c.importe)}: destinatario ${pesos(c.importe - parte)}, emprendimiento ${pesos(parte)}`)
  }
  const nombre = t.rotulo(lista)
  if (!acepta) return t.avisar('central', `${nombre}: cotización rechazada.`, lista[0].id)
  t.avisar('central', `${nombre} aceptado: listo para asignar.`, lista[0].id)
  for (const m of t.db.moviles) if (!impedimentoMovil(t.db, m, t.ahora)) t.avisar(m.id, `Nuevo servicio disponible: ${nombre}.`)
}

const manejadores: { [K in TipoComando]: Manejador<K> } = {
  // ---------------------------------------------------------------- Cuentas
  registrarCuenta(t, x) {
    exigirTexto(x.nombre, 'El nombre')
    exigir(/^\S+@\S+\.\S+$/.test(x.correo), 'Escribe un correo válido.')
    exigir(x.telefono.replace(/\D/g, '').length >= 7, 'Escribe un teléfono válido.')
    const correo = x.correo.trim().toLowerCase()
    exigir(!t.db.usuarios.some((u) => u.correo === correo), 'Ya existe una cuenta con ese correo.')
    const id = t.ctx.nuevoId()
    if (x.rol === 'emprendimiento') {
      exigirTexto(x.negocio, 'El nombre del negocio')
      exigirTexto(x.punto.direccion, 'La dirección')
      t.db.emprendimientos.push({ id, nombre: x.negocio.trim(), punto: x.punto, direcciones: [] })
    } else {
      exigirTexto(x.identificacion, 'La identificación')
      exigirTexto(x.placa, 'La placa')
      exigirTexto(x.licencia.numero, 'El número de licencia')
      exigirTexto(x.soat.numero, 'El número de SOAT')
      exigir(x.licencia.vence > t.ahora && x.soat.vence > t.ahora, 'La licencia y el SOAT deben estar vigentes.')
      t.db.consecutivo.movil += 1
      t.db.moviles.push({
        id, codigo: String(t.db.consecutivo.movil).padStart(3, '0'), identificacion: x.identificacion.trim(),
        placa: x.placa.trim().toUpperCase(), disponible: false,
        documentos: [
          { tipo: 'licencia', ...x.licencia, estado: 'en_revision' },
          { tipo: 'soat', ...x.soat, estado: 'en_revision' },
        ],
      })
    }
    t.db.usuarios.push({ id, nombre: x.nombre.trim(), correo, telefono: x.telefono.trim(), rol: x.rol, estado: 'pendiente', creado: t.ahora })
    t.avisar('central', `${x.nombre.trim()} solicita una cuenta de ${x.rol === 'movil' ? 'móvil' : 'emprendimiento'}.`)
    return id
  },

  registrarInvitado(t, x) {
    exigirTexto(x.nombre, 'El nombre')
    exigir(x.telefono.replace(/\D/g, '').length >= 7, 'Escribe un teléfono válido.')
    exigirTexto(x.punto.direccion, 'La dirección')
    const id = t.ctx.nuevoId()
    t.db.emprendimientos.push({ id, nombre: x.nombre.trim(), punto: x.punto, direcciones: [] })
    t.db.usuarios.push({ id, nombre: x.nombre.trim(), correo: `${id}@invitados.domi.invalid`, telefono: x.telefono.trim(), rol: 'emprendimiento', invitado: true, estado: 'aprobada', creado: t.ahora })
    return id
  },

  cambiarEstadoCuenta(t, { usuarioId, estado, motivo }) {
    const actor = t.central('cuentas')
    const u = t.db.usuarios.find((x) => x.id === usuarioId)
    exigir(u, 'La cuenta no existe.')
    exigir(u.id !== actor.id, 'No puedes cambiar el estado de tu propia cuenta.')
    if (estado !== 'aprobada') exigirTexto(motivo, 'El motivo')
    u.estado = estado
    u.motivoEstado = motivo.trim() || undefined
    const movil = t.db.moviles.find((m) => m.id === u.id)
    if (movil && estado === 'aprobada')
      for (const doc of movil.documentos) if (doc.estado === 'en_revision' && doc.vence > t.ahora) doc.estado = 'aprobado'
    if (movil && estado !== 'aprobada') {
      movil.disponible = false
      t.db.ofertas = t.db.ofertas.filter((o) => o.movilId !== u.id)
      const activos = t.db.asignaciones.filter((a) => a.movilId === u.id && !a.cerrada)
      if (activos.length) t.avisar('central', `${nombreMovil(t.db, u.id)} quedó inactivo con ${activos.length} servicio(s) por reasignar.`)
    }
    t.auditar('Cuenta', `${u.nombre}: ${estado}${motivo.trim() ? ` (${motivo.trim()})` : ''}`)
    t.avisar(u.id, estado === 'aprobada' ? 'Tu cuenta fue aprobada.' : `Tu cuenta quedó ${estado}: ${motivo.trim()}`)
  },

  cambiarSubrol(t, { usuarioId, subrol }) {
    const actor = t.central('cuentas')
    exigir(usuarioId !== actor.id, 'No puedes cambiar tus propios permisos.')
    const u = t.db.usuarios.find((x) => x.id === usuarioId && x.rol === 'central')
    exigir(u, 'La cuenta no existe.')
    t.auditar('Permisos', `${u.nombre}: ${u.subrol} → ${subrol}`)
    u.subrol = subrol
  },

  actualizarDocumento(t, { tipo, numero, vence }) {
    const m = t.movil(t.rol('movil').id)
    exigirTexto(numero, 'El número')
    exigir(vence > t.ahora, 'El documento debe estar vigente.')
    Object.assign(m.documentos.find((d) => d.tipo === tipo)!, { numero: numero.trim(), vence, estado: 'en_revision' })
    t.avisar('central', `${nombreMovil(t.db, m.id)} actualizó su ${tipo === 'soat' ? 'SOAT' : 'licencia'}.`)
  },
  revisarDocumento(t, { movilId, tipo, aprobar }) {
    t.central('cuentas')
    const doc = t.movil(movilId).documentos.find((d) => d.tipo === tipo)!
    if (aprobar) exigir(doc.vence > t.ahora, 'No se puede aprobar un documento vencido.')
    doc.estado = aprobar ? 'aprobado' : 'rechazado'
    const nombre = tipo === 'soat' ? 'SOAT' : 'Licencia'
    t.auditar('Documento', `${nombreMovil(t.db, movilId)}: ${nombre} ${aprobar ? 'aprobado' : 'rechazado'}`)
    t.avisar(movilId, `${nombre}: ${aprobar ? 'documento aprobado' : 'documento rechazado, vuelve a registrarlo'}.`)
  },

  cambiarDisponibilidad(t, { disponible }) {
    const m = t.movil(t.rol('movil').id)
    if (disponible) {
      const impedimento = impedimentoMovil(t.db, { ...m, disponible: true }, t.ahora)
      exigir(!impedimento || impedimento.startsWith('Alcanzó'), `No puedes activarte: ${impedimento?.toLowerCase()}.`)
    } else {
      t.db.ofertas = t.db.ofertas.filter((o) => o.movilId !== m.id)
    }
    m.disponible = disponible
  },

  enviarUbicacion(t, x) {
    const m = t.movil(t.rol('movil').id)
    const enServicio = t.db.asignaciones.some((a) => a.movilId === m.id && !a.cerrada)
    exigir(m.disponible || enServicio, 'La ubicación solo se comparte disponible o en servicio.')
    exigir(Math.abs(x.lat) <= 90 && Math.abs(x.lng) <= 180, 'La posición no es válida.')
    // Una posición que llega tarde no reemplaza a una más reciente.
    if (m.ubicacion && m.ubicacion.capturada > x.capturada) return
    m.ubicacion = { ...x, capturada: Math.min(x.capturada, t.ahora), recibida: t.ahora }
  },

  guardarDireccion(t, { etiqueta, punto }) {
    const e = t.emprendimiento(t.rol('emprendimiento').id)
    exigirTexto(etiqueta, 'La etiqueta')
    exigirTexto(punto.direccion, 'La dirección')
    e.direcciones.push({ ...punto, etiqueta: etiqueta.trim(), id: t.ctx.nuevoId() })
  },
  borrarDireccion(t, { direccionId }) {
    const e = t.emprendimiento(t.rol('emprendimiento').id)
    e.direcciones = e.direcciones.filter((d) => d.id !== direccionId)
  },

  // -------------------------------------------------------------- Operación
  crearDomicilio(t, x) {
    const u = t.actor
    exigir(u.rol === 'emprendimiento' ? x.emprendimientoId === u.id : tienePermiso(u, 'despacho'), 'Tu perfil no tiene permiso para esta acción.')
    t.emprendimiento(x.emprendimientoId)
    exigir(t.db.usuarios.find((y) => y.id === x.emprendimientoId)?.estado === 'aprobada', 'El emprendimiento no está aprobado.')
    const { emprendimientoId, recogida, tipo, otras = [], aceptarPrimeraCotizacion, ...primera } = x
    if (aceptarPrimeraCotizacion) exigir(u.id === emprendimientoId, 'Solo quien solicita puede autorizar el precio.')
    const invitado = esInvitado(t.db, emprendimientoId)
    if (invitado) {
      const abiertos = t.db.domicilios.filter((d) => d.emprendimientoId === emprendimientoId && !ESTADOS_CERRADOS.includes(d.estado))
      exigir(new Set(abiertos.map((d) => d.envioId ?? d.id)).size < MAXIMO_INVITADO, `Tienes ${MAXIMO_INVITADO} pedidos en curso. Espera a que termine uno para pedir otro.`)
    }
    if (tipo) {
      exigir(invitado, 'Ese tipo de servicio es solo para invitados.')
      exigir(!otras.length, 'Una compra o una vuelta lleva una sola entrega.')
      if (tipo === 'compra') {
        exigirImporte(x.valorProducto, 'El máximo para la compra', 1)
        exigir(x.quienPaga === 'destinatario' && !x.abono, 'La compra la paga quien la recibe.')
      } else exigir(x.valorProducto === 0, 'Una vuelta no lleva cobro de producto.')
    }
    exigir(otras.length < MAXIMO_ENTREGAS, `Un envío admite hasta ${MAXIMO_ENTREGAS} entregas.`)
    const envioId = otras.length ? t.ctx.nuevoId() : undefined
    const lista = [primera, ...otras].map((y) => {
      exigirTexto(y.producto, 'El producto')
      exigirTexto(y.destinatario.nombre, 'El nombre del destinatario')
      exigir(y.destinatario.telefono.replace(/\D/g, '').length >= 7, 'Escribe un teléfono válido del destinatario.')
      exigirTexto(recogida.direccion, 'La dirección de recogida')
      exigirTexto(y.entrega.direccion, 'La dirección de entrega')
      exigirImporte(y.valorProducto, 'El valor del producto')
      exigir(zonaDe(t.db, recogida), 'El punto de recogida está fuera de la zona de cobertura.')
      const zona = zonaDe(t.db, y.entrega)
      exigir(zona, 'El punto de entrega está fuera de la zona de cobertura.')

      const id = t.ctx.nuevoId()
      t.db.consecutivo.domicilio += 1
      const { abono, ...datos } = y
      const d: Domicilio = {
        ...datos, ...(aceptarPrimeraCotizacion && { aceptarPrimeraCotizacion: true }), emprendimientoId, recogida, ...(envioId && { envioId }), ...(tipo && { tipo }),
        id, codigo: `DOM-${t.db.consecutivo.domicilio}`, zonaId: zona.id, estado: 'solicitado',
        cotizaciones: [], novedades: [], creado: t.ahora,
        codigoEntrega: String(parseInt(t.ctx.nuevoId().replace(/\D/g, '').slice(0, 8) || '0', 10) % 10000).padStart(4, '0'),
      }
      t.db.domicilios.push(d)
      // El valor de una compra solo se conoce al hacerla.
      if (y.valorProducto > 0 && tipo !== 'compra')
        t.cargo({ domicilioId: id, emprendimientoId, concepto: 'producto', deudor: 'destinatario', acreedor: 'emprendimiento', importe: y.valorProducto })
      t.evento(d, 'Solicitado', `${y.producto} para ${y.destinatario.nombre}`)
      if (abono && abono.importe > 0)
        manejadores.registrarPago(t, { ...abono, domicilioId: id, receptor: 'emprendimiento' })
      return d
    })
    t.avisar('central', `Nueva solicitud ${t.rotulo(lista)}.`, lista[0].id)
    return lista[0].id
  },

  pedirMovil(t, { recogida, producto, quienPaga }) {
    const u = t.rol('emprendimiento')
    exigir(!u.invitado, 'Solo un negocio registrado puede pedir un domiciliario sin decir a dónde va.')
    exigirTexto(recogida.direccion, 'La dirección de recogida')
    exigir(quienPaga === 'destinatario' || quienPaga === 'emprendimiento', 'Indica quién paga el domicilio.')
    const zona = zonaDe(t.db, recogida)
    exigir(zona, 'El punto de recogida está fuera de la zona de cobertura.')
    t.db.consecutivo.domicilio += 1
    const d: Domicilio = {
      id: t.ctx.nuevoId(), codigo: `DOM-${t.db.consecutivo.domicilio}`, destino: 'pendiente', emprendimientoId: u.id, referencia: '', producto: producto.trim() || 'Paquete', valorProducto: 0,
      destinatario: { nombre: 'Destino por definir', telefono: '' }, recogida, entrega: { ...recogida, direccion: 'La anota el domiciliario al recoger' }, zonaId: zona.id, indicaciones: '', quienPaga,
      estado: 'aceptado', cotizaciones: [], novedades: [], creado: t.ahora,
      codigoEntrega: String(parseInt(t.ctx.nuevoId().replace(/\D/g, '').slice(0, 8) || '0', 10) % 10000).padStart(4, '0'),
    }
    t.db.domicilios.push(d)
    t.evento(d, 'Solicitado', `${d.producto}, con destino por definir`)
    t.avisar('central', `${d.codigo}: ${t.emprendimiento(u.id).nombre} necesita un domiciliario. Listo para asignar.`, d.id)
    for (const m of t.db.moviles) if (!impedimentoMovil(t.db, m, t.ahora)) t.avisar(m.id, `Nuevo servicio disponible: ${d.codigo}.`)
    return d.id
  },

  completarEntrega(t, { domicilioId, destinatario, entrega, indicaciones, valorProducto }) {
    const d = t.domicilioAsignado(domicilioId)
    exigir(d.destino, `La entrega de ${d.codigo} la indicó quien lo pidió.`)
    exigir(d.estado === 'asignado', `El domicilio ${d.codigo} cambió de estado. Revisa la información actualizada.`)
    exigir(!t.db.pagos.some((p) => p.domicilioId === d.id && p.estado !== 'rechazado'), `${d.codigo} ya tiene un pago registrado. Llama a la central para corregirlo.`)
    exigirTexto(destinatario.nombre, 'El nombre del destinatario')
    exigir(destinatario.telefono.replace(/\D/g, '').length >= 7, 'Escribe un teléfono válido del destinatario.')
    exigirTexto(entrega.direccion, 'La dirección de entrega')
    exigirImporte(valorProducto, 'El valor del producto')
    const zona = zonaDe(t.db, entrega)
    exigir(zona, 'El punto de entrega está fuera de la zona de cobertura.')
    exigir(zona.tarifa > 0, `La zona ${zona.nombre} no tiene tarifa. Llama a la central.`)
    const corrige = !sinDestino(d)
    t.anularCargos(d)
    Object.assign(d, { destino: 'registrado', destinatario, entrega, indicaciones, valorProducto, zonaId: zona.id })
    const version = d.cotizaciones.length + 1
    d.cotizaciones.push({ version, importe: zona.tarifa, creada: t.ahora, vence: t.ahora, autorId: t.actor.id, respuesta: { acepta: true, actorId: d.emprendimientoId, fecha: t.ahora } })
    const base = { domicilioId: d.id, emprendimientoId: d.emprendimientoId }
    if (valorProducto > 0) t.cargo({ ...base, concepto: 'producto', deudor: 'destinatario', acreedor: 'emprendimiento', importe: valorProducto })
    t.cargo({ ...base, concepto: 'domicilio', deudor: d.quienPaga === 'emprendimiento' ? 'emprendimiento' : 'destinatario', acreedor: 'movil', importe: zona.tarifa })
    d.seguimiento ??= { token: t.ctx.nuevoId(), revocado: false, vence: 0 }
    d.seguimiento.vence = t.ahora + t.db.configuracion.vigenciaEnlaceHoras * HORA
    t.evento(d, corrige ? 'Entrega corregida' : 'Entrega anotada', `${entrega.direccion} · domicilio ${pesos(zona.tarifa)} · producto ${pesos(valorProducto)}`)
    t.auditar('Precio', `${d.codigo}: ${pesos(zona.tarifa)} por la zona ${zona.nombre}`)
    // Primero el dinero: es lo que el negocio debe comprobar.
    t.avisar(d.emprendimientoId, `${d.codigo}: cobramos ${pesos(valorProducto)} por el producto. Domicilio ${pesos(zona.tarifa)}. Va para ${destinatario.nombre}, en ${entrega.direccion}.`, d.id)
    t.avisar('central', `${d.codigo}: entrega ${corrige ? 'corregida' : 'anotada'}, zona ${zona.nombre}, ${pesos(zona.tarifa)}.`, d.id)
  },

  preferenciaCotizacion(t, { domicilioId, activar }) {
    const lista = porDecidirJuntas(t.db, t.domicilioPropio(domicilioId))
    exigir(lista.every((d) => d.estado === 'solicitado'), 'La central ya envió un precio. Revisa la cotización.')
    for (const d of lista) d.aceptarPrimeraCotizacion = activar
  },

  cotizar(t, { domicilioId, importe, otras = [] }) {
    const u = t.central('despacho')
    const importes = [{ domicilioId, importe }, ...otras]
    for (const x of importes) exigirImporte(x.importe, 'La cotización', 1)
    const lista = t.exigirTodas(t.domicilio(domicilioId), importes.map((x) => x.domicilioId), 'Cotiza')
    for (const d of lista) {
      const valor = importes.find((x) => x.domicilioId === d.id)!.importe
      exigir(!sinDestino(d), `${d.codigo} aún no tiene destino: el precio sale de la zona cuando el móvil lo anote.`)
      // RO03: cambiar el precio tras la aceptación exige una nueva autorización.
      if (d.estado === 'aceptado') t.anularCargos(d, (c) => c.concepto === 'domicilio')
      t.pasar(d, ['solicitado', 'cotizado', 'rechazado', 'aceptado'], 'cotizado')
      const version = d.cotizaciones.length + 1
      d.cotizaciones.push({
        version, importe: valor, creada: t.ahora, autorId: u.id, vence: t.ahora + t.db.configuracion.vigenciaCotizacionMin * 60_000,
      })
      t.evento(d, 'Cotizado', `${pesos(valor)} · versión ${version}`)
      t.auditar('Precio', `${d.codigo}: cotización v${version} por ${pesos(valor)}`)
    }
    t.soltarOfertas(lista, 'ya no está disponible.')
    const total = importes.reduce((s, x) => s + x.importe, 0)
    if (lista.every((d) => d.aceptarPrimeraCotizacion && d.cotizaciones.length === 1)) {
      const respuestas = lista.map((d) => ({ domicilioId: d.id, version: 1, parteEmprendimiento: Math.floor(cotizacionActual(d)!.importe / 2) }))
      const [primera, ...otras] = respuestas
      responderPrecio(t, lista[0], { ...primera, acepta: true, otras }, true)
      t.avisar(lista[0].emprendimientoId, `${t.rotulo(lista)}: cotización de ${pesos(total)} aceptada automáticamente.`, lista[0].id)
      return
    }
    t.avisar(lista[0].emprendimientoId, `${t.rotulo(lista)} cotizado en ${pesos(total)}. Acéptalo o recházalo.`, lista[0].id)
  },

  responderCotizacion(t, datos) {
    return responderPrecio(t, t.domicilioPropio(datos.domicilioId), datos)
  },

  ofertar(t, { domicilioId }) {
    const m = t.movil(t.rol('movil').id)
    const d = t.domicilio(domicilioId)
    exigir(d.estado === 'aceptado', 'Este servicio ya no está disponible.')
    const impedimento = impedimentoMovil(t.db, m, t.ahora)
    exigir(!impedimento, `No puedes ofertar: ${impedimento?.toLowerCase()}.`)
    if (t.db.ofertas.some((o) => o.domicilioId === d.id && o.movilId === m.id)) return
    const lista = porDecidirJuntas(t.db, d)
    for (const x of lista) t.db.ofertas.push({ id: t.ctx.nuevoId(), domicilioId: x.id, movilId: m.id, fecha: t.ahora })
    t.avisar('central', `${nombreMovil(t.db, m.id)} ofertó por ${t.rotulo(lista)}.`, lista[0].id)
  },
  retirarOferta(t, { domicilioId }) {
    const u = t.rol('movil')
    const d = t.db.domicilios.find((x) => x.id === domicilioId)
    const lista = d ? delEnvio(t.db, d) : []
    t.db.ofertas = t.db.ofertas.filter((o) => !(o.movilId === u.id && lista.some((x) => x.id === o.domicilioId)))
  },

  asignar(t, { domicilioId, movilId, asignacionPrevia, motivo }) {
    t.central('despacho')
    const una = t.domicilio(domicilioId)
    const previa = asignacionVigente(t.db, una.id)
    // Dos operadores que asignan a la vez: solo gana el primero.
    exigir((previa?.id ?? null) === asignacionPrevia, `Otra persona ya cambió la asignación de ${una.codigo}.`)
    exigir(previa?.movilId !== movilId, 'El servicio ya está asignado a ese móvil.')
    const m = t.movil(movilId)
    const impedimento = impedimentoMovil(t.db, m, t.ahora)
    exigir(!impedimento, `${nombreMovil(t.db, movilId)} no puede recibir el servicio: ${impedimento?.toLowerCase()}.`)
    // Un envío nunca se reparte entre dos móviles: pasa todo lo que falte por entregar.
    const lista = previa ? delEnvio(t.db, una).filter((x) => asignacionVigente(t.db, x.id)) : porDecidirJuntas(t.db, una)
    for (const x of lista) exigir(x === una || x.estado !== 'novedad', `Resuelve primero la novedad de ${x.codigo}.`)
    if (previa) {
      exigirTexto(motivo, 'El motivo de la reasignación')
      t.avisar(previa.movilId, `${t.rotulo(lista)} fue reasignado a otro móvil.`)
    }
    for (const d of lista) {
      const suya = asignacionVigente(t.db, d.id)
      if (suya) suya.cerrada = t.ahora
      // Una devolución sigue siendo devolución aunque cambie de móvil.
      if (d.estado !== 'devolucion_en_curso') t.pasar(d, previa ? ['asignado', 'recogido'] : ['aceptado'], 'asignado')
      t.db.asignaciones.push({ id: t.ctx.nuevoId(), domicilioId: d.id, movilId, fecha: t.ahora })
      t.evento(d, previa ? 'Reasignado' : 'Asignado', `${nombreMovil(t.db, movilId)}${previa ? ` · ${motivo.trim()}` : ''}`)
      t.auditar('Asignación', `${d.codigo} → ${nombreMovil(t.db, movilId)}${previa ? ` (antes ${nombreMovil(t.db, previa.movilId)}: ${motivo.trim()})` : ''}`)
    }
    // La plata que el anterior le adelantó al negocio se la repone quien recibe el paquete.
    const adelantos = lista.flatMap((d) => rendicionesVivas(t.db, d.id)).filter((r) => r.movilId !== movilId)
    if (adelantos.length) {
      const total = pesos(adelantos.reduce((s, r) => s + r.importe, 0))
      for (const r of adelantos) r.movilId = movilId
      t.avisar(previa!.movilId, `${nombreMovil(t.db, movilId)} te repone los ${total} que le pagaste al negocio por ${t.rotulo(lista)}.`)
      t.avisar(movilId, `Al recibir ${t.rotulo(lista)}, reponle a ${nombreMovil(t.db, previa!.movilId)} los ${total} que le pagó al negocio.`, lista[0].id)
    }
    t.soltarOfertas(lista, 'quedó con otro móvil.', movilId)
    t.avisar(movilId, `Te asignaron ${t.rotulo(lista)}.`, lista[0].id)
    t.avisar(una.emprendimientoId, `${t.rotulo(lista)} asignado a ${nombreMovil(t.db, movilId)}.`, lista[0].id)
  },

  recoger(t, { domicilioId, cobro, compra, pagaProducto }) {
    const una = t.domicilioAsignado(domicilioId)
    exigir(una.estado === 'asignado', `El domicilio ${una.codigo} cambió de estado. Revisa la información actualizada.`)
    exigir(!sinDestino(una), `Anota primero a dónde va ${una.codigo}.`)
    const lista = delEnvio(t.db, una).filter((x) => x.estado === 'asignado')
    const total = lista.reduce((s, d) => s + cobroAlRecoger(t.db, d), 0)
    if (total) exigir(cobro, `Cobra ${pesos(total)} a quien entrega el paquete.`)
    if (pagaProducto) {
      exigir(lista.some((d) => saldoProducto(t.db, d.id) > 0 && !productoAdelantado(t.db, d.id)), 'No hay que pagar nada por el producto.')
      for (const d of lista) exigir(!t.db.pagos.some((p) => p.domicilioId === d.id && p.estado === 'informado'), `${d.codigo} tiene un abono sin confirmar. Pide al negocio que lo confirme antes de pagarle.`)
    }
    if (compraPorRegistrar(t.db, una)) {
      exigirImporte(compra ?? 0, 'Lo que costó la compra', 1)
      exigir(compra! <= una.valorProducto, `La compra supera los ${pesos(una.valorProducto)} autorizados. Llama a quien la pidió.`)
      una.valorProducto = compra!
      t.cargo({ domicilioId: una.id, emprendimientoId: una.emprendimientoId, concepto: 'producto', deudor: 'destinatario', acreedor: 'movil', importe: compra! })
    }
    let pagado = 0
    for (const d of lista) {
      const importe = cobroAlRecoger(t.db, d)
      if (importe) {
        const p: Pago = {
          id: t.ctx.nuevoId(), domicilioId: d.id, tipo: 'recogida', importe, medio: cobro!.medio, receptor: 'movil', movilId: t.actor.id,
          referencia: '', estado: 'informado', aplicaciones: [], registradoPor: t.nombreActor(), fecha: t.ahora,
        }
        t.db.pagos.push(p)
        t.aplicarPago(p)
      }
      const producto = pagaProducto && !productoAdelantado(t.db, d.id) ? saldoProducto(t.db, d.id) : 0
      if (producto) t.rendir(d, t.actor.id, producto, 'recoger')
      pagado += producto
      t.pasar(d, ['asignado'], 'recogido')
      t.evento(d, 'Recogido', [d.tipo === 'compra' && `Compra de ${pesos(d.valorProducto)}`, importe && `Pagó ${pesos(importe)} al recoger`, producto && `El móvil le pagó ${pesos(producto)} al negocio`].filter(Boolean).join(' · '))
    }
    t.avisar(una.emprendimientoId, `${t.rotulo(lista)} fue recogido y va en camino.${pagado ? ` ${nombreMovil(t.db, t.actor.id)} dice que te pagó ${pesos(pagado)}: confírmalo.` : ''}`, lista[0].id)
  },

  entregar(t, { domicilioId, recaudos, prueba, nota }) {
    const d = t.domicilioAsignado(domicilioId)
    exigir(d.estado === 'recogido', `El domicilio ${d.codigo} debe estar recogido para entregarlo.`)
    t.exigirPrueba(d, prueba)
    const saldo = saldoDestinatario(t.db, d.id)
    const total = recaudos.reduce((s, r) => s + r.importe, 0)
    for (const r of recaudos) {
      exigirImporte(r.importe, 'Cada recaudo', 1)
      if (r.medio === 'efectivo') exigir(r.receptor === 'movil', 'El efectivo lo recibe el móvil.')
      else {
        exigir(r.receptor === 'movil' || r.receptor === 'emprendimiento', 'Indica quién recibió la transferencia.')
        if (r.receptor === 'emprendimiento') exigirTexto(r.referencia, 'La referencia de la transferencia')
      }
    }
    const alNegocio = recaudos.filter((r) => r.receptor === 'emprendimiento').reduce((s, r) => s + r.importe, 0)
    exigir(!alNegocio || !productoAdelantado(t.db, d.id), 'Ya le pagaste el producto al negocio: la transferencia debe llegarte a ti.')
    exigir(alNegocio <= saldoProducto(t.db, d.id), `Al negocio solo le transfieren el producto: ${pesos(saldoProducto(t.db, d.id))}. El domicilio te lo pagan a ti.`)
    exigir(total <= saldo, `El recaudo de ${pesos(total)} supera el saldo de ${pesos(saldo)}.`)
    exigir(total === saldo || nota.trim(), `Faltan ${pesos(saldo - total)} por recaudar. Explica el motivo para continuar.`)
    for (const r of recaudos) {
      const p: Pago = {
        ...r, id: t.ctx.nuevoId(), domicilioId: d.id, tipo: 'recaudo', movilId: t.actor.id, referencia: r.referencia.trim(),
        estado: 'informado', aplicaciones: [], registradoPor: t.nombreActor(), fecha: t.ahora,
      }
      t.db.pagos.push(p)
      if (r.receptor === 'movil') t.aplicarPago(p)
      else t.avisar(d.emprendimientoId, `Confirma si te llegaron ${pesos(p.importe)} por ${MEDIOS_TEXTO[p.medio]} de ${d.codigo}.`, d.id)
    }
    d.prueba = prueba
    t.pasar(d, ['recogido'], 'entregado')
    t.cerrar(d)
    const falta = saldo - total
    t.evento(d, 'Entregado', [total ? `Recaudo ${pesos(total)}` : 'Sin recaudo', falta ? `Faltaron ${pesos(falta)}: ${nota.trim()}` : nota.trim()].filter(Boolean).join(' · '), { inconsistencia: falta > 0 })
    t.avisar(d.emprendimientoId, `${d.codigo} fue entregado.`, d.id)
    t.avisar('central', falta ? `${d.codigo} entregado con faltante de ${pesos(falta)}.` : `${d.codigo} entregado.`, d.id)
  },

  reportarNovedad(t, { domicilioId, motivo, detalle }) {
    const d = t.domicilioAsignado(domicilioId)
    const previo = d.estado
    exigir(previo === 'asignado' || previo === 'recogido', `El domicilio ${d.codigo} no admite una novedad ahora.`)
    exigirTexto(detalle, 'El detalle de la novedad')
    t.pasar(d, ['asignado', 'recogido'], 'novedad')
    d.novedades.push({ id: t.ctx.nuevoId(), motivo, detalle: detalle.trim(), fecha: t.ahora, estadoPrevio: previo })
    t.evento(d, `Novedad (intento ${d.novedades.length})`, detalle.trim())
    t.avisar('central', `Novedad en ${d.codigo}: ${detalle.trim()}`, d.id)
    t.avisar(d.emprendimientoId, `Novedad en ${d.codigo}: ${detalle.trim()}`, d.id)
  },

  resolverNovedad(t, { domicilioId, decision, importe, nota }) {
    const u = t.central('despacho')
    const d = t.domicilio(domicilioId)
    exigir(d.estado === 'novedad', `El domicilio ${d.codigo} no tiene una novedad abierta.`)
    const n = d.novedades[d.novedades.length - 1]
    const movilId = asignacionVigente(t.db, d.id)!.movilId
    n.resolucion = { decision, fecha: t.ahora, actorId: u.id, nota: nota.trim() }
    if (decision === 'reintentar') {
      t.pasar(d, ['novedad'], n.estadoPrevio)
      t.evento(d, 'Nuevo intento autorizado', nota.trim())
      t.avisar(movilId, `${d.codigo}: la central autorizó un nuevo intento.`, d.id)
      return
    }
    exigirImporte(importe, 'El valor a cobrar')
    exigirTexto(nota, 'La nota')
    if (decision === 'cancelar') {
      exigir(n.estadoPrevio === 'asignado', 'El producto ya fue recogido: autoriza la devolución.')
      t.pasar(d, ['novedad'], 'cancelado')
      t.anularCargos(d)
      t.cobrarAEmprendimiento(d, 'cancelacion', importe)
      t.cerrar(d)
      t.evento(d, 'Cancelado', nota.trim())
      t.avisar(movilId, `${d.codigo} fue cancelado.${importe ? ` Cóbrale ${pesos(importe)} a ${nombreEmprendimiento(t.db, d.emprendimientoId)}.` : ''}`)
      t.avisar(d.emprendimientoId, `${d.codigo} fue cancelado por la central.${importe ? ` Págale ${pesos(importe)} a ${nombreMovil(t.db, movilId)}.` : ''}`, d.id)
      return
    }
    exigir(n.estadoPrevio === 'recogido', 'El producto no se ha recogido: no hay nada que devolver.')
    t.pasar(d, ['novedad'], 'devolucion_en_curso')
    d.devolucion = { importe }
    t.evento(d, 'Devolución autorizada', `${pesos(importe)} a cargo del emprendimiento · ${nota.trim()}`)
    t.avisar(movilId, `${d.codigo}: devuelve el producto al emprendimiento.`, d.id)
    t.avisar(d.emprendimientoId, `${d.codigo} será devuelto. Costo: ${pesos(importe)}.`, d.id)
  },

  confirmarDevolucion(t, { domicilioId, prueba }) {
    const d = t.domicilioAsignado(domicilioId)
    exigir(d.estado === 'devolucion_en_curso', `El domicilio ${d.codigo} no tiene una devolución en curso.`)
    exigir(prueba.tipo !== 'codigo', 'La devolución requiere foto o firma de quien recibe.')
    t.exigirPrueba(d, prueba)
    d.devolucion!.prueba = prueba
    const repuesto = cuentaDevolucion(t.db, d).producto
    for (const r of rendicionesVivas(t.db, d.id)) r.estado = 'devuelta'
    t.pasar(d, ['devolucion_en_curso'], 'devuelto')
    t.anularCargos(d)
    t.cobrarAEmprendimiento(d, 'devolucion', d.devolucion!.importe)
    t.cerrar(d)
    t.evento(d, 'Devuelto al emprendimiento', repuesto ? `El negocio repuso ${pesos(repuesto)} al móvil` : '')
    t.avisar(d.emprendimientoId, `${d.codigo}: el producto fue devuelto.`, d.id)
    t.avisar('central', `${d.codigo}: devolución terminada.`, d.id)
  },

  cancelar(t, { domicilioId, motivo, importe }) {
    const esCentral = t.actor.rol === 'central'
    if (esCentral) t.central('despacho')
    const d = esCentral ? t.domicilio(domicilioId) : t.domicilioPropio(domicilioId)
    exigirTexto(motivo, 'El motivo')
    exigirImporte(importe, 'El valor a cobrar')
    if (!esCentral) {
      exigir(d.estado !== 'asignado', 'Ya hay un móvil asignado: pide la cancelación a la central.')
      exigir(importe === 0, 'Solo la central puede fijar un cobro por cancelación.')
    }
    exigir(!['recogido', 'novedad', 'devolucion_en_curso'].includes(d.estado), 'El producto ya está con el móvil: gestiona una novedad.')
    const movilId = asignacionVigente(t.db, d.id)?.movilId
    exigir(!importe || movilId, 'Solo se cobra la cancelación cuando ya iba un domiciliario.')
    t.pasar(d, ['solicitado', 'cotizado', 'aceptado', 'rechazado', 'asignado'], 'cancelado')
    t.anularCargos(d)
    t.cobrarAEmprendimiento(d, 'cancelacion', importe)
    t.cerrar(d)
    t.evento(d, 'Cancelado', motivo.trim())
    if (movilId) t.avisar(movilId, `${d.codigo} fue cancelado.${importe ? ` Cóbrale ${pesos(importe)} a ${nombreEmprendimiento(t.db, d.emprendimientoId)}.` : ''}`)
    t.avisar(esCentral ? d.emprendimientoId : 'central', `${d.codigo} fue cancelado: ${motivo.trim()}${importe ? `. Págale ${pesos(importe)} a ${nombreMovil(t.db, movilId!)}.` : ''}`, d.id)
  },

  revocarEnlace(t, { domicilioId }) {
    const d = t.actor.rol === 'central' ? (t.central('despacho'), t.domicilio(domicilioId)) : t.domicilioPropio(domicilioId)
    exigir(d.seguimiento, 'El domicilio aún no tiene enlace.')
    d.seguimiento.revocado = true
    t.auditar('Enlace', `${d.codigo}: enlace de seguimiento revocado`)
  },
  renovarEnlace(t, { domicilioId }) {
    const d = t.actor.rol === 'central' ? (t.central('despacho'), t.domicilio(domicilioId)) : t.domicilioPropio(domicilioId)
    exigir(d.seguimiento && !ESTADOS_CERRADOS.includes(d.estado), 'Solo se renueva el enlace de un servicio activo.')
    d.seguimiento = { token: t.ctx.nuevoId(), revocado: false, vence: t.ahora + t.db.configuracion.vigenciaEnlaceHoras * HORA }
    t.auditar('Enlace', `${d.codigo}: enlace de seguimiento renovado`)
  },
  confirmarRecepcion(t, { token }) {
    const d = t.db.domicilios.find((x) => x.seguimiento?.token === token)
    exigir(d && !d.seguimiento!.revocado && d.seguimiento!.vence >= t.ahora, 'El enlace no es válido o venció.')
    exigir(d.estado === 'recogido' || d.estado === 'entregado', 'El domicilio aún no va en camino.')
    if (d.recepcionConfirmada) return
    d.recepcionConfirmada = t.ahora
    t.evento(d, 'Recepción confirmada por el destinatario', '', {}, 'Destinatario')
    t.avisar(d.emprendimientoId, `${d.codigo}: el destinatario confirmó la recepción.`, d.id)
  },
  calificar(t, { domicilioId, estrellas, comentario }) {
    const d = t.domicilioPropio(domicilioId)
    exigir(d.estado === 'entregado', 'Solo se califican servicios entregados.')
    exigir(Number.isInteger(estrellas) && estrellas >= 1 && estrellas <= 5, 'Elige entre 1 y 5 estrellas.')
    d.valoracion = { estrellas, comentario: comentario.trim(), fecha: t.ahora }
  },

  // --------------------------------------------------------------- Finanzas
  registrarPago(t, x) {
    const u = t.actor
    exigirImporte(x.importe, 'El pago', 1)
    const d = u.rol === 'central' ? t.domicilio(x.domicilioId) : t.domicilioPropio(x.domicilioId)
    exigir(d.estado !== 'cancelado' && d.estado !== 'devuelto', 'El servicio está cerrado y no admite pagos.')
    const posterior = d.estado === 'entregado'
    if (u.rol === 'central') exigir(tienePermiso(u, 'caja') || tienePermiso(u, 'despacho'), 'Tu perfil no tiene permiso para esta acción.')
    exigir(x.receptor === 'movil' || x.receptor === 'emprendimiento', 'Indica quién recibió el pago.')
    // El negocio anota lo que le llega a él; lo demás lo registra caja.
    if (posterior) { if (u.rol === 'central' || x.receptor !== 'emprendimiento') t.central('caja') }
    else exigir(x.receptor === 'emprendimiento', 'Antes de la entrega solo se registran abonos recibidos por el emprendimiento.')
    exigir(x.receptor !== 'emprendimiento' || !productoAdelantado(t.db, d.id), `El móvil ya le pagó al negocio el producto de ${d.codigo}: ese dinero le corresponde al móvil.`)
    if (x.medio !== 'efectivo') exigirTexto(x.referencia, 'La referencia del pago')
    const referencia = x.referencia.trim()
    exigir(
      !referencia || !t.db.pagos.some((p) => p.domicilioId === d.id && p.medio === x.medio && p.referencia === referencia && p.estado !== 'rechazado'),
      'Ya existe un pago con esa referencia para este domicilio.',
    )
    const p: Pago = {
      id: t.ctx.nuevoId(), domicilioId: d.id, tipo: posterior ? 'posterior' : 'abono', importe: x.importe, medio: x.medio,
      receptor: x.receptor, ...(x.receptor === 'movil' && { movilId: ultimoMovil(t.db, d.id) }), referencia, estado: 'informado', aplicaciones: [], registradoPor: t.nombreActor(), fecha: t.ahora,
    }
    t.db.pagos.push(p)
    if (x.confirmado) t.aplicarPago(p)
    t.evento(d, posterior ? 'Pago posterior' : 'Abono', `${pesos(p.importe)} · ${p.medio} · ${p.estado}`)
    return p.id
  },

  revisarPago(t, { pagoId, verificar }) {
    const u = t.actor
    const p = t.db.pagos.find((x) => x.id === pagoId)
    exigir(p, 'El pago no existe.')
    const d = u.rol === 'central' ? (t.central('caja'), t.domicilio(p.domicilioId)) : t.domicilioPropio(p.domicilioId)
    // El negocio confirma lo que le llega a él.
    if (u.rol !== 'central') exigir(p.receptor === 'emprendimiento', 'Este pago lo verifica la central.')
    exigir(p.estado === 'informado', 'El pago ya fue revisado.')
    if (verificar) {
      exigir(d.estado !== 'cancelado' && d.estado !== 'devuelto', 'El servicio está cerrado y no admite pagos.')
      t.aplicarPago(p)
    } else p.estado = 'rechazado'
    t.evento(d, verificar ? 'Pago verificado' : 'Pago rechazado', `${pesos(p.importe)} · ${p.medio} ${p.referencia}`)
    t.auditar('Pago', `${d.codigo}: ${pesos(p.importe)} ${p.medio} ${verificar ? 'verificado' : 'rechazado'}`)
    t.avisar(d.emprendimientoId, `${d.codigo}: pago de ${pesos(p.importe)} ${verificar ? 'verificado' : 'rechazado'}.`, d.id)
  },

  // El producto va del móvil al negocio, sin pasar por la central.
  pagarAlNegocio(t, { emprendimientoId, esperado }) {
    const u = t.rol('movil')
    const lista = porRendir(t.db, u.id).filter((x) => x.emprendimientoId === emprendimientoId)
    const total = lista.reduce((s, x) => s + x.importe, 0)
    exigir(total, 'No tienes plata por entregar a ese negocio.')
    exigir(total === esperado, 'El total cambió. Revísalo antes de confirmar.')
    for (const x of lista) t.rendir(t.domicilio(x.domicilioId), u.id, x.importe, 'despues')
    t.avisar(emprendimientoId, `${nombreMovil(t.db, u.id)} dice que te entregó ${pesos(total)}: confírmalo.`)
  },
  revisarRendicion(t, { rendicionIds, confirmar }) {
    const u = t.rol('emprendimiento')
    exigir(rendicionIds.length, 'Elige qué confirmar.')
    const lista = rendicionIds.map((id) => t.db.rendiciones.find((r) => r.id === id && r.emprendimientoId === u.id))
    for (const r of lista) {
      exigir(r, 'Ese dinero no existe.')
      exigir(r.estado === 'informada', 'Ese dinero ya fue revisado.')
      r.estado = confirmar ? 'confirmada' : 'rechazada'
      const d = t.domicilio(r.domicilioId)
      t.evento(d, confirmar ? 'Producto pagado al negocio' : 'El negocio no recibió el dinero', `${pesos(r.importe)} de ${nombreMovil(t.db, r.movilId)}`, { inconsistencia: !confirmar })
      const negocio = nombreEmprendimiento(t.db, u.id)
      t.avisar(r.movilId, confirmar ? `${negocio} confirmó los ${pesos(r.importe)} de ${r.codigo}.` : `${negocio} dice que no recibió los ${pesos(r.importe)} de ${r.codigo}.`)
      if (!confirmar) t.avisar('central', `${negocio} dice que no recibió los ${pesos(r.importe)} de ${r.codigo} que llevaba ${nombreMovil(t.db, r.movilId)}.`, r.domicilioId)
    }
  },

  // ----------------------------------------------------------- Cuota diaria
  // La maneja cualquier persona de la central.
  fijarCuota(t, { importe }) {
    t.rol('central')
    exigirImporte(importe, 'La cuota')
    t.auditar('Cuota', `Cuota diaria: de ${pesos(t.db.configuracion.cuotaDiaria)} a ${pesos(importe)}`)
    t.db.configuracion.cuotaDiaria = importe
  },
  pagarCuota(t, { medio, referencia }) {
    const u = t.rol('movil')
    const importe = t.db.configuracion.cuotaDiaria
    exigir(importe, 'Hoy no se cobra cuota.')
    const hoy = cuotaDeHoy(t.db, u.id, t.ahora)
    exigir(hoy?.estado !== 'pagada', 'La cuota de hoy ya está pagada.')
    exigir(hoy?.estado !== 'informada', 'Ya informaste el pago de hoy. La central lo está revisando.')
    if (medio !== 'efectivo') exigirTexto(referencia, 'La referencia')
    const id = t.ctx.nuevoId()
    t.db.cuotas.push({ id, movilId: u.id, dia: diaColombia(t.ahora), importe, medio, referencia: referencia.trim(), estado: 'informada', registradoPor: t.nombreActor(), fecha: t.ahora })
    t.avisar('central', `${nombreMovil(t.db, u.id)} informa que pagó la cuota de hoy: ${pesos(importe)}.`)
    return id
  },
  revisarCuota(t, { cuotaId, verificar }) {
    t.rol('central')
    const c = t.db.cuotas.find((x) => x.id === cuotaId)
    exigir(c, 'El pago no existe.')
    exigir(c.estado === 'informada', 'El pago ya fue revisado.')
    c.estado = verificar ? 'pagada' : 'rechazada'
    t.auditar('Cuota', `${nombreMovil(t.db, c.movilId)}: ${pesos(c.importe)} del ${c.dia} ${verificar ? 'verificada' : 'rechazada'}`)
    t.avisar(c.movilId, verificar ? 'La central confirmó tu cuota. Ya puedes recibir solicitudes.' : `La central no encontró tu pago de ${pesos(c.importe)}. Revísalo o llama.`)
  },
  habilitarMovil(t, { movilId, como, medio }) {
    t.rol('central')
    const m = t.movil(movilId)
    const nombre = nombreMovil(t.db, movilId), dia = diaColombia(t.ahora)
    const deHoy = t.db.cuotas.filter((c) => c.movilId === movilId && c.dia === dia)
    if (como === 'quitar') {
      exigir(deHoy.some((c) => c.estado === 'pagada' || c.estado === 'habilitada'), `${nombre} no tiene acceso hoy.`)
      for (const c of deHoy) if (c.estado !== 'informada') c.estado = 'rechazada'
      // Sigue con lo que lleva, pero no recibe nada nuevo.
      if (!tieneAcceso(t.db, movilId, t.ahora)) { m.disponible = false; t.db.ofertas = t.db.ofertas.filter((o) => o.movilId !== movilId) }
      t.auditar('Cuota', `${nombre}: acceso de hoy retirado`)
      t.avisar(movilId, 'La central retiró tu acceso de hoy. Llama si es un error.')
      return
    }
    const importe = como === 'pagada' ? t.db.configuracion.cuotaDiaria : 0
    exigir(como === 'sin_pago' || importe, 'Primero fija el valor de la cuota.')
    exigir(!deHoy.some((c) => c.estado === 'pagada'), `${nombre} ya pagó hoy.`)
    exigir(como === 'pagada' || !deHoy.some((c) => c.estado === 'habilitada'), `${nombre} ya está habilitado hoy.`)
    // Un pago informado y otro recibido en persona son el mismo: no se suman.
    if (como === 'pagada') for (const c of deHoy) if (c.estado === 'informada') c.estado = 'rechazada'
    t.db.cuotas.push({ id: t.ctx.nuevoId(), movilId, dia, importe, medio, referencia: '', estado: como === 'pagada' ? 'pagada' : 'habilitada', registradoPor: t.nombreActor(), fecha: t.ahora })
    t.auditar('Cuota', `${nombre}: ${como === 'pagada' ? `${pesos(importe)} del ${dia} recibida` : `habilitado sin pago el ${dia}`}`)
    t.avisar(movilId, como === 'pagada' ? 'La central recibió tu cuota de hoy. Ya puedes recibir solicitudes.' : 'La central te habilitó por hoy. Ya puedes recibir solicitudes.')
  },

  // ---------------------------------------------------------- Configuración
  guardarZona(t, { zonaId, zona }) {
    t.central('configuracion')
    exigirTexto(zona.nombre, 'El nombre de la zona')
    exigirImporte(zona.tarifa, 'La tarifa sugerida')
    exigir(zona.radioKm > 0 && zona.radioKm <= 50, 'El radio debe estar entre 0 y 50 km.')
    if (zonaId) {
      const z = t.db.zonas.find((y) => y.id === zonaId)
      exigir(z, 'La zona no existe.')
      Object.assign(z, zona)
    } else t.db.zonas.push({ ...zona, id: t.ctx.nuevoId() })
    t.auditar('Zona', `${zona.nombre}: ${pesos(zona.tarifa)}, ${zona.radioKm} km, ${zona.activa ? 'activa' : 'inactiva'}`)
  },
  guardarConfiguracion(t, c) {
    t.central('configuracion')
    exigir(Number.isInteger(c.limitePorMovil) && c.limitePorMovil >= 1 && c.limitePorMovil <= 20, 'El límite por móvil debe estar entre 1 y 20.')
    exigir(Number.isInteger(c.vigenciaCotizacionMin) && c.vigenciaCotizacionMin >= 1, 'La vigencia de la cotización no es válida.')
    exigir(Number.isInteger(c.vigenciaEnlaceHoras) && c.vigenciaEnlaceHoras >= 1, 'La vigencia del enlace no es válida.')
    exigir(/^\d\d:\d\d$/.test(c.abre) && /^\d\d:\d\d$/.test(c.cierra) && c.abre < c.cierra, 'El horario no es válido.')
    t.db.configuracion = { limitePorMovil: c.limitePorMovil, vigenciaCotizacionMin: c.vigenciaCotizacionMin, vigenciaEnlaceHoras: c.vigenciaEnlaceHoras, abre: c.abre, cierra: c.cierra, cuotaDiaria: t.db.configuracion.cuotaDiaria }
    t.auditar('Configuración', `Límite ${c.limitePorMovil}, cotización ${c.vigenciaCotizacionMin} min, enlace ${c.vigenciaEnlaceHoras} h, horario ${c.abre}–${c.cierra}`)
  },
  enviarNota(t, { domicilioId, segundos, audio }) {
    const u = t.rol('movil')
    const d = domicilioId ? t.domicilioAsignado(domicilioId) : undefined
    exigir(Number.isInteger(segundos) && segundos >= 1 && segundos <= SEGUNDOS_NOTA, 'La nota debe durar entre 1 segundo y 1 minuto.')
    exigir(audio.length <= 1_500_000 && /^data:audio\/(webm|mp4|ogg|wav);base64,[A-Za-z0-9+/]+=*$/.test(audio), 'No se pudo leer la nota de voz. Grábala de nuevo.')
    const notas = (t.db.notas ?? []).filter((n) => n.fecha >= t.ahora - 30 * 86_400_000)
    exigir(notas.filter((n) => n.movilId === u.id && n.fecha > t.ahora - 3_600_000).length < 30, 'Enviaste muchas notas seguidas. Espera un momento o llama a la central.')
    const id = t.ctx.nuevoId()
    t.db.notas = [...notas, { id, movilId: u.id, domicilioId: d?.id, segundos, fecha: t.ahora, audio }]
    t.avisar('central', `Nota de voz de ${nombreMovil(t.db, u.id)}${d ? ` · ${d.codigo}` : ''}`, d?.id)
    return id
  },
  oirNota(t, { notaId }) {
    t.central('despacho')
    const n = t.db.notas?.find((x) => x.id === notaId)
    exigir(n, 'La nota de voz ya no existe.')
    n.oida ??= t.ahora
  },
  marcarLeidas(t) {
    const u = t.actor
    const para = u.rol === 'central' ? 'central' : u.id
    for (const n of t.db.notificaciones) if (n.para === para) n.leida = true
  },
}

/** Aplica un comando. Repetir el mismo id devuelve el resultado original sin duplicar efectos. */
export function ejecutar(db: Db, comando: Comando, ctx: Contexto): { db: Db; resultado: string | null } {
  if (comando.id in db.procesados) return { db, resultado: db.procesados[comando.id] }
  const borrador = structuredClone(db)
  const manejador = manejadores[comando.tipo] as Manejador<TipoComando>
  const resultado = manejador(new Transaccion(borrador, ctx, comando.capturado), comando.datos) ?? null
  // La ubicación ya descarta posiciones viejas por hora de captura; no hace falta recordarla.
  if (comando.tipo !== 'enviarUbicacion') borrador.procesados[comando.id] = resultado
  return { db: borrador, resultado }
}
