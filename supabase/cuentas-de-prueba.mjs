// Crea la primera cuenta de administración y, para las pruebas, un perfil de cada tipo con pedidos de ejemplo.
// Las cuentas de prueba usan correos @pruebas.invalid: así "servidor:quitar-pruebas" sabe cuáles borrar.
import { randomUUID } from 'node:crypto'
import { conectar, env, transaccion } from './conexion.mjs'

const clave = env.DOMI_CLAVE_PRUEBAS, correoAdmin = env.DOMI_ADMIN_CORREO?.toLowerCase()
if (!clave || !correoAdmin) throw new Error('Faltan DOMI_ADMIN_CORREO y DOMI_CLAVE_PRUEBAS en .env.local')
const DIA = 86_400_000
const PUNTOS = {
  centro: { direccion: 'Calle 5 # 6-20, Centro', lat: 2.4419, lng: -76.6063 }, norte: { direccion: 'Carrera 9 # 60N-15, Norte', lat: 2.4745, lng: -76.5832 },
  bolivar: { direccion: 'Carrera 6 # 13N-08, Bolívar', lat: 2.4502, lng: -76.6025 }, sur: { direccion: 'Calle 13 # 17-42, Sur', lat: 2.4338, lng: -76.6165 },
  occidente: { direccion: 'Carrera 32 # 4-11, Occidente', lat: 2.4452, lng: -76.6292 },
}
const c = await conectar()
const como = (id) => c.query("select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)", [id ?? '', id ? JSON.stringify({ sub: id, role: 'authenticated' }) : ''])
async function hacer(actor, tipo, datos) {
  await como(actor)
  return (await c.query('select public.ejecutar($1, $2, $3) v', [randomUUID(), tipo, JSON.stringify(datos)])).rows[0].v
}
try {
  await transaccion(c, async () => {
    if ((await c.query("select 1 from public.usuarios where correo like '%@pruebas.invalid' limit 1")).rowCount) { console.log('Ya hay cuentas de prueba: no se cambió nada.'); return }
    let admin = (await c.query("select id from public.usuarios where rol = 'central' and subrol = 'administracion' and estado = 'aprobada' order by n limit 1")).rows[0]?.id
    if (!admin) {
      admin = (await c.query(
        `with a as (select privado.crear_acceso('admin', $1) id) insert into public.usuarios (id, usuario, nombre, correo, telefono, rol, subrol, estado, creado)
         select id, 'admin', 'Administración', $2, '', 'central', 'administracion', 'aprobada', privado.ahora() from a returning id`, [clave, correoAdmin])).rows[0].id
      console.log(`Administración creada: usuario admin, correo ${correoAdmin}.`)
    }
    const central = async (usuario, nombre, telefono) => {
      await como(admin)
      return (await c.query('select public.crear_cuenta_central($1, $2, $3, $4, $5, $1) v', [usuario, clave, nombre, `${usuario}@pruebas.invalid`, telefono])).rows[0].v
    }
    const despacho = await central('despacho', 'Despacho', '000 000 0002')
    await central('caja', 'Caja', '000 000 0003')
    const registrar = async (usuario, nombre, telefono, datos) => {
      const id = (await c.query('select public.registrar_cuenta($1, $2, $3) v', [usuario, clave, JSON.stringify({ nombre, telefono, correo: `${usuario}@pruebas.invalid`, ...datos })])).rows[0].v
      await hacer(admin, 'cambiarEstadoCuenta', { usuarioId: id, estado: 'aprobada', motivo: '' })
      return id
    }
    await como(null)
    const postres = await registrar('postres', 'Dueña Postres', '000 000 0011', { rol: 'emprendimiento', negocio: 'Postres Luna', punto: PUNTOS.centro })
    const tejidos = await registrar('tejidos', 'Dueño Tejidos', '000 000 0012', { rol: 'emprendimiento', negocio: 'Tejidos Pubenza', punto: PUNTOS.occidente })
    const vence = Date.now() + 200 * DIA
    const movil = (n) => registrar(`movil${n}`, `Móvil de prueba ${n}`, `000 000 002${n}`, { rol: 'movil', identificacion: `PRUEBA-${n}`, placa: `PRU0${n}A`, licencia: { numero: `LIC-${n}`, vence }, soat: { numero: `SOAT-${n}`, vence } })
    const uno = await movil(1), dos = await movil(2)
    for (const m of [uno, dos]) await hacer(m, 'cambiarDisponibilidad', { disponible: true })

    const pedir = (e, datos) => hacer(e, 'crearDomicilio', { emprendimientoId: e, referencia: '', indicaciones: '', quienPaga: 'destinatario', recogida: e === postres ? PUNTOS.centro : PUNTOS.occidente, ...datos })
    const aceptar = async (e, importe, datos, parteEmprendimiento) => {
      const domicilioId = await pedir(e, datos)
      await hacer(despacho, 'cotizar', { domicilioId, importe })
      await hacer(e, 'responderCotizacion', { domicilioId, version: 1, acepta: true, parteEmprendimiento })
      return domicilioId
    }
    const persona = (n) => ({ nombre: `Cliente de prueba ${n}`, telefono: `000 000 010${n}` })
    // Uno en camino, uno por asignar, uno por responder y uno por cotizar.
    const enCamino = await aceptar(postres, 7000, { producto: 'Caja de postres', valorProducto: 50000, entrega: PUNTOS.sur, destinatario: persona(1), quienPaga: 'mixto', abono: { importe: 20000, medio: 'nequi', referencia: 'NQ-1001', confirmado: true } }, 3000)
    await hacer(despacho, 'asignar', { domicilioId: enCamino, movilId: uno, asignacionPrevia: null, motivo: '' })
    await hacer(uno, 'recoger', { domicilioId: enCamino })
    await aceptar(tejidos, 9000, { producto: 'Ruana tejida', valorProducto: 85000, entrega: PUNTOS.norte, destinatario: persona(2) })
    const porResponder = await pedir(postres, { producto: 'Torta', valorProducto: 65000, entrega: PUNTOS.bolivar, destinatario: persona(3) })
    await hacer(despacho, 'cotizar', { domicilioId: porResponder, importe: 7000 })
    await pedir(tejidos, { producto: 'Cojines (2)', valorProducto: 72000, entrega: PUNTOS.sur, destinatario: persona(4) })
    console.log('Cuentas de prueba creadas: despacho, caja, postres, tejidos, movil1, movil2. Pedidos de ejemplo: 4.')
  })
} finally { await c.end() }
