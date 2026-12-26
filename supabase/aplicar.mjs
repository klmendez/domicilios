// Aplica las migraciones que falten. Las registra donde las espera la herramienta oficial de Supabase.
import { readFileSync, readdirSync } from 'node:fs'
import { conectar, transaccion } from './conexion.mjs'

const carpeta = new URL('migrations/', import.meta.url)
const c = await conectar()
try {
  await transaccion(c, async () => {
    await c.query('create schema if not exists supabase_migrations')
    await c.query('create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text)')
    await c.query('lock table supabase_migrations.schema_migrations in exclusive mode')
    const hechas = new Set((await c.query('select version from supabase_migrations.schema_migrations')).rows.map((r) => r.version))
    let nuevas = 0
    for (const f of readdirSync(carpeta).filter((x) => x.endsWith('.sql')).sort()) {
      const [, version, nombre] = f.match(/^(\d+)_(.+)\.sql$/)
      if (hechas.has(version)) continue
      const sql = readFileSync(new URL(f, carpeta), 'utf8')
      await c.query(sql)
      await c.query('insert into supabase_migrations.schema_migrations values ($1, $2, $3)', [version, [sql], nombre])
      console.log(`Aplicada: ${nombre}`)
      nuevas++
    }
    if (!nuevas) console.log('La base de datos ya está al día.')
    await c.query("notify pgrst, 'reload schema'")
  })
} finally { await c.end() }
