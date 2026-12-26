// Conexión directa a la base de datos con los datos de .env.local. Solo para tareas de
// administración desde este computador: la aplicación nunca usa esta contraseña.
import { readFileSync } from 'node:fs'
import pg from 'pg'

const raiz = new URL('..', import.meta.url)
export const env = Object.fromEntries(
  readFileSync(new URL('.env.local', raiz), 'utf8').split(/\r?\n/).filter((l) => /^[A-Z]/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]),
)
export async function conectar() {
  for (const k of ['SUPABASE_DB_HOST', 'SUPABASE_DB_USER', 'SUPABASE_DB_PASSWORD']) if (!env[k]) throw new Error(`Falta ${k} en .env.local`)
  const c = new pg.Client({
    host: env.SUPABASE_DB_HOST, port: Number(env.SUPABASE_DB_PORT || 5432), database: env.SUPABASE_DB_NAME || 'postgres', user: env.SUPABASE_DB_USER, password: env.SUPABASE_DB_PASSWORD,
    ssl: { ca: readFileSync(new URL('certificado.crt', import.meta.url), 'utf8') },
  })
  await c.connect()
  return c
}
/** Todo o nada: si algo falla, la base queda como estaba. */
export async function transaccion(c, tarea, { guardar = true } = {}) {
  await c.query('begin')
  try { const r = await tarea(); await c.query(guardar ? 'commit' : 'rollback'); return r } catch (e) { await c.query('rollback'); throw e }
}
