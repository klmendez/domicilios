// Modelo de datos de la demostración. Los nombres siguen el modelo entidad-relación
// de la especificación v1.0 (secciones 5 y 8). Importes en COP enteros; fechas en ms.

export type Rol = 'central' | 'movil' | 'emprendimiento'
export type Subrol = 'administracion' | 'despacho' | 'caja'
export type EstadoCuenta = 'pendiente' | 'aprobada' | 'rechazada' | 'suspendida'

export interface Usuario {
  id: string
  /** Nombre para iniciar sesión, cuando hay servidor. */
  usuario?: string
  nombre: string
  correo: string
  telefono: string
  rol: Rol
  subrol?: Subrol
  /** Pide sin haber creado una cuenta: paga en el momento. */
  invitado?: boolean
  estado: EstadoCuenta
  motivoEstado?: string
  creado: number
}

export interface Punto {
  direccion: string
  lat: number
  lng: number
}

export type TipoDocumento = 'licencia' | 'soat'
export interface DocumentoMovil {
  tipo: TipoDocumento
  numero: string
  vence: number
  estado: 'en_revision' | 'aprobado' | 'rechazado'
}

export interface Ubicacion {
  lat: number
  lng: number
  precision: number
  capturada: number
  recibida: number
  /** Grados desde el norte, solo si el dispositivo lo informa. */
  rumbo?: number
  /** Posición generada por el simulador de la demo: siempre se rotula en pantalla. */
  simulada: boolean
}

/** Comparte id con su Usuario. */
export interface Movil {
  id: string
  codigo: string
  identificacion: string
  placa: string
  documentos: DocumentoMovil[]
  disponible: boolean
  ubicacion?: Ubicacion
}

export interface DireccionFrecuente extends Punto {
  id: string
  etiqueta: string
}

/** Comparte id con su Usuario. */
export interface Emprendimiento {
  id: string
  nombre: string
  punto: Punto
  direcciones: DireccionFrecuente[]
}

export type EstadoDomicilio =
  | 'solicitado'
  | 'cotizado'
  | 'aceptado'
  | 'asignado'
  | 'recogido'
  | 'entregado'
  | 'rechazado'
  | 'cancelado'
  | 'novedad'
  | 'devolucion_en_curso'
  | 'devuelto'

/** Un envío normal no lleva tipo. */
export type TipoServicio = 'compra' | 'vuelta'
export type QuienPaga = 'destinatario' | 'emprendimiento' | 'mixto'

export interface Cotizacion {
  version: number
  importe: number
  creada: number
  vence: number
  autorId: string
  respuesta?: { acepta: boolean; actorId: string; fecha: number; motivo?: string }
}

export type TipoPrueba = 'foto' | 'firma' | 'codigo'
export interface Prueba {
  tipo: TipoPrueba
  /** Imagen en data URL, o el código verificado. */
  valor: string
}

export type MotivoNovedad = 'cliente_ausente' | 'direccion_errada' | 'cliente_rechaza' | 'otro'
export interface Novedad {
  id: string
  motivo: MotivoNovedad
  detalle: string
  fecha: number
  estadoPrevio: 'asignado' | 'recogido'
  resolucion?: { decision: 'reintentar' | 'devolver' | 'cancelar'; fecha: number; actorId: string; nota: string }
}

export interface Seguimiento {
  token: string
  vence: number
  revocado: boolean
}

export interface Domicilio {
  id: string
  codigo: string
  aceptarPrimeraCotizacion?: boolean
  /** Lo comparten las entregas de un mismo envío: una recogida, un móvil, hasta 5 destinos. */
  envioId?: string
  tipo?: TipoServicio
  /** Pedido solo con la recogida: el domiciliario anota la entrega. Ausente si se pidió completo. */
  destino?: 'pendiente' | 'registrado'
  emprendimientoId: string
  // Datos del pedido comercial
  referencia: string
  producto: string
  /** En una compra: lo máximo autorizado, y al recogerla lo que costó. */
  valorProducto: number
  destinatario: { nombre: string; telefono: string }
  // Servicio logístico
  recogida: Punto
  entrega: Punto
  zonaId: string
  indicaciones: string
  quienPaga: QuienPaga
  estado: EstadoDomicilio
  cotizaciones: Cotizacion[]
  novedades: Novedad[]
  prueba?: Prueba
  devolucion?: { importe: number; prueba?: Prueba }
  codigoEntrega: string
  seguimiento?: Seguimiento
  recepcionConfirmada?: number
  valoracion?: { estrellas: number; comentario: string; fecha: number }
  creado: number
  cerrado?: number
}

