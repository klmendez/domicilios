// El servidor y la demo deben comportarse igual: se lanza la misma secuencia de acciones
// al azar (muchas inválidas a propósito) contra los dos y se compara todo.
import { expect } from 'vitest'
import { asignacionVigente, cobroAlRecoger, delEnvio, historialMovil, porDecidirJuntas, porRendir, productoAdelantado, rendicionesVivas, saldoDestinatario, saldoProducto, serviciosOfertables, vistaPublica } from '../src/dominio/consultas'
import { ErrorDominio, ejecutar } from '../src/dominio/motor'
import { IMAGEN_FICTICIA, PUNTOS } from '../src/dominio/semilla'
import type { Comando, Comandos, Db, TipoComando } from '../src/dominio/tipos'
import { DIA, escenario, llamar } from './servidor'

const FOTO = { tipo: 'foto' as const, valor: IMAGEN_FICTICIA }
export const LISTAS = ['zonas', 'usuarios', 'moviles', 'emprendimientos', 'domicilios', 'ofertas', 'asignaciones', 'eventos', 'cargos', 'pagos', 'cuotas', 'rendiciones', 'notificaciones', 'auditoria'] as const

/** Cambia cada identificador por su lugar en la lista y quita los campos vacíos. */
function normal(original: Db): unknown {
  // El historial de avisos y auditoría que se entrega tiene un tope.
  const db: Db = { ...original, notificaciones: original.notificaciones.filter((n) => n.para === 'central').slice(-60), auditoria: original.auditoria.slice(-1000), procesados: {} }
  const nombres = new Map<string, string>()
  for (const l of LISTAS) db[l].forEach((x, i) => nombres.set(x.id, `${l}#${i}`))
  for (const [i, d] of db.domicilios.entries()) {
    d.novedades.forEach((n, j) => nombres.set(n.id, `novedad#${i}.${j}`))
    if (d.seguimiento) nombres.set(d.seguimiento.token, `enlace#${i}`)
    if (d.envioId && !nombres.has(d.envioId)) nombres.set(d.envioId, `envio#${i}`)
  }
  for (const [i, e] of db.emprendimientos.entries()) e.direcciones.forEach((d, j) => nombres.set(d.id, `direccion#${i}.${j}`))
  const limpiar = (x: unknown, clave = ''): unknown => {
    if (typeof x === 'string') return clave === 'codigoEntrega' || clave === 'valor' ? '' : (nombres.get(x) ?? x)
    if (Array.isArray(x)) return x.map((y) => limpiar(y))
    if (x && typeof x === 'object')
      return Object.fromEntries(Object.entries(x).filter(([k, v]) => v !== undefined && v !== null && v !== false && !['usuario', 'consecutivo', 'procesados', 'ahora', 'version', 'alcance'].includes(k)).map(([k, v]) => [k, limpiar(v, k)]))
    return x
  }
  return limpiar(db)
}

function azar(semilla: number) {
  let s = semilla
  const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32)
  return { si: (p: number) => r() < p, entero: (a: number, b: number) => a + Math.floor(r() * (b - a + 1)), uno: <T>(x: readonly T[]): T => x[Math.floor(r() * x.length)] }
}

