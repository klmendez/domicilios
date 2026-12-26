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
  const pedir = (e: string) => hacer(e, 'crearDomicilio', { emprendimientoId: e, referencia: '', producto: 'Torta', valorProducto: 50000, destinatario: { nombre: 'Persona Privada', telefono: '300 999 8877' }, recogida: PUNTOS.centro, entrega: PUNTOS.bolivar, indicaciones: '', quienPaga: 'destinatario' })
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
    expect(rows.map((x) => x.f)).toEqual(['abrir_enlace_mapa', 'confirmar_recepcion', 'leer', 'registrar_cuenta', 'seguimiento', 'usuario_de'])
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
})