export interface Oferta {
  id: string
  domicilioId: string
  movilId: string
  fecha: number
}

export interface Asignacion {
  id: string
  domicilioId: string
  movilId: string
  fecha: number
  /** Ausente mientras la asignación está vigente. */
  cerrada?: number
}

export interface Evento {
  id: string
  domicilioId: string
  titulo: string
  detalle: string
  actor: string
  fecha: number
  /** Hora en el dispositivo cuando la acción se guardó sin conexión. */
  capturado?: number
  inconsistencia?: boolean
}

export type ConceptoCargo = 'producto' | 'domicilio' | 'devolucion' | 'cancelacion'
export interface Cargo {
  id: string
  domicilioId?: string
  emprendimientoId: string
  concepto: ConceptoCargo
  deudor: 'destinatario' | 'emprendimiento'
  /** El producto es del negocio. El domicilio, y lo que el móvil compró con su plata, son del móvil. */
  acreedor: 'emprendimiento' | 'movil'
  importe: number
  fecha: number
  anulado: boolean
}

export type Medio = 'efectivo' | 'nequi' | 'daviplata' | 'transferencia'
export type Receptor = 'movil' | 'emprendimiento'

export interface Pago {
  id: string
  domicilioId: string
  /** 'recogida': el domicilio que paga quien envía, al entregar el paquete. No reduce el saldo de quien recibe. */
  tipo: 'abono' | 'recaudo' | 'posterior' | 'recogida'
  importe: number
  medio: Medio
  receptor: Receptor
  movilId?: string
  referencia: string
  estado: 'informado' | 'verificado' | 'rechazado'
  aplicaciones: { cargoId: string; importe: number }[]
  registradoPor: string
  fecha: number
}

/** El pase del día de un móvil. Es lo único que cobra la central. */
export interface Cuota {
  id: string
  movilId: string
  /** AAAA-MM-DD en Colombia. */
  dia: string
  /** Cero cuando la central lo dejó trabajar sin pagar. */
  importe: number
  medio: Medio
  referencia: string
  /** Con 'pagada' o 'habilitada' le llegan solicitudes ese día. */
  estado: 'informada' | 'pagada' | 'habilitada' | 'rechazada'
  registradoPor: string
  fecha: number
}

/** Plata de un producto que el móvil le dio al negocio. No pasa por la central. */
export interface Rendicion {
  id: string
  domicilioId: string
  codigo: string
  movilId: string
  emprendimientoId: string
  importe: number
  /** 'recoger': la puso de su bolsillo antes de entregar. 'despues': ya la había cobrado. */
  momento: 'recoger' | 'despues'
  estado: 'informada' | 'confirmada' | 'rechazada' | 'devuelta'
  fecha: number
}
/** Lo que un móvil cobró por productos y todavía le debe a un negocio. */
export interface PorRendir {
  domicilioId: string
  codigo: string
  emprendimientoId: string
  negocio: string
  telefono: string
  direccion: string
  importe: number
}

export interface Zona {
  id: string
  nombre: string
  lat: number
  lng: number
  radioKm: number
  tarifa: number
  activa: boolean
}

export interface Configuracion {
  limitePorMovil: number
  vigenciaCotizacionMin: number
  vigenciaEnlaceHoras: number
  abre: string
  cierra: string
  /** Lo que paga cada móvil por el día para recibir solicitudes. En cero no se cobra. */
  cuotaDiaria: number
}

/** De un móvil para la central. Con servidor, el audio se pide aparte al oírla. */
export interface NotaVoz {
  id: string
  movilId: string
  domicilioId?: string
  segundos: number
  fecha: number
  /** Cuándo la oyó la central. */
  oida?: number
  audio?: string
}
export interface Notificacion {
  id: string
  /** 'central' o el id del móvil / emprendimiento. */
  para: string
  texto: string
  domicilioId?: string
  fecha: number
  leida: boolean
}