export async function comparar(semilla: number) {
  const { pg, leer, admin, despacho, caja, negocios: fijos, invitado, moviles } = await escenario()
  const negocios = [...fijos, invitado]
  const z = azar(semilla)
  let db: Db = { ...(await leer(admin)), alcance: undefined, procesados: {} }
  const [{ n: consecutivoD }] = (await pg.query<{ n: number }>("select valor n from public.consecutivos where nombre = 'domicilio'")).rows
  db.consecutivo = { domicilio: consecutivoD, movil: 3 }
  // leer() no entrega los códigos de entrega ni los avisos de los demás: se completan aparte.
  for (const { id, codigo_entrega } of (await pg.query<{ id: string; codigo_entrega: string }>('select id, codigo_entrega from public.domicilios')).rows) db.domicilios.find((d) => d.id === id)!.codigoEntrega = codigo_entrega
  const avisosPrevios = db.notificaciones.length
  const alServidor = new Map<string, string>()
  let aceptados = 0, rechazados = 0
  const vistos = new Set<string>()

  async function lanzar<K extends TipoComando>(actor: string, tipo: K, datos: Comandos[K]) {
    const id = crypto.randomUUID()
    const enviados = JSON.parse(JSON.stringify(datos), (_k, v) => (typeof v === 'string' ? (alServidor.get(v) ?? v) : v))
    let deServidor: string | null = null, deDemo: string | null = null, ahora = 0
    const antes = db
    try { ({ ahora } = await llamar(pg, actor, 'ejecutar', { id, tipo, datos: enviados })) } catch (e) { deServidor = (e as Error).message; ahora = Date.now() }
    try { db = ejecutar(db, { id, tipo, datos } as Comando, { actorId: actor, ahora, nuevoId: () => crypto.randomUUID() }).db } catch (e) { if (!(e instanceof ErrorDominio)) throw e; deDemo = e.message }
    expect(deServidor, `${tipo} ${JSON.stringify(datos).slice(0, 300)}`).toBe(deDemo)
    vistos.add(`${tipo}${deDemo ? '✗' : '✓'}`)
    if (deDemo) { rechazados++; return }
    aceptados++
    // Empareja los identificadores que creó cada lado.
    const s = await leer(admin)
    if (tipo === 'crearDomicilio' || tipo === 'pedirMovil') for (let j = antes.domicilios.length; j < db.domicilios.length; j++) await pg.query('update public.domicilios set codigo_entrega = $1 where id = $2', [db.domicilios[j].codigoEntrega, s.domicilios[j].id])
    for (const l of ['domicilios', 'pagos', 'cuotas', 'rendiciones', 'asignaciones', 'zonas'] as const) if (db[l].length !== antes[l].length) db[l].forEach((x, i) => alServidor.set(x.id, s[l][i].id))
    expect(normal(s), tipo).toEqual(normal(db))
  }

  // La cuota del día: sin pagarla o sin que la central habilite, no hay solicitudes.
  await lanzar(moviles[0], 'pagarCuota', { medio: 'efectivo', referencia: '' })
  await lanzar(caja, 'habilitarMovil', { movilId: moviles[0], como: 'pagada', medio: 'efectivo' })
  await lanzar(moviles[0], 'fijarCuota', { importe: 100 })
  await lanzar(despacho, 'fijarCuota', { importe: 5000 })
  await lanzar(moviles[0], 'cambiarDisponibilidad', { disponible: true })
  await lanzar(moviles[0], 'pagarCuota', { medio: 'nequi', referencia: '' })
  await lanzar(moviles[0], 'pagarCuota', { medio: 'nequi', referencia: 'Q1' })
  await lanzar(moviles[0], 'pagarCuota', { medio: 'nequi', referencia: 'Q2' })
  await lanzar(moviles[0], 'revisarCuota', { cuotaId: db.cuotas[0].id, verificar: true })
  await lanzar(caja, 'revisarCuota', { cuotaId: db.cuotas[0].id, verificar: false })
  await lanzar(moviles[0], 'pagarCuota', { medio: 'nequi', referencia: 'Q3' })
  await lanzar(despacho, 'revisarCuota', { cuotaId: db.cuotas[1].id, verificar: true })
  await lanzar(caja, 'revisarCuota', { cuotaId: db.cuotas[1].id, verificar: true })
  await lanzar(caja, 'habilitarMovil', { movilId: moviles[1], como: 'quitar', medio: 'efectivo' })
  await lanzar(caja, 'habilitarMovil', { movilId: moviles[1], como: 'sin_pago', medio: 'efectivo' })
  await lanzar(caja, 'habilitarMovil', { movilId: moviles[1], como: 'sin_pago', medio: 'efectivo' })
  await lanzar(moviles[2], 'pagarCuota', { medio: 'efectivo', referencia: '' })
  await lanzar(admin, 'habilitarMovil', { movilId: moviles[2], como: 'pagada', medio: 'efectivo' })
  await lanzar(admin, 'habilitarMovil', { movilId: moviles[2], como: 'pagada', medio: 'efectivo' })
  for (const m of moviles) await lanzar(m, 'cambiarDisponibilidad', { disponible: true })
  // Un domiciliario pedido sin destino, de principio a fin: no se deja a la suerte.
  const [local] = fijos, [lleva] = moviles, fuera = { direccion: 'Lejos', lat: 4.6, lng: -74 }
  await lanzar(local, 'pedirMovil', { recogida: fuera, producto: '', quienPaga: 'destinatario' })
  await lanzar(local, 'pedirMovil', { recogida: PUNTOS.centro, producto: '', quienPaga: 'destinatario' })
  const suelto = db.domicilios.at(-1)!.id
  const anotada = { domicilioId: suelto, destinatario: { nombre: 'Beto', telefono: '000 000 0300' }, entrega: PUNTOS.sur, indicaciones: '', valorProducto: 40000 }
  await lanzar(despacho, 'cotizar', { domicilioId: suelto, importe: 5000 })
  await lanzar(lleva, 'completarEntrega', anotada)
  await lanzar(lleva, 'ofertar', { domicilioId: suelto })
  await lanzar(despacho, 'asignar', { domicilioId: suelto, movilId: lleva, asignacionPrevia: null, motivo: '' })
  await lanzar(lleva, 'recoger', { domicilioId: suelto })
  await lanzar(lleva, 'completarEntrega', { ...anotada, entrega: fuera })
  await lanzar(lleva, 'completarEntrega', anotada)
  await lanzar(lleva, 'completarEntrega', { ...anotada, entrega: PUNTOS.norte, valorProducto: 20000 })
  await lanzar(lleva, 'recoger', { domicilioId: suelto })
  await lanzar(lleva, 'completarEntrega', anotada)
  await lanzar(lleva, 'entregar', { domicilioId: suelto, recaudos: [], prueba: { tipo: 'codigo', valor: '' }, nota: '' })
  await lanzar(lleva, 'entregar', { domicilioId: suelto, recaudos: [{ medio: 'efectivo', importe: saldoDestinatario(db, suelto) - 1000, receptor: 'movil', referencia: '' }], prueba: FOTO, nota: 'Faltó un billete' })
  await lanzar(caja, 'registrarPago', { domicilioId: suelto, importe: 1000, medio: 'efectivo', receptor: 'movil', referencia: '', confirmado: true })
  expect(db.domicilios.at(-1)!.estado).toBe('entregado')
  // El producto cobrado va del móvil al negocio, que lo confirma.
  await lanzar(lleva, 'pagarAlNegocio', { emprendimientoId: local, esperado: 1 })
  await lanzar(lleva, 'pagarAlNegocio', { emprendimientoId: local, esperado: 20000 })
  await lanzar(lleva, 'pagarAlNegocio', { emprendimientoId: local, esperado: 20000 })
  await lanzar(fijos[1], 'revisarRendicion', { rendicionIds: [db.rendiciones[0].id], confirmar: true })
  await lanzar(local, 'revisarRendicion', { rendicionIds: [db.rendiciones[0].id], confirmar: false })
  await lanzar(lleva, 'pagarAlNegocio', { emprendimientoId: local, esperado: 20000 })
  await lanzar(local, 'revisarRendicion', { rendicionIds: [db.rendiciones[1].id], confirmar: true })
  // Contraentrega: el móvil lo paga al recoger, el paquete cambia de manos y termina devuelto.
  const contra = async () => {
    await lanzar(local, 'pedirMovil', { recogida: PUNTOS.centro, producto: 'Torta', quienPaga: 'emprendimiento' })
    const id = db.domicilios.at(-1)!.id
    await lanzar(despacho, 'asignar', { domicilioId: id, movilId: lleva, asignacionPrevia: null, motivo: '' })
    await lanzar(lleva, 'completarEntrega', { ...anotada, domicilioId: id })
    await lanzar(lleva, 'recoger', { domicilioId: id, pagaProducto: true })
    await lanzar(lleva, 'recoger', { domicilioId: id, cobro: { medio: 'nequi' }, pagaProducto: true })
    return id
  }
  const entregado = await contra(), devuelto = await contra()
  await lanzar(lleva, 'entregar', { domicilioId: entregado, recaudos: [{ medio: 'nequi', importe: 40000, receptor: 'emprendimiento', referencia: 'X' }], prueba: FOTO, nota: '' })
  await lanzar(lleva, 'entregar', { domicilioId: entregado, recaudos: [{ medio: 'nequi', importe: 40000, receptor: 'movil', referencia: '' }], prueba: FOTO, nota: '' })
  await lanzar(despacho, 'asignar', { domicilioId: devuelto, movilId: moviles[1], asignacionPrevia: asignacionVigente(db, devuelto)!.id, motivo: 'Pinchazo' })
  await lanzar(moviles[1], 'recoger', { domicilioId: devuelto, pagaProducto: true })
  await lanzar(moviles[1], 'recoger', { domicilioId: devuelto })
  await lanzar(moviles[1], 'reportarNovedad', { domicilioId: devuelto, motivo: 'cliente_rechaza', detalle: 'No la quiso' })
  await lanzar(despacho, 'resolverNovedad', { domicilioId: devuelto, decision: 'devolver', importe: 9000, nota: 'Ok' })
  await lanzar(moviles[1], 'confirmarDevolucion', { domicilioId: devuelto, prueba: FOTO })
  for (let i = 0; i < 420; i++) {
    const d = db.domicilios.length ? z.uno(db.domicilios.slice(-12)) : undefined
    const dueno = d && (z.si(0.93) ? d.emprendimientoId : z.uno(negocios))
    const operador = z.si(0.93) ? despacho : z.uno([caja, admin, negocios[0], moviles[0]])
    const cajero = z.si(0.93) ? caja : z.uno([despacho, admin])
    const vigente = d && asignacionVigente(db, d.id)
    const quien = vigente && z.si(0.95) ? vigente.movilId : z.uno(moviles)
    const accion = z.entero(0, 20)
    if (!d || accion === 0) {
      const e = z.uno(negocios)
      const conAbono = z.si(0.4)
      const otra = (j: number) => ({ referencia: '', producto: z.si(0.97) ? `Caja ${j}` : '', valorProducto: z.uno([0, 30000]), destinatario: { nombre: `Persona ${j}`, telefono: '000 000 0200' }, entrega: z.uno(Object.values(PUNTOS)), indicaciones: '', quienPaga: z.uno(['destinatario', 'emprendimiento', 'mixto'] as const), ...(z.si(0.2) && { abono: { importe: 10000, medio: 'efectivo' as const, referencia: '', confirmado: true } }) })
      if (z.si(0.2)) { await lanzar(z.si(0.95) ? e : operador, 'pedirMovil', { recogida: z.si(0.95) ? z.uno(Object.values(PUNTOS)) : { direccion: 'Lejos', lat: 4.6, lng: -74 }, producto: z.uno(['Sobre', ' ']), quienPaga: z.uno(['destinatario', 'emprendimiento'] as const) }); continue }
      if (e === invitado && z.si(0.6)) {
        const tipo = z.uno(['compra', 'compra', 'vuelta'] as const)
        await lanzar(e, 'crearDomicilio', { emprendimientoId: e, tipo, referencia: '', producto: 'Leche', valorProducto: tipo === 'compra' ? z.uno([25000, 25000, 0]) : z.uno([0, 0, 5000]), destinatario: { nombre: 'Rosa', telefono: '000 000 0020' }, recogida: PUNTOS.centro, entrega: PUNTOS.sur, indicaciones: '', quienPaga: z.uno(['destinatario', 'destinatario', 'emprendimiento'] as const), ...(z.si(0.1) && { otras: [otra(1)] }) })
        continue
      }
      await lanzar(z.si(0.8) ? e : operador, 'crearDomicilio', {
        emprendimientoId: e, referencia: `R${i}`, producto: z.si(0.95) ? 'Torta' : ' ', valorProducto: z.uno([0, 50000, 1234567, 20000]), destinatario: { nombre: 'Ana', telefono: '000 000 0100' },
        recogida: z.uno(Object.values(PUNTOS)), entrega: z.si(0.95) ? z.uno(Object.values(PUNTOS)) : { direccion: 'Lejos', lat: 4.6, lng: -74 }, indicaciones: '', quienPaga: z.uno(['destinatario', 'emprendimiento', 'mixto'] as const),
        ...(conAbono && { abono: { importe: z.uno([10000, 60000]), medio: z.uno(['nequi', 'efectivo'] as const), referencia: z.si(0.9) ? `A${i}` : '', confirmado: z.si(0.6) } }),
        ...(z.si(0.45) && { otras: Array.from({ length: z.uno([1, 2, 4, 5]) }, (_, j) => otra(j)) }),
      })
    } else if (accion === 1) {
      const m = z.uno(moviles)
      if (z.si(0.4)) await lanzar(z.uno([caja, despacho, negocios[0]]), 'habilitarMovil', { movilId: m, como: z.uno(['pagada', 'sin_pago', 'quitar'] as const), medio: 'efectivo' })
      // Se le vuelve a habilitar para que la operación no se detenga.
      if (!db.cuotas.some((c) => c.movilId === m && (c.estado === 'pagada' || c.estado === 'habilitada'))) await lanzar(caja, 'habilitarMovil', { movilId: m, como: z.uno(['pagada', 'sin_pago'] as const), medio: 'nequi' })
      await lanzar(m, 'cambiarDisponibilidad', { disponible: true })
    } else if (accion === 2) {
      const m = z.uno(moviles), debe = porRendir({ ...db, alcance: undefined }, m)[0]
      const e = debe?.emprendimientoId ?? z.uno(negocios)
      await lanzar(m, 'pagarAlNegocio', { emprendimientoId: e, esperado: porRendir({ ...db, alcance: undefined }, m).filter((x) => x.emprendimientoId === e).reduce((t, x) => t + x.importe, 0) + (z.si(0.1) ? 1 : 0) })
    } else if (accion === 3) {
      const e = z.uno(negocios), suyas = db.rendiciones.filter((r) => r.emprendimientoId === e && (r.estado === 'informada' || z.si(0.03))).map((r) => r.id)
      await lanzar(z.si(0.95) ? e : negocios[0], 'revisarRendicion', { rendicionIds: suyas, confirmar: z.si(0.75) })
    } else if (accion === 4) {
      const p = db.pagos.length ? (db.pagos.find((x) => x.estado === 'informado') ?? z.uno(db.pagos)) : undefined
      if (p) await lanzar(z.si(0.5) ? cajero : db.domicilios.find((x) => x.id === p.domicilioId)!.emprendimientoId, 'revisarPago', { pagoId: p.id, verificar: z.si(0.7) })
    } else if (accion === 5) await lanzar(z.uno(moviles), 'pagarCuota', { medio: z.uno(['efectivo', 'nequi'] as const), referencia: z.si(0.7) ? `E${i}` : '' })
    else if (accion === 6) {
      const c = db.cuotas.find((x) => x.estado === 'informada')
      if (c) await lanzar(operador, 'revisarCuota', { cuotaId: c.id, verificar: z.si(0.6) })
      else await lanzar(operador, 'fijarCuota', { importe: z.uno([5000, 6000, -1, 2500.5]) })
    }
    else if (accion === 7) {
      await lanzar(z.uno([dueno!, operador]), 'registrarPago', { domicilioId: d.id, importe: z.uno([1000, saldoDestinatario(db, d.id), 9_000_000]), medio: z.uno(['daviplata', 'efectivo'] as const), receptor: z.uno(['movil', 'emprendimiento'] as const), referencia: z.si(0.8) ? `P${z.entero(1, 4)}` : '', confirmado: z.si(0.5) })
      await lanzar(cajero, 'registrarPago', { domicilioId: d.id, importe: 1000, medio: 'efectivo', receptor: z.uno(['movil', 'emprendimiento'] as const), referencia: '', confirmado: true })
    } else if (accion === 8) await lanzar(z.si(0.6) ? dueno! : operador, 'cancelar', { domicilioId: d.id, motivo: z.si(0.9) ? 'Ya no' : '', importe: z.uno([0, 0, 4000]) })
    else if (accion === 9) await lanzar(z.uno([dueno!, operador]), z.uno(['revocarEnlace', 'renovarEnlace'] as const), { domicilioId: d.id })
    else if (accion === 10) {
      const m = z.uno(moviles), t = z.entero(0, 5)
      if (t === 0) await lanzar(m, 'cambiarDisponibilidad', { disponible: z.si(0.8) })
      else if (t === 1) await lanzar(m, 'enviarUbicacion', { lat: 2.44, lng: -76.6, precision: 12, capturada: Date.now() - 5000, simulada: true, ...(z.si(0.5) && { rumbo: 90 }) })
      else if (t === 2) { await lanzar(m, 'actualizarDocumento', { tipo: 'soat', numero: `S${i}`, vence: Date.now() + (z.si(0.9) ? 60 : -1) * DIA }); await lanzar(admin, 'revisarDocumento', { movilId: m, tipo: 'soat', aprobar: z.si(0.8) }) }
      else if (t === 3) { await lanzar(admin, 'cambiarEstadoCuenta', { usuarioId: m, estado: 'suspendida', motivo: z.si(0.8) ? 'Revisión' : '' }); await lanzar(m, 'cambiarDisponibilidad', { disponible: true }); await lanzar(admin, 'cambiarEstadoCuenta', { usuarioId: m, estado: 'aprobada', motivo: '' }); await lanzar(m, 'cambiarDisponibilidad', { disponible: true }) }
      else if (t === 4) { await lanzar(dueno!, 'guardarDireccion', { etiqueta: z.si(0.8) ? 'Casa' : '', punto: PUNTOS.sur }); await lanzar(dueno!, 'marcarLeidas', {}) }
      else { await lanzar(admin, 'guardarZona', { zonaId: null, zona: { nombre: `Zona ${i}`, lat: 2.5, lng: -76.5, radioKm: z.uno([0.5, 0, 1.25]), tarifa: 5000, activa: false } }); await lanzar(admin, 'guardarConfiguracion', { ...db.configuracion, limitePorMovil: z.uno([3, 4, 25]) }); await lanzar(admin, 'cambiarSubrol', { usuarioId: z.uno([admin, caja]), subrol: 'caja' }) }
    } else {
      // El avance normal del servicio, para que la mayoría llegue hasta el final.
      const saldo = saldoDestinatario(db, d.id)
      const demas = porDecidirJuntas(db, d).filter((x) => x.id !== d.id && z.si(0.97))
      switch (d.estado) {
        case 'solicitado': case 'rechazado': await lanzar(operador, 'cotizar', { domicilioId: d.id, importe: z.uno([7000, 9500, 0]), ...(demas.length && { otras: demas.map((x) => ({ domicilioId: x.id, importe: z.uno([4000, 5500]) })) }) }); break
        case 'cotizado': await lanzar(dueno!, 'responderCotizacion', { domicilioId: d.id, version: d.cotizaciones.length + (z.si(0.05) ? 1 : 0), acepta: z.si(0.88), ...(z.si(0.9) && { parteEmprendimiento: z.uno([0, 2500, 7000, 9900]) }), motivo: 'Caro', ...(demas.length && { otras: demas.map((x) => ({ domicilioId: x.id, version: x.cotizaciones.length, parteEmprendimiento: 1500 })) }) }); break
        case 'aceptado': case 'asignado': case 'devolucion_en_curso':
          if (d.estado === 'aceptado' && z.si(0.4)) await lanzar(z.uno(moviles), z.si(0.8) ? 'ofertar' : 'retirarOferta', { domicilioId: d.id })
          else if (d.estado === 'asignado' && z.si(d.destino === 'pendiente' ? 0.7 : 0.08)) await lanzar(quien, 'completarEntrega', { domicilioId: d.id, destinatario: { nombre: z.si(0.95) ? 'Beto' : '', telefono: z.si(0.95) ? '000 000 0300' : '12' }, entrega: z.si(0.93) ? z.uno(Object.values(PUNTOS)) : { direccion: 'Lejos', lat: 4.6, lng: -74 }, indicaciones: 'Piso 2', valorProducto: z.uno([0, 40000]) })
          else if (d.estado === 'asignado' && z.si(0.64)) await lanzar(quien, 'recoger', { domicilioId: d.id, ...(z.si(delEnvio(db, d).some((x) => cobroAlRecoger(db, x)) ? 0.85 : 0.1) && { cobro: { medio: z.uno(['efectivo', 'nequi'] as const) } }), ...(z.si(saldoProducto(db, d.id) > 0 && !productoAdelantado(db, d.id) ? 0.5 : 0.05) && { pagaProducto: true }), ...(d.tipo === 'compra' && z.si(0.9) && { compra: z.uno([18500, 25000, 26000]) }) })
          else if (d.estado === 'asignado' && z.si(0.4)) await lanzar(quien, 'reportarNovedad', { domicilioId: d.id, motivo: 'otro', detalle: 'Llueve' })
          else if (d.estado === 'devolucion_en_curso' && z.si(0.8)) await lanzar(quien, 'confirmarDevolucion', { domicilioId: d.id, prueba: z.uno([FOTO, { tipo: 'codigo' as const, valor: '1' }]) })
          else await lanzar(operador, 'asignar', { domicilioId: d.id, movilId: z.uno(moviles), asignacionPrevia: z.si(0.75) ? (vigente?.id ?? null) : moviles[0], motivo: z.si(0.8) ? 'Pinchazo' : '' }); break
        case 'recogido': {
          if (z.si(0.25)) { await lanzar(quien, 'reportarNovedad', { domicilioId: d.id, motivo: 'cliente_ausente', detalle: z.si(0.9) ? 'No abre' : '' }); break }
          const parte = z.uno([0, 0, 1000]), a = Math.floor(saldo / 2)
          const recaudos: Comandos['entregar']['recaudos'] = saldo === 0 ? [] : z.uno([
            [{ medio: 'efectivo', importe: saldo - parte, receptor: 'movil', referencia: '' }],
            [{ medio: 'nequi', importe: saldo, receptor: 'movil', referencia: '' }],
            [{ medio: 'efectivo', importe: a, receptor: 'movil', referencia: '' }, { medio: 'daviplata', importe: saldo - a, receptor: 'emprendimiento', referencia: z.si(0.9) ? `T${i}` : '' }],
            ...(saldoProducto(db, d.id) ? [[...(saldo > saldoProducto(db, d.id) ? [{ medio: 'efectivo' as const, importe: saldo - saldoProducto(db, d.id), receptor: 'movil' as const, referencia: '' }] : []), { medio: 'nequi' as const, importe: saldoProducto(db, d.id), receptor: 'emprendimiento' as const, referencia: `T${i}` }]] : []),
            [{ medio: 'efectivo', importe: saldo + 1, receptor: 'movil', referencia: '' }],
          ])
          await lanzar(quien, 'entregar', { domicilioId: d.id, recaudos, prueba: z.uno([FOTO, { tipo: 'codigo' as const, valor: z.si(0.8) ? d.codigoEntrega : '0' }]), nota: z.si(0.6) ? 'Quedó debiendo' : '' }); break
        }
        case 'novedad': await lanzar(operador, 'resolverNovedad', { domicilioId: d.id, decision: z.uno(['reintentar', 'devolver', 'cancelar'] as const), importe: z.uno([0, 6000]), nota: z.si(0.9) ? 'Ok' : '' }); break
        case 'entregado': await lanzar(dueno!, 'calificar', { domicilioId: d.id, estrellas: z.entero(0, 5), comentario: 'Bien' }); break
      }
    }
    // Lo que ve cada móvil y cada destinatario también debe coincidir.
    if (i % 20 === 0) {
      const s = await leer(admin)
      for (const u of [...moviles, ...negocios]) {
        const suyos = db.notificaciones.slice(avisosPrevios).filter((n) => n.para === u).slice(-40).map((n) => n.texto)
        if (suyos.length) expect((await leer(u)).notificaciones.slice(-suyos.length).map((n) => n.texto)).toEqual(suyos)
      }
      for (const m of moviles) {
        const mio = await leer(m)
        const u = db.usuarios.find((x) => x.id === m)!
        const sinId = (x: object) => ({ ...x, id: '', domicilioId: '' })
        expect((mio.alcance.ofertables as { distanciaKm: number }[]).map((x) => ({ ...sinId(x), distanciaKm: x.distanciaKm.toFixed(6) }))).toEqual(serviciosOfertables({ ...db, alcance: undefined }, u).map((x) => ({ ...sinId(x), distanciaKm: x.distanciaKm.toFixed(6) })))
        const orden = (l: object[]) => l.map((x) => JSON.stringify(sinId(x), Object.keys(x).sort())).sort()
        expect(orden(mio.alcance.historial as object[])).toEqual(orden(historialMovil({ ...db, alcance: undefined }, m)))
        const sinIds = (l: ReturnType<typeof porRendir>) => l.map(({ codigo, negocio, telefono, direccion, importe }) => ({ codigo, negocio, telefono, direccion, importe }))
        expect(sinIds(porRendir(mio, m))).toEqual(sinIds(porRendir({ ...db, alcance: undefined }, m)))
        expect(rendicionesVivas(mio, mio.domicilios[0]?.id ?? '').length).toBe(rendicionesVivas(s, mio.domicilios[0]?.id ?? '').length)
        for (const v of mio.domicilios) expect(saldoDestinatario(mio, v.id)).toBe(saldoDestinatario(s, v.id))
      }
      for (const [j, x] of db.domicilios.entries()) if (x.seguimiento) {
        const publica = (await llamar(pg, null, 'seguimiento', { token: s.domicilios[j].seguimiento!.token })).valor
        expect(publica).toEqual(JSON.parse(JSON.stringify(vistaPublica(db, x.seguimiento.token, Date.now()))))
      }
    }
  }
  expect(aceptados).toBeGreaterThan(90)
  expect(rechazados).toBeGreaterThan(20)
  return [...vistos].sort()
}
