// Motor de reglas de negocio (RO01–RO12, RFN01–RFN12).
// Función pura: recibe el estado y un comando, y devuelve el estado nuevo o lanza ErrorDominio.
// Cada comando equivale a una transacción de servidor: o se aplica entero o no se aplica.
import {
  ESTADOS_CERRADOS, asignacionVigente, cargosDestinatario, cotizacionActual, impedimentoMovil,
  movimientosPendientes, nombreContraparte, nombreMovil, saldoCargo, saldoDestinatario, tienePermiso, zonaDe,
  type Permiso,
} from './consultas'
import type {
  Cargo, Comando, Comandos, Db, Domicilio, EstadoDomicilio, Evento, Movimiento, Pago, Prueba, TipoComando, Usuario,
} from './tipos'

export class ErrorDominio extends Error {}

export interface Contexto {
  /** Usuario autenticado, o null para acciones públicas (registro y enlace de seguimiento). */
  actorId: string | null
  ahora: number
  nuevoId: () => string
}

const HORA = 3_600_000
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
  existeContraparte(tipo: 'movil' | 'emprendimiento', id: string) {
    if (tipo === 'movil') this.movil(id)
    else this.emprendimiento(id)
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
  movimiento(m: Pick<Movimiento, 'contraparte' | 'contraparteId' | 'concepto' | 'importe' | 'domicilioId'>) {
    if (m.importe !== 0) this.db.movimientos.push({ ...m, id: this.ctx.nuevoId(), fecha: this.ahora })
  }
  /** Cargo del emprendimiento con la central, que entra a su próxima liquidación. */
  cobrarAEmprendimiento(emprendimientoId: string, concepto: Cargo['concepto'], texto: string, importe: number, domicilioId?: string, periodo?: string) {
    if (importe === 0) return
    this.cargo({ emprendimientoId, domicilioId, concepto, deudor: 'emprendimiento', acreedor: 'central', importe, periodo })
    this.movimiento({ contraparte: 'emprendimiento', contraparteId: emprendimientoId, concepto: texto, importe, domicilioId })
  }
  /** Quien se ofreció y no lo lleva se entera: no debe quedarse esperando. */
  soltarOfertas(d: Domicilio, texto: string, menos?: string) {
    for (const o of this.db.ofertas) if (o.domicilioId === d.id && o.movilId !== menos) this.avisar(o.movilId, texto)
    this.db.ofertas = this.db.ofertas.filter((o) => o.domicilioId !== d.id)
  }
  cerrarAsignacion(d: Domicilio) {
    const a = asignacionVigente(this.db, d.id)
    if (a) a.cerrada = this.ahora
  }
  cerrar(d: Domicilio) {
    this.cerrarAsignacion(d)
    this.soltarOfertas(d, `${d.codigo} ya no está disponible.`)
    d.cerrado = this.ahora
    // El enlace deja de servir poco después de terminar el servicio.
    if (d.seguimiento) d.seguimiento.vence = Math.min(d.seguimiento.vence, this.ahora + 2 * HORA)
  }

  /** Aplica un pago verificado a los cargos del destinatario y genera los movimientos que origina. */
  aplicarPago(p: Pago) {
    const d = this.domicilio(p.domicilioId)
    let cargos = cargosDestinatario(this.db, d.id)
    // RFN04: un abono previo solo reduce el saldo del producto.
    if (p.tipo === 'abono') cargos = cargos.filter((c) => c.concepto === 'producto')
    // Primero lo que se debe al propio receptor, para reducir los cruces de dinero.
    const prioridad = (c: Cargo) => (p.receptor === 'central') === (c.acreedor === 'central') ? 0 : 1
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
      if (c.acreedor === 'emprendimiento' && p.receptor !== 'emprendimiento')
        this.movimiento({ contraparte: 'emprendimiento', contraparteId: d.emprendimientoId, concepto: `Producto recaudado ${d.codigo}`, importe: -importe, domicilioId: d.id })
      if (c.acreedor === 'central' && p.receptor === 'emprendimiento')
        this.movimiento({ contraparte: 'emprendimiento', contraparteId: d.emprendimientoId, concepto: `Domicilio recibido por el emprendimiento ${d.codigo}`, importe, domicilioId: d.id })
    }
    p.aplicaciones = aplicaciones
    p.estado = 'verificado'
    if (p.receptor === 'movil')
      this.movimiento({ contraparte: 'movil', contraparteId: p.movilId!, concepto: `Efectivo recaudado ${d.codigo}`, importe: p.importe, domicilioId: d.id })
  }

  exigirPrueba(d: Domicilio, p: Prueba) {
    exigir(p.valor, 'Registra una prueba para continuar.')
    if (p.tipo === 'codigo') exigir(p.valor === d.codigoEntrega, 'El código no coincide con el del destinatario.')
    else exigir(p.valor.startsWith('data:image/'), 'La prueba debe ser una imagen.')
  }
}