export interface RegistroAuditoria {
  id: string
  fecha: number
  actor: string
  accion: string
  detalle: string
}

/** Lo único que ve un móvil antes de que le asignen el servicio (RF09). */
export interface ResumenServicio {
  id: string
  codigo: string
  zona: string
  negocio: string
  recogida: Punto
  /** Solo la zona y un punto aproximado: la dirección aparece al asignarse. */
  destino: { zona: string; lat: number; lng: number }
  /** Todas las entregas del envío; la primera es `destino`. */
  destinos: { zona: string; lat: number; lng: number }[]
  tipo?: TipoServicio
  /** Aún no se sabe a dónde va: `destino` es el sector de la recogida y no hay tarifa. */
  sinDestino?: boolean
  /** Lo máximo que tendría que pagar el móvil en la tienda. */
  compra?: number
  /** Lo que se cobra por el producto: el negocio puede pedirlo al recoger. */
  cobra?: number
  distanciaKm: number
  /** De la última ubicación del móvil a la recogida, en línea recta y a 100 m. Null si no la comparte. */
  aRecogidaKm: number | null
  tarifa: number
  ofertado: boolean
}
/** Servicio que ya no lleva el móvil: sin datos personales (RF10). */
export interface ServicioTerminado {
  id: string
  domicilioId: string
  codigo: string
  estado: EstadoDomicilio
  zona: string
  cerrada: number
  recaudado: number
  /** Lo que le quedó al móvil: el domicilio o la devolución. */
  ganado: number
}

export interface Db {
  version: number
  consecutivo: { domicilio: number; movil: number }
  configuracion: Configuracion
  zonas: Zona[]
  usuarios: Usuario[]
  moviles: Movil[]
  emprendimientos: Emprendimiento[]
  domicilios: Domicilio[]
  ofertas: Oferta[]
  asignaciones: Asignacion[]
  eventos: Evento[]
  cargos: Cargo[]
  pagos: Pago[]
  cuotas: Cuota[]
  rendiciones: Rendicion[]
  notificaciones: Notificacion[]
  /** No existe en los datos que un equipo guardó antes de esta función. */
  notas?: NotaVoz[]
  auditoria: RegistroAuditoria[]
  /** Resultado por id de comando: hace idempotentes los reintentos. */
  procesados: Record<string, string | null>
  /** Presente cuando los datos vienen recortados del servidor: listas que un móvil no puede calcular por sí mismo. */
  alcance?: { ofertables: ResumenServicio[]; historial: ServicioTerminado[]; porRendir?: PorRendir[] }
}

// ---------------------------------------------------------------- Comandos

export interface RecaudoEntrada {
  medio: Medio
  importe: number
  receptor: Receptor
  referencia: string
}

/** Lo propio de cada entrega; la recogida es una sola para todo el envío. */
export interface EntregaEntrada {
  referencia: string
  producto: string
  valorProducto: number
  destinatario: { nombre: string; telefono: string }
  entrega: Punto
  indicaciones: string
  quienPaga: QuienPaga
  abono?: { importe: number; medio: Medio; referencia: string; confirmado: boolean }
}

export interface Comandos {
  registrarCuenta:
    | { rol: 'emprendimiento'; nombre: string; correo: string; telefono: string; negocio: string; punto: Punto }
    | {
        rol: 'movil'
        nombre: string
        correo: string
        telefono: string
        identificacion: string
        placa: string
        licencia: { numero: string; vence: number }
        soat: { numero: string; vence: number }
      }
  registrarInvitado: { nombre: string; telefono: string; punto: Punto }
  cambiarEstadoCuenta: { usuarioId: string; estado: 'aprobada' | 'rechazada' | 'suspendida'; motivo: string }
  cambiarSubrol: { usuarioId: string; subrol: Subrol }
  actualizarDocumento: { tipo: TipoDocumento; numero: string; vence: number }
  revisarDocumento: { movilId: string; tipo: TipoDocumento; aprobar: boolean }
  cambiarDisponibilidad: { disponible: boolean }
  enviarUbicacion: { lat: number; lng: number; precision: number; capturada: number; simulada: boolean; rumbo?: number }
  guardarDireccion: { etiqueta: string; punto: Punto }
  borrarDireccion: { direccionId: string }

