// Borra las cuentas de prueba (@pruebas.invalid) y sus pedidos y cuentas. Sin --confirmar solo muestra qué borraría.
import { conectar, transaccion } from './conexion.mjs'

const guardar = process.argv.includes('--confirmar')
const c = await conectar()
try {
  await transaccion(c, async () => {
    await c.query("create temp table p on commit drop as select id from public.usuarios where correo like '%@pruebas.invalid'")
    await c.query('create temp table d on commit drop as select id from public.domicilios where emprendimiento_id in (select id from p)')
    const borrar = async (tabla, donde) => { const { rowCount } = await c.query(`delete from ${tabla} where ${donde}`); if (rowCount) console.log(`${guardar ? 'Borrados' : 'Se borrarían'} ${rowCount} de ${tabla}`) }
    const enD = 'domicilio_id in (select id from d)', enP = (col) => `${col} in (select id from p)`
    await borrar('public.aplicaciones', `pago_id in (select id from public.pagos where ${enD})`)
    await borrar('public.movimientos', `${enD} or ${enP('contraparte_id')}`)
    await borrar('public.liquidaciones', enP('contraparte_id'))
    for (const t of ['pagos', 'enlaces', 'pruebas', 'cotizaciones', 'novedades', 'eventos']) await borrar(`public.${t}`, enD)
    await borrar('public.cargos', `${enD} or ${enP('emprendimiento_id')}`)
    for (const t of ['ofertas', 'asignaciones']) await borrar(`public.${t}`, `${enD} or ${enP('movil_id')}`)
    await borrar('public.notificaciones', `${enD} or para in (select id::text from p)`)
    await borrar('public.notas_voz', `${enD} or ${enP('movil_id')}`)
    await borrar('public.domicilios', 'id in (select id from d)')
    for (const t of ['entregas_dinero', 'ubicaciones', 'documentos']) await borrar(`public.${t}`, enP('movil_id'))
    for (const t of ['direcciones', 'acuerdos']) await borrar(`public.${t}`, enP('emprendimiento_id'))
    await borrar('public.moviles', enP('id')); await borrar('public.emprendimientos', enP('id'))
    await borrar('public.procesados', enP('actor'))
    await borrar('public.usuarios', enP('id')); await borrar('auth.users', enP('id'))
    // Si no queda nada real, la numeración vuelve a empezar.
    await c.query("update public.consecutivos set valor = 100 where nombre = 'domicilio' and not exists (select 1 from public.domicilios)")
    await c.query("update public.consecutivos set valor = 0 where (nombre = 'movil' and not exists (select 1 from public.moviles)) or (nombre = 'liquidacion' and not exists (select 1 from public.liquidaciones))")
  }, { guardar })
  console.log(guardar ? 'Listo.' : 'No se borró nada. Para hacerlo: npm run servidor:quitar-pruebas -- --confirmar')
} catch (e) {
  // Pasa si una cuenta de prueba participó en un pedido real: no se borra nada a medias.
  console.error('No se borró nada:', e.message)
  process.exitCode = 1
} finally { await c.end() }