type Manejador<K extends TipoComando> = (t: Transaccion, datos: Comandos[K]) => string | void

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
    exigirTexto(x.producto, 'El producto')
    exigirTexto(x.destinatario.nombre, 'El nombre del destinatario')
    exigir(x.destinatario.telefono.replace(/\D/g, '').length >= 7, 'Escribe un teléfono válido del destinatario.')
    exigirTexto(x.recogida.direccion, 'La dirección de recogida')
    exigirTexto(x.entrega.direccion, 'La dirección de entrega')
    exigirImporte(x.valorProducto, 'El valor del producto')
    exigir(zonaDe(t.db, x.recogida), 'El punto de recogida está fuera de la zona de cobertura.')
    const zona = zonaDe(t.db, x.entrega)
    exigir(zona, 'El punto de entrega está fuera de la zona de cobertura.')

    const id = t.ctx.nuevoId()
    t.db.consecutivo.domicilio += 1
    const { abono, ...datos } = x
    const d: Domicilio = {
      ...datos, id, codigo: `DOM-${t.db.consecutivo.domicilio}`, zonaId: zona.id, estado: 'solicitado',
      cotizaciones: [], novedades: [], creado: t.ahora,
      codigoEntrega: String(parseInt(t.ctx.nuevoId().replace(/\D/g, '').slice(0, 8) || '0', 10) % 10000).padStart(4, '0'),
    }
    t.db.domicilios.push(d)
    if (x.valorProducto > 0)
      t.cargo({ domicilioId: id, emprendimientoId: x.emprendimientoId, concepto: 'producto', deudor: 'destinatario', acreedor: 'emprendimiento', importe: x.valorProducto })
    t.evento(d, 'Solicitado', `${x.producto} para ${x.destinatario.nombre}`)
    if (abono && abono.importe > 0)
      manejadores.registrarPago(t, { ...abono, domicilioId: id, receptor: 'emprendimiento' })
    t.avisar('central', `Nueva solicitud ${d.codigo}.`, id)
    return id
  },

  cotizar(t, { domicilioId, importe }) {
    const u = t.central('despacho')
    exigirImporte(importe, 'La cotización', 1)
    const d = t.domicilio(domicilioId)
    // RO03: cambiar el precio tras la aceptación exige una nueva autorización.
    if (d.estado === 'aceptado') t.anularCargos(d, (c) => c.concepto === 'domicilio')
    t.pasar(d, ['solicitado', 'cotizado', 'rechazado', 'aceptado'], 'cotizado')
    t.soltarOfertas(d, `${d.codigo} ya no está disponible.`)
    const version = d.cotizaciones.length + 1
    d.cotizaciones.push({
      version, importe, creada: t.ahora, autorId: u.id, vence: t.ahora + t.db.configuracion.vigenciaCotizacionMin * 60_000,
    })
    t.evento(d, 'Cotizado', `${pesos(importe)} · versión ${version}`)
    t.auditar('Precio', `${d.codigo}: cotización v${version} por ${pesos(importe)}`)
    t.avisar(d.emprendimientoId, `${d.codigo} cotizado en ${pesos(importe)}. Acéptalo o recházalo.`, d.id)
  },

  responderCotizacion(t, { domicilioId, version, acepta, parteEmprendimiento, motivo }) {
    const d = t.domicilioPropio(domicilioId)
    exigir(d.estado === 'cotizado', `El domicilio ${d.codigo} no tiene una cotización por responder.`)
    const c = cotizacionActual(d)!
    exigir(c.version === version, 'La cotización cambió. Revisa el nuevo valor.')
    c.respuesta = { acepta, actorId: t.actor.id, fecha: t.ahora, motivo }
    if (!acepta) {
      t.pasar(d, ['cotizado'], 'rechazado')
      t.evento(d, 'Cotización rechazada', motivo ?? '')
      t.avisar('central', `${d.codigo}: cotización rechazada.`, d.id)
      return
    }
    exigir(c.vence >= t.ahora, 'La cotización venció. Pide una nueva a la central.')
    const parte = d.quienPaga === 'emprendimiento' ? c.importe : d.quienPaga === 'destinatario' ? 0 : parteEmprendimiento
    exigir(parte !== undefined, 'Indica cuánto paga cada parte.')
    exigirImporte(parte, 'La parte del emprendimiento')
    exigir(parte <= c.importe, 'La parte del emprendimiento no puede superar el valor del domicilio.')
    const base = { domicilioId: d.id, emprendimientoId: d.emprendimientoId, concepto: 'domicilio', acreedor: 'central' } as const
    if (c.importe - parte > 0) t.cargo({ ...base, deudor: 'destinatario', importe: c.importe - parte })
    if (parte > 0) t.cargo({ ...base, deudor: 'emprendimiento', importe: parte })
    t.pasar(d, ['cotizado'], 'aceptado')
    d.seguimiento ??= { token: t.ctx.nuevoId(), revocado: false, vence: 0 }
    d.seguimiento.vence = t.ahora + t.db.configuracion.vigenciaEnlaceHoras * HORA
    t.evento(d, 'Cotización aceptada', `${pesos(c.importe)}: destinatario ${pesos(c.importe - parte)}, emprendimiento ${pesos(parte)}`)
    t.avisar('central', `${d.codigo} aceptado: listo para asignar.`, d.id)
    for (const m of t.db.moviles) if (!impedimentoMovil(t.db, m, t.ahora)) t.avisar(m.id, `Nuevo servicio disponible: ${d.codigo}.`)
  },

  ofertar(t, { domicilioId }) {
    const m = t.movil(t.rol('movil').id)
    const d = t.domicilio(domicilioId)
    exigir(d.estado === 'aceptado', 'Este servicio ya no está disponible.')
    const impedimento = impedimentoMovil(t.db, m, t.ahora)
    exigir(!impedimento, `No puedes ofertar: ${impedimento?.toLowerCase()}.`)
    if (t.db.ofertas.some((o) => o.domicilioId === d.id && o.movilId === m.id)) return
    t.db.ofertas.push({ id: t.ctx.nuevoId(), domicilioId: d.id, movilId: m.id, fecha: t.ahora })
    t.avisar('central', `${nombreMovil(t.db, m.id)} ofertó por ${d.codigo}.`, d.id)
  },
  retirarOferta(t, { domicilioId }) {
    const u = t.rol('movil')
    t.db.ofertas = t.db.ofertas.filter((o) => !(o.domicilioId === domicilioId && o.movilId === u.id))
  },

  asignar(t, { domicilioId, movilId, asignacionPrevia, motivo }) {
    t.central('despacho')
    const d = t.domicilio(domicilioId)
    const previa = asignacionVigente(t.db, d.id)
    // Dos operadores que asignan a la vez: solo gana el primero.
    exigir((previa?.id ?? null) === asignacionPrevia, `Otra persona ya cambió la asignación de ${d.codigo}.`)
    exigir(previa?.movilId !== movilId, 'El servicio ya está asignado a ese móvil.')
    const m = t.movil(movilId)
    const impedimento = impedimentoMovil(t.db, m, t.ahora)
    exigir(!impedimento, `${nombreMovil(t.db, movilId)} no puede recibir el servicio: ${impedimento?.toLowerCase()}.`)
    if (previa) {
      exigirTexto(motivo, 'El motivo de la reasignación')
      previa.cerrada = t.ahora
      t.avisar(previa.movilId, `${d.codigo} fue reasignado a otro móvil.`)
    }
    // Una devolución sigue siendo devolución aunque cambie de móvil.
    if (d.estado !== 'devolucion_en_curso') t.pasar(d, previa ? ['asignado', 'recogido'] : ['aceptado'], 'asignado')
    t.db.asignaciones.push({ id: t.ctx.nuevoId(), domicilioId: d.id, movilId, fecha: t.ahora })
    t.soltarOfertas(d, `${d.codigo} quedó con otro móvil.`, movilId)
    t.evento(d, previa ? 'Reasignado' : 'Asignado', `${nombreMovil(t.db, movilId)}${previa ? ` · ${motivo.trim()}` : ''}`)
    t.auditar('Asignación', `${d.codigo} → ${nombreMovil(t.db, movilId)}${previa ? ` (antes ${nombreMovil(t.db, previa.movilId)}: ${motivo.trim()})` : ''}`)
    t.avisar(movilId, `Te asignaron ${d.codigo}.`, d.id)
    t.avisar(d.emprendimientoId, `${d.codigo} asignado a ${nombreMovil(t.db, movilId)}.`, d.id)
  },

  recoger(t, { domicilioId }) {
    const d = t.domicilioAsignado(domicilioId)
    t.pasar(d, ['asignado'], 'recogido')
    t.evento(d, 'Recogido')
    t.avisar(d.emprendimientoId, `${d.codigo} fue recogido y va en camino.`, d.id)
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
        exigir(r.receptor !== 'movil', 'Las transferencias deben llegar a la central o al emprendimiento.')
        exigirTexto(r.referencia, 'La referencia de la transferencia')
      }
    }
    exigir(total <= saldo, `El recaudo de ${pesos(total)} supera el saldo de ${pesos(saldo)}.`)
    exigir(total === saldo || nota.trim(), `Faltan ${pesos(saldo - total)} por recaudar. Explica el motivo para continuar.`)
    for (const r of recaudos) {
      const p: Pago = {
        ...r, id: t.ctx.nuevoId(), domicilioId: d.id, tipo: 'recaudo', movilId: t.actor.id, referencia: r.referencia.trim(),
        estado: 'informado', aplicaciones: [], registradoPor: t.nombreActor(), fecha: t.ahora,
      }
      t.db.pagos.push(p)
      if (r.receptor === 'movil') t.aplicarPago(p)
      else t.avisar('central', `Verifica la transferencia de ${pesos(p.importe)} de ${d.codigo}.`, d.id)
    }
    for (const c of t.db.cargos)
      if (c.domicilioId === d.id && c.concepto === 'domicilio' && c.deudor === 'emprendimiento' && !c.anulado)
        t.movimiento({ contraparte: 'emprendimiento', contraparteId: d.emprendimientoId, concepto: `Domicilio a cargo ${d.codigo}`, importe: c.importe, domicilioId: d.id })
    const acuerdo = t.emprendimiento(d.emprendimientoId).acuerdo
    if (acuerdo?.activo && acuerdo.comisionPct && acuerdo.baseComision) {
      const base = acuerdo.baseComision === 'producto' ? d.valorProducto : cotizacionActual(d)!.importe
      t.cobrarAEmprendimiento(d.emprendimientoId, 'comision', `Comisión ${d.codigo}`, Math.round((base * acuerdo.comisionPct) / 100), d.id)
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
      t.cobrarAEmprendimiento(d.emprendimientoId, 'cancelacion', `Cancelación ${d.codigo}`, importe, d.id)
      t.cerrar(d)
      t.evento(d, 'Cancelado', nota.trim())
      t.avisar(movilId, `${d.codigo} fue cancelado.`)
      t.avisar(d.emprendimientoId, `${d.codigo} fue cancelado por la central.`, d.id)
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
    t.pasar(d, ['devolucion_en_curso'], 'devuelto')
    t.anularCargos(d)
    t.cobrarAEmprendimiento(d.emprendimientoId, 'devolucion', `Devolución ${d.codigo}`, d.devolucion!.importe, d.id)
    t.cerrar(d)
    t.evento(d, 'Devuelto al emprendimiento')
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
    t.pasar(d, ['solicitado', 'cotizado', 'aceptado', 'rechazado', 'asignado'], 'cancelado')
    t.anularCargos(d)
    t.cobrarAEmprendimiento(d.emprendimientoId, 'cancelacion', `Cancelación ${d.codigo}`, importe, d.id)
    t.cerrar(d)
    t.evento(d, 'Cancelado', motivo.trim())
    if (movilId) t.avisar(movilId, `${d.codigo} fue cancelado.`)
    t.avisar(esCentral ? d.emprendimientoId : 'central', `${d.codigo} fue cancelado: ${motivo.trim()}`, d.id)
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
    if (posterior) t.central('caja')
    else exigir(x.receptor === 'emprendimiento', 'Antes de la entrega solo se registran abonos recibidos por el emprendimiento.')
    if (x.medio !== 'efectivo') exigirTexto(x.referencia, 'La referencia del pago')
    const referencia = x.referencia.trim()
    exigir(
      !referencia || !t.db.pagos.some((p) => p.domicilioId === d.id && p.medio === x.medio && p.referencia === referencia && p.estado !== 'rechazado'),
      'Ya existe un pago con esa referencia para este domicilio.',
    )
    const p: Pago = {
      id: t.ctx.nuevoId(), domicilioId: d.id, tipo: posterior ? 'posterior' : 'abono', importe: x.importe, medio: x.medio,
      receptor: x.receptor, referencia, estado: 'informado', aplicaciones: [], registradoPor: t.nombreActor(), fecha: t.ahora,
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
    // El emprendimiento confirma sus abonos; los recaudos del servicio los concilia caja.
    if (u.rol !== 'central') exigir(p.tipo === 'abono', 'Este pago lo verifica la central.')
    exigir(p.estado === 'informado', 'El pago ya fue revisado.')
    if (verificar) {
      exigir(d.estado !== 'cancelado' && d.estado !== 'devuelto', 'El servicio está cerrado y no admite pagos.')
      t.aplicarPago(p)
    } else p.estado = 'rechazado'
    t.evento(d, verificar ? 'Pago verificado' : 'Pago rechazado', `${pesos(p.importe)} · ${p.medio} ${p.referencia}`)
    t.auditar('Pago', `${d.codigo}: ${pesos(p.importe)} ${p.medio} ${verificar ? 'verificado' : 'rechazado'}`)
    t.avisar(d.emprendimientoId, `${d.codigo}: pago de ${pesos(p.importe)} ${verificar ? 'verificado' : 'rechazado'}.`, d.id)
  },

  informarEntregaDinero(t, x) {
    const u = t.rol('movil')
    exigirImporte(x.importe, 'La entrega', 1)
    if (x.medio !== 'efectivo') exigirTexto(x.referencia, 'La referencia')
    const id = t.ctx.nuevoId()
    t.db.entregas.push({ ...x, referencia: x.referencia.trim(), id, movilId: u.id, estado: 'informado', fecha: t.ahora })
    t.avisar('central', `${nombreMovil(t.db, u.id)} informa una entrega de ${pesos(x.importe)}.`)
    return id
  },
  revisarEntregaDinero(t, { entregaId, verificar }) {
    t.central('caja')
    const e = t.db.entregas.find((x) => x.id === entregaId)
    exigir(e, 'La entrega no existe.')
    exigir(e.estado === 'informado', 'La entrega ya fue revisada.')
    e.estado = verificar ? 'verificado' : 'rechazado'
    if (verificar) t.movimiento({ contraparte: 'movil', contraparteId: e.movilId, concepto: `Entrega de dinero (${e.medio})`, importe: -e.importe })
    t.auditar('Caja', `${nombreMovil(t.db, e.movilId)}: entrega de ${pesos(e.importe)} ${e.estado}`)
    t.avisar(e.movilId, `Tu entrega de ${pesos(e.importe)} fue ${verificar ? 'verificada' : 'rechazada'}.`)
  },

  registrarAjuste(t, { contraparte, contraparteId, importe, motivo }) {
    t.central('caja')
    exigir(Number.isSafeInteger(importe) && importe !== 0, 'El ajuste debe ser un valor en pesos distinto de cero.')
    exigirTexto(motivo, 'El motivo')
    t.existeContraparte(contraparte, contraparteId)
    t.movimiento({ contraparte, contraparteId, concepto: `Ajuste: ${motivo.trim()}`, importe })
    t.auditar('Ajuste', `${nombreContraparte(t.db, contraparte, contraparteId)}: ${importe < 0 ? '−' : '+'}${pesos(importe)} (${motivo.trim()})`)
  },

  liquidar(t, x) {
    const u = t.central('caja')
    t.existeContraparte(x.contraparte, x.contraparteId)
    exigirImporte(x.pagado, 'El valor pagado')
    if (x.contraparte === 'movil')
      exigir(!t.db.entregas.some((e) => e.movilId === x.contraparteId && e.estado === 'informado'), 'Revisa primero las entregas de dinero informadas por el móvil.')
    const movimientos = movimientosPendientes(t.db, x.contraparte, x.contraparteId, x.desde, x.hasta)
    exigir(movimientos.length, 'No hay movimientos por liquidar en ese período.')
    const esperado = movimientos.reduce((s, m) => s + m.importe, 0)
    exigir(esperado === x.esperado, 'Hay movimientos nuevos. Revisa el total antes de confirmar.')
    const diferencia = x.pagado - Math.abs(esperado)
    if (diferencia) exigirTexto(x.nota, 'La explicación de la diferencia')
    t.db.consecutivo.liquidacion += 1
    const codigo = `LIQ-${String(t.db.consecutivo.liquidacion).padStart(3, '0')}`
    const id = t.ctx.nuevoId()
    for (const m of movimientos) m.liquidacionId = id
    t.db.liquidaciones.push({
      id, codigo, contraparte: x.contraparte, contraparteId: x.contraparteId, desde: x.desde, hasta: x.hasta,
      esperado, pagado: x.pagado, diferencia, nota: x.nota.trim(), autorId: u.id, fecha: t.ahora,
    })
    // RFN09: la diferencia no se descuenta sola; queda como saldo pendiente visible.
    t.movimiento({
      contraparte: x.contraparte, contraparteId: x.contraparteId, concepto: `Diferencia pendiente de ${codigo}`,
      importe: esperado - (esperado < 0 ? -x.pagado : x.pagado),
    })
    t.auditar('Liquidación', `${codigo} ${nombreContraparte(t.db, x.contraparte, x.contraparteId)}: esperado ${pesos(esperado)}, pagado ${pesos(x.pagado)}`)
    t.avisar(x.contraparteId, `${codigo} emitida${diferencia ? ` con diferencia de ${pesos(diferencia)}` : ''}.`)
    return id
  },

  guardarAcuerdo(t, { emprendimientoId, acuerdo }) {
    t.central('configuracion')
    const e = t.emprendimiento(emprendimientoId)
    const { mensualidad, comisionPct, baseComision, activo } = acuerdo
    if (mensualidad !== null) exigirImporte(mensualidad, 'La mensualidad')
    if (comisionPct !== null) exigir(comisionPct >= 0 && comisionPct <= 100, 'La comisión debe estar entre 0 y 100 %.')
    // CU12: con reglas incompletas no se activa el cobro.
    if (activo) {
      exigir(mensualidad || comisionPct, 'Define una mensualidad o una comisión antes de activar.')
      exigir(!comisionPct || baseComision, 'Define sobre qué valor se calcula la comisión antes de activar.')
    }
    e.acuerdo = { mensualidad, comisionPct, baseComision, activo, vigenteDesde: t.ahora }
    t.auditar('Acuerdo', `${e.nombre}: mensualidad ${mensualidad === null ? 'sin definir' : pesos(mensualidad)}, comisión ${comisionPct ?? 'sin definir'}${comisionPct ? ` % sobre ${baseComision}` : ''}, ${activo ? 'activo' : 'inactivo'}`)
  },
  cobrarMensualidad(t, { emprendimientoId, periodo }) {
    t.central('caja')
    exigir(/^\d{4}-(0[1-9]|1[0-2])$/.test(periodo), 'El período no es válido.')
    const e = t.emprendimiento(emprendimientoId)
    exigir(e.acuerdo?.activo && e.acuerdo.mensualidad, 'El emprendimiento no tiene una mensualidad activa.')
    exigir(!t.db.cargos.some((c) => c.emprendimientoId === e.id && c.concepto === 'mensualidad' && c.periodo === periodo), 'La mensualidad de ese período ya fue cobrada.')
    t.cobrarAEmprendimiento(e.id, 'mensualidad', `Mensualidad ${periodo}`, e.acuerdo.mensualidad, undefined, periodo)
    t.auditar('Mensualidad', `${e.nombre}: ${periodo} por ${pesos(e.acuerdo.mensualidad)}`)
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
    t.db.configuracion = { ...c }
    t.auditar('Configuración', `Límite ${c.limitePorMovil}, cotización ${c.vigenciaCotizacionMin} min, enlace ${c.vigenciaEnlaceHoras} h, horario ${c.abre}–${c.cierra}`)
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