  preferenciaCotizacion: { domicilioId: string; activar: boolean }
  crearDomicilio: EntregaEntrada & { aceptarPrimeraCotizacion?: boolean; emprendimientoId: string; recogida: Punto; tipo?: TipoServicio; otras?: EntregaEntrada[] }
  /** Un negocio pide un domiciliario sin decir a dónde va. Acepta de antemano la tarifa de la zona de entrega. */
  pedirMovil: { recogida: Punto; producto: string; quienPaga: 'destinatario' | 'emprendimiento' }
  /** El domiciliario asignado anota la entrega, o la corrige antes de recoger. */
  completarEntrega: { domicilioId: string; destinatario: { nombre: string; telefono: string }; entrega: Punto; indicaciones: string; valorProducto: number }
  /** `otras`: las demás entregas del mismo envío. Se cotizan y se responden juntas. */
  cotizar: { domicilioId: string; importe: number; otras?: { domicilioId: string; importe: number }[] }
  responderCotizacion: {
    domicilioId: string
    version: number
    acepta: boolean
    /** Parte del domicilio a cargo del emprendimiento; obligatoria si el pago es mixto. */
    parteEmprendimiento?: number
    motivo?: string
    otras?: { domicilioId: string; version: number; parteEmprendimiento?: number }[]
  }
  ofertar: { domicilioId: string }
  retirarOferta: { domicilioId: string }
  asignar: { domicilioId: string; movilId: string; asignacionPrevia: string | null; motivo: string }
  recoger: {
    domicilioId: string
    /** Cómo le pagaron el domicilio al móvil, si lo paga quien envía. El importe lo pone el sistema. */
    cobro?: { medio: Medio }
    /** El móvil le paga el producto al negocio de una vez y lo recupera al entregar. */
    pagaProducto?: boolean
    /** Lo que costó la compra. */
    compra?: number
  }
  entregar: { domicilioId: string; recaudos: RecaudoEntrada[]; prueba: Prueba; nota: string }
  reportarNovedad: { domicilioId: string; motivo: MotivoNovedad; detalle: string }
  resolverNovedad: {
    domicilioId: string
    decision: 'reintentar' | 'devolver' | 'cancelar'
    importe: number
    nota: string
  }
  confirmarDevolucion: { domicilioId: string; prueba: Prueba }
  cancelar: { domicilioId: string; motivo: string; importe: number }
  revocarEnlace: { domicilioId: string }
  renovarEnlace: { domicilioId: string }
  confirmarRecepcion: { token: string }
  calificar: { domicilioId: string; estrellas: number; comentario: string }

  registrarPago: {
    domicilioId: string
    importe: number
    medio: Medio
    receptor: Receptor
    referencia: string
    confirmado: boolean
  }
  revisarPago: { pagoId: string; verificar: boolean }
  /** Un negocio confirma, o no, la plata que un móvil dice haberle dado. */
  revisarRendicion: { rendicionIds: string[]; confirmar: boolean }
  /** El móvil entrega al negocio lo que cobró por sus productos. `esperado` es el total que vio. */
  pagarAlNegocio: { emprendimientoId: string; esperado: number }

  /** El móvil informa que pagó el día. */
  pagarCuota: { medio: Medio; referencia: string }
  revisarCuota: { cuotaId: string; verificar: boolean }
  /** La central recibe el pago en persona, lo deja trabajar sin pagar o le retira el acceso de hoy. */
  habilitarMovil: { movilId: string; como: 'pagada' | 'sin_pago' | 'quitar'; medio: Medio }
  fijarCuota: { importe: number }

  guardarZona: { zonaId: string | null; zona: Omit<Zona, 'id'> }
  guardarConfiguracion: Omit<Configuracion, 'cuotaDiaria'>
  enviarNota: { domicilioId?: string; segundos: number; audio: string }
  oirNota: { notaId: string }
  marcarLeidas: Record<string, never>
}

export type TipoComando = keyof Comandos
export interface Comando<K extends TipoComando = TipoComando> {
  id: string
  tipo: K
  datos: Comandos[K]
  /** Hora del dispositivo si se guardó sin conexión. */
  capturado?: number
}
