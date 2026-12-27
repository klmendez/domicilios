// Seguridad del servidor: quién ve qué, quién puede qué, y qué no se puede tocar.
import { beforeAll, describe, expect, it } from 'vitest'
import { IMAGEN_FICTICIA, PUNTOS } from '../src/dominio/semilla'
import type { Comandos, TipoComando } from '../src/dominio/tipos'
import { LISTAS } from './paridad'
import { CLAVE, DIA, escenario, llamar } from './servidor'

const FOTO = { tipo: 'foto' as const, valor: IMAGEN_FICTICIA }
let e: Awaited<ReturnType<typeof escenario>>
let pg: typeof e.pg, leer: typeof e.leer, admin: string, despacho: string, caja: string, negocios: string[], moviles: string[]
beforeAll(async () => { e = await escenario(); ({ pg, leer, admin, despacho, caja, negocios, moviles } = e) }, 60_000)

describe('acceso al servidor', () => {
  const hacer = <K extends TipoComando>(actor: string | null, tipo: K, datos: Comandos[K], id: string = crypto.randomUUID()) => llamar<string>(pg, actor, 'ejecutar', { id, tipo, datos }).then((r) => r.valor)
  const pedir = (e: string, recogida = PUNTOS.centro) => hacer(e, 'crearDomicilio', { emprendimientoId: e, referencia: '', producto: 'Torta', valorProducto: 50000, destinatario: { nombre: 'Persona Privada', telefono: '300 999 8877' }, recogida, entrega: PUNTOS.bolivar, indicaciones: '', quienPaga: 'destinatario' })
  /** Móvil recién registrado y disponible: no depende de lo que hizo la secuencia al azar. */
  let n = 0
  async function movilNuevo() {
    const vence = Date.now() + 90 * DIA, usuario = `nuevo${++n}`
    const id = (await llamar<string>(pg, null, 'registrar_cuenta', { usuario, clave: CLAVE, datos: { rol: 'movil', nombre: usuario, correo: `${usuario}@demo.invalid`, telefono: '000 000 0010', identificacion: 'I', placa: 'P', licencia: { numero: 'L', vence }, soat: { numero: 'S', vence } } })).valor
    await hacer(admin, 'cambiarEstadoCuenta', { usuarioId: id, estado: 'aprobada', motivo: '' })
    await hacer(id, 'cambiarDisponibilidad', { disponible: true })
    return id
  }
  async function aceptado() {
    const domicilioId = await pedir(negocios[0])
    await hacer(despacho, 'cotizar', { domicilioId, importe: 7000 })
    await hacer(negocios[0], 'responderCotizacion', { domicilioId, version: 1, acepta: true })
    return domicilioId
  }

  it('la autorización de quien pide permite postularse en cuanto llega el primer precio', async () => {
    const movil = await movilNuevo()
    const domicilioId = await pedir(negocios[0])
    const activar = { domicilioId, activar: true }
    await expect(hacer(negocios[1], 'preferenciaCotizacion', activar)).rejects.toThrow()
    await expect(hacer(despacho, 'preferenciaCotizacion', activar)).rejects.toThrow()
    await hacer(negocios[0], 'preferenciaCotizacion', activar)
    await hacer(despacho, 'cotizar', { domicilioId, importe: 7300 })
    const pedido = (await leer(negocios[0])).domicilios.find((d) => d.id === domicilioId)!
    expect(pedido.estado).toBe('aceptado')
    expect(pedido.cotizaciones[0].respuesta?.actorId).toBe(negocios[0])
    await hacer(movil, 'ofertar', { domicilioId })
    await hacer(despacho, 'cotizar', { domicilioId, importe: 7900 })
    expect((await leer(negocios[0])).domicilios.find((d) => d.id === domicilioId)?.estado).toBe('cotizado')
    await expect(hacer(negocios[0], 'preferenciaCotizacion', activar)).rejects.toThrow(/precio/)
  })

  it('el invitado autoriza el primer precio de todas las entregas al crear el pedido', async () => {
    const base = { referencia: '', producto: 'Paquete', valorProducto: 0, destinatario: { nombre: 'Prueba', telefono: '0000000' }, entrega: PUNTOS.bolivar, indicaciones: '', quienPaga: 'mixto' as const }
    const solicitud = { ...base, emprendimientoId: e.invitado, aceptarPrimeraCotizacion: true, recogida: PUNTOS.centro, otras: [{ ...base, entrega: PUNTOS.norte }] }
    await expect(hacer(despacho, 'crearDomicilio', solicitud)).rejects.toThrow(/Solo quien solicita/)
    const domicilioId = await hacer(e.invitado, 'crearDomicilio', solicitud)
    const pedidos = (await leer(e.invitado)).domicilios
    const segunda = pedidos.find((d) => d.id !== domicilioId)!
    expect(segunda.aceptarPrimeraCotizacion).toBe(true)
    await hacer(despacho, 'cotizar', { domicilioId, importe: 5001, otras: [{ domicilioId: segunda.id, importe: 3000 }] })
    const datos = await leer(e.invitado)
    expect(datos.domicilios.map((d) => d.estado)).toEqual(['aceptado', 'aceptado'])
    expect(datos.cargos.filter((c) => c.deudor === 'destinatario').map((c) => c.importe)).toEqual([2501, 1500])
    expect(datos.notificaciones.at(-1)?.texto).toContain('aceptada automáticamente')
  })

  it('abre enlaces cortos de Google Maps y nada más', async () => {
    const largo = 'https://www.google.com/maps/place/X/data=!3d2.4!4d-76.6'
    await pg.query(`insert into extensions.google values ('https://maps.app.goo.gl/bueno1', 302, $1), ('https://maps.app.goo.gl/afuera1', 302, 'https://example.com/'), ('https://maps.app.goo.gl/perdido', 404, null)`, [largo])
    const abrir = (enlace: string | null) => llamar<string>(pg, null, 'abrir_enlace_mapa', { enlace }).then((r) => r.valor)
    expect(await abrir('https://maps.app.goo.gl/bueno1')).toBe(largo)
    for (const u of ['http://169.254.169.254/latest', 'https://example.com/abcde', 'https://maps.app.goo.gl.example.com/abcde', 'https://maps.app.goo.gl/../abcde', 'https://maps.app.goo.gl/abcde?x=1', 'https://maps.app.goo.gl/abcde\nx', '', null]) await expect(abrir(u)).rejects.toThrow('no es de Google Maps')
    await expect(abrir('https://maps.app.goo.gl/afuera1')).rejects.toThrow('No se pudo leer')
    await expect(abrir('https://maps.app.goo.gl/perdido')).rejects.toThrow('no existe')
    await expect(abrir('https://maps.app.goo.gl/sinrespuesta')).rejects.toThrow('no respondió')
  })

  it.each(['anon', 'authenticated'])('el rol %s no toca ninguna tabla ni función interna', async (rol) => {
    const { rows: tablas } = await pg.query<{ t: string }>("select tablename t from pg_tables where schemaname = 'public'")
    expect(tablas.length).toBeGreaterThan(20)
    const { rows } = await pg.query<{ t: string }>(`select t from unnest(array[${tablas.map((x) => `'public.${x.t}'`)}]) t, unnest(array['select','insert','update','delete','truncate']) p where has_table_privilege('${rol}', t, p)`)
    expect(rows).toEqual([])
    const { rows: sinRls } = await pg.query("select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity")
    expect(sinRls).toEqual([])
    expect((await pg.query(`select has_schema_privilege('${rol}', 'privado', 'usage') v`)).rows).toEqual([{ v: false }])
  })
  it('sin sesión solo se llega a registro, enlaces del mapa, seguimiento e inicio', async () => {
    const { rows } = await pg.query<{ f: string }>("select proname f from pg_proc where pronamespace = 'public'::regnamespace and has_function_privilege('anon', oid, 'execute') order by 1")
    expect(rows.map((x) => x.f)).toEqual(['abrir_enlace_mapa', 'confirmar_recepcion', 'leer', 'registrar_cuenta', 'registrar_invitado', 'seguimiento', 'usuario_de'])
    const v = await leer(null)
    for (const l of LISTAS) if (l !== 'zonas') expect(v[l], l).toEqual([])
    await expect(hacer(null, 'marcarLeidas', {})).rejects.toThrow(/permission denied/)
  })
  it('una identidad sin cuenta en DOMI no ve ni hace nada', async () => {
    const extrano = crypto.randomUUID()
    expect((await leer(extrano)).domicilios).toEqual([])
    await expect(hacer(extrano, 'marcarLeidas', {})).rejects.toThrow(/Inicia sesión/)
  })
  it('un negocio no recibe nada de otro', async () => {
    const id = await pedir(negocios[0])
    const v = await leer(negocios[1])
    expect(JSON.stringify(v)).not.toContain(id)
    expect(JSON.stringify(v)).not.toContain('Persona Privada')
    expect(v.emprendimientos.map((e) => e.id)).toEqual([negocios[1]])
    expect(v.domicilios.every((d) => d.emprendimientoId === negocios[1])).toBe(true)
    expect(v.auditoria).toEqual([])
  })
  it('el móvil ve el cliente solo mientras lleva el pedido, y nunca el código ni el enlace', async () => {
    const m = await movilNuevo(), id = await aceptado()
    const texto = async () => JSON.stringify(await leer(m))
    expect(await texto()).not.toContain('Persona Privada')
    await hacer(despacho, 'asignar', { domicilioId: id, movilId: m, asignacionPrevia: null, motivo: '' })
    const d = (await leer(m)).domicilios.find((x) => x.id === id)!
    expect(d.destinatario.nombre).toBe('Persona Privada')
    expect([d.codigoEntrega, d.seguimiento]).toEqual(['', undefined])
    await hacer(m, 'recoger', { domicilioId: id })
    const entrega = { domicilioId: id, recaudos: [{ medio: 'efectivo' as const, importe: 57000, receptor: 'movil' as const, referencia: '' }], prueba: FOTO, nota: '' }
    // Un reintento con el mismo identificador no cobra dos veces, y otra persona no puede usarlo.
    const comando = crypto.randomUUID()
    await hacer(m, 'entregar', entrega, comando)
    await hacer(m, 'entregar', entrega, comando)
    await expect(hacer(moviles[0], 'entregar', entrega, comando)).rejects.toThrow(/no es válida/)
    const s = await leer(admin)
    expect(s.pagos.filter((p) => p.domicilioId === id)).toHaveLength(1)
    expect(await texto()).not.toContain('Persona Privada')
    const prueba = (actor: string) => llamar(pg, actor, 'ver_prueba', { domicilio: id }).then((r) => r.valor)
    expect(await prueba(negocios[0])).toEqual(FOTO)
    expect([await prueba(negocios[1]), await prueba(m)]).toEqual([null, null])
  })
  it('un comando fallido no deja cambios parciales', async () => {
    const antes = await leer(admin)
    await expect(hacer(negocios[0], 'crearDomicilio', { emprendimientoId: negocios[0], referencia: '', producto: 'Torta', valorProducto: 1000, destinatario: { nombre: 'A', telefono: '0000000' }, recogida: PUNTOS.centro, entrega: PUNTOS.sur, indicaciones: '', quienPaga: 'mixto', abono: { importe: 2000, medio: 'efectivo', referencia: '', confirmado: true } })).rejects.toThrow(/supera/)
    expect({ ...(await leer(admin)), ahora: 0 }).toEqual({ ...antes, ahora: 0 })
  })
  it('la cotización y el enlace vencen', async () => {
    const domicilioId = await pedir(negocios[0])
    await hacer(despacho, 'cotizar', { domicilioId, importe: 7000 })
    await pg.query("update public.cotizaciones set vence = now() - interval '1 minute' where domicilio_id = $1", [domicilioId])
    await expect(hacer(negocios[0], 'responderCotizacion', { domicilioId, version: 1, acepta: true })).rejects.toThrow(/venció/)
    const id = await aceptado()
    const token = (await leer(admin)).domicilios.find((d) => d.id === id)!.seguimiento!.token
    const ver = () => llamar(pg, null, 'seguimiento', { token }).then((r) => r.valor)
    expect(JSON.stringify(await ver())).not.toContain('Persona Privada')
    await pg.query("update public.enlaces set vence = now() - interval '1 minute' where domicilio_id = $1", [id])
    expect(await ver()).toBeNull()
    await expect(llamar(pg, null, 'confirmar_recepcion', { token })).rejects.toThrow(/no es válido/)
  })
  it('las contraseñas se guardan cifradas y solo las cambia quien puede', async () => {
    const abre = async (id: string, clave: string) => (await pg.query<{ v: boolean }>('select encrypted_password = extensions.crypt($2, encrypted_password) v from auth.users where id = $1', [id, clave])).rows[0].v
    expect(await abre(negocios[1], CLAVE)).toBe(true)
    await expect(llamar(pg, negocios[1], 'cambiar_mi_clave', { actual: 'otra', nueva: 'nueva-clave' })).rejects.toThrow(/actual no es correcta/)
    await expect(llamar(pg, negocios[1], 'cambiar_mi_clave', { actual: CLAVE, nueva: CLAVE })).rejects.toThrow(/distinta/)
    // Quien hubiera entrado con la contraseña anterior queda fuera; la sesión propia y las de otros siguen.
    const sesion = async (u: string) => (await pg.query<{ id: string }>('insert into auth.sessions (user_id) values ($1) returning id', [u])).rows[0].id
    const [mia, robada, ajena] = [await sesion(negocios[1]), await sesion(negocios[1]), await sesion(negocios[0])]
    await pg.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ session_id: mia })])
    await llamar(pg, negocios[1], 'cambiar_mi_clave', { actual: CLAVE, nueva: 'nueva-clave' })
    await pg.query("select set_config('request.jwt.claims', '', false)")
    const quedan = (await pg.query<{ id: string }>('select id from auth.sessions')).rows.map((x) => x.id)
    expect(quedan).toEqual(expect.arrayContaining([mia, ajena]))
    expect(quedan).not.toContain(robada)
    expect(await abre(negocios[1], 'nueva-clave')).toBe(true)
    for (const quien of [negocios[0], despacho, caja]) await expect(llamar(pg, quien, 'restablecer_clave', { usuario_id: admin, nueva: 'tomada-123' })).rejects.toThrow(/permiso/)
    await expect(llamar(pg, despacho, 'crear_cuenta_central', { usuario: 'intruso', clave: CLAVE, nombre: 'X', correo: 'x@demo.invalid', telefono: '', subrol: 'administracion' })).rejects.toThrow(/permiso/)
    await llamar(pg, admin, 'restablecer_clave', { usuario_id: negocios[1], nueva: CLAVE })
    expect(await abre(negocios[1], CLAVE)).toBe(true)
  })
  it('el registro nunca crea cuentas aprobadas ni de la central', async () => {
    const datos = { nombre: 'Ana', correo: 'ana@demo.invalid', telefono: '0000000', negocio: 'Ana', punto: PUNTOS.sur, estado: 'aprobada', subrol: 'administracion' }
    await expect(llamar(pg, null, 'registrar_cuenta', { usuario: 'ana', clave: CLAVE, datos: { ...datos, rol: 'central' } })).rejects.toThrow(/tipo de cuenta/)
    await expect(llamar(pg, null, 'registrar_cuenta', { usuario: 'a b', clave: CLAVE, datos: { ...datos, rol: 'emprendimiento' } })).rejects.toThrow(/usuario debe/)
    await expect(llamar(pg, null, 'registrar_cuenta', { usuario: 'ana', clave: '123', datos: { ...datos, rol: 'emprendimiento' } })).rejects.toThrow(/6 caracteres/)
    const { valor: id } = await llamar<string>(pg, null, 'registrar_cuenta', { usuario: 'ana', clave: CLAVE, datos: { ...datos, rol: 'emprendimiento' } })
    const u = (await leer(id)).usuarios
    expect(u.map((x) => [x.estado, x.rol, x.subrol])).toEqual([['pendiente', 'emprendimiento', undefined]])
    await expect(hacer(id, 'marcarLeidas', {})).rejects.toThrow(/no está aprobada/)
    await expect(llamar(pg, null, 'registrar_cuenta', { usuario: 'ANA', clave: CLAVE, datos: { ...datos, correo: 'b@demo.invalid', rol: 'emprendimiento' } })).rejects.toThrow(/ya existe/)
  })
  it('un invitado pide sin cuenta, solo ve lo suyo y no puede abusar', async () => {
    const abrir = (n: number, telefono: string, x: object = {}) => llamar<string>(pg, null, 'registrar_invitado', { usuario: `invitado-${String(n).padStart(16, '0')}`, clave: 'z'.repeat(32), datos: { nombre: 'Rosa', telefono, punto: PUNTOS.sur, estado: 'x', rol: 'central', subrol: 'administracion', ...x } }).then((r) => r.valor)
    const id = await abrir(1, '300 111 2233')
    const v = await leer(id)
    expect(v.usuarios.map((u) => [u.rol, u.subrol, u.invitado, u.estado])).toEqual([['emprendimiento', undefined, true, 'aprobada']])
    expect([v.domicilios, v.moviles, v.emprendimientos.length]).toEqual([[], [], 1])
    for (const [tipo, datos] of [['cotizar', { domicilioId: id, importe: 1 }], ['cambiarEstadoCuenta', { usuarioId: id, estado: 'aprobada', motivo: '' }]] as const) await expect(hacer(id, tipo, datos as never)).rejects.toThrow(/permiso/)
    // Antes de asignarse, el móvil no sabe quién es ni dónde vive.
    const m = await movilNuevo(), domicilioId = await pedir(id, PUNTOS.sur)
    await hacer(despacho, 'cotizar', { domicilioId, importe: 7000 })
    await hacer(id, 'responderCotizacion', { domicilioId, version: 1, acepta: true })
    const visto = JSON.stringify(await leer(m))
    for (const x of ['Rosa', '300 111 2233', PUNTOS.sur.direccion, String(PUNTOS.sur.lat)]) expect(visto).not.toContain(x)
    // Nadie toma el acceso de otro ni elige un usuario cualquiera.
    await expect(abrir(1, '300 111 2299')).rejects.toThrow(/ya existe/)
    await expect(llamar(pg, null, 'registrar_invitado', { usuario: 'admin2', clave: 'z'.repeat(32), datos: { nombre: 'X', telefono: '0000000', punto: PUNTOS.sur } })).rejects.toThrow(/invitado/)
    for (let n = 2; n < 6; n++) await abrir(n, '+57 300-111-2233')
    await expect(abrir(6, '3001112233')).rejects.toThrow(/muchas solicitudes/)
  })
})
