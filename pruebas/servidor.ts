// PostgreSQL dentro de Node con las mismas migraciones que se aplican en Supabase.
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { readFileSync, readdirSync } from 'node:fs'
import { PUNTOS } from '../src/dominio/semilla'
import type { Db } from '../src/dominio/tipos'

export const DIA = 86_400_000

/** Lo mínimo de Supabase que usan las migraciones. */
const ENTORNO = `
  create role anon; create role authenticated;
  create schema extensions; create extension pgcrypto schema extensions;
  create schema auth; create schema realtime;
  create table auth.users (instance_id uuid, id uuid primary key, aud text, role text, email text unique, encrypted_password text, email_confirmed_at timestamptz,
    raw_app_meta_data jsonb, raw_user_meta_data jsonb, created_at timestamptz, updated_at timestamptz, confirmation_token text, recovery_token text, email_change_token_new text, email_change text);
  create table auth.identities (id uuid primary key, user_id uuid, provider_id text, provider text, identity_data jsonb, last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz);
  create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create table realtime.messages (topic text, extension text, event text);
  alter table realtime.messages enable row level security;
  create function realtime.topic() returns text language sql stable as $$ select ''::text $$;
  create function realtime.send(payload jsonb, event text, topic text, private boolean) returns void language sql as $$ insert into realtime.messages values (topic, 'broadcast', event) $$;
  -- Google simulado: un enlace corto lleva a donde diga esta tabla.
  create table extensions.google (enlace text primary key, estado int, destino text);
  create type extensions.http_header as (field varchar, value varchar);
  create function extensions.http_set_curlopt(varchar, varchar) returns boolean language sql as $$ select true $$;
  create function extensions.http_head(uri varchar) returns table (status int, content_type varchar, headers extensions.http_header[], content varchar) language plpgsql as $$
  begin
    if uri like '%/sinrespuesta' then raise exception 'Operation timed out'; end if;
    return query select g.estado, ''::varchar, array[row('content-type', 'x')::extensions.http_header, row('Location', g.destino)::extensions.http_header], ''::varchar from extensions.google g where g.enlace = uri;
  end $$;
  grant usage on schema public, auth to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
`
export async function crearServidor() {
  const pg = new PGlite({ extensions: { pgcrypto } })
  await pg.exec(ENTORNO)
  for (const f of readdirSync('supabase/migrations').sort()) await pg.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'))
  return pg
}
export const CLAVE = 'prueba-123'

/** Ejecuta una función pública como lo haría la aplicación: con el rol y la identidad de quien llama. */
export async function llamar<T = unknown>(pg: PGlite, actor: string | null, funcion: string, args: Record<string, unknown> = {}): Promise<{ valor: T; ahora: number }> {
  return pg.transaction(async (t) => {
    await t.query("select set_config('request.jwt.claim.sub', $1, true)", [actor ?? ''])
    const { rows: [{ ahora }] } = await t.query<{ ahora: string }>('select privado.ms(privado.ahora())::text as ahora')
    await t.exec(`set local role ${actor ? 'authenticated' : 'anon'}`)
    const nombres = Object.keys(args)
    const { rows } = await t.query<{ v: T }>(`select public.${funcion}(${nombres.map((n, i) => `${n} => $${i + 1}`).join(', ')}) as v`,
      nombres.map((n) => (args[n] !== null && typeof args[n] === 'object' ? JSON.stringify(args[n]) : args[n])))
    return { valor: rows[0].v, ahora: Number(ahora) }
  })
}

export type Leido = Db & { alcance: NonNullable<Db['alcance']> }
/** Servidor con una administración, despacho, caja, dos negocios y tres móviles aprobados. */
export async function escenario() {
  const pg = await crearServidor()
  const leer = async (actor: string | null) => (await llamar<Leido>(pg, actor, 'leer')).valor
  const { rows } = await pg.query<{ id: string }>(`with a as (select privado.crear_acceso('admin', '${CLAVE}') as id)
    insert into public.usuarios (id, usuario, nombre, correo, telefono, rol, subrol, estado, creado) select id, 'admin', 'Administración', 'admin@demo.invalid', '000 000 0001', 'central', 'administracion', 'aprobada', privado.ahora() from a returning id`)
  const admin = rows[0].id
  const central = async (subrol: string) => (await llamar<string>(pg, admin, 'crear_cuenta_central', { usuario: subrol, clave: CLAVE, nombre: subrol, correo: `${subrol}@demo.invalid`, telefono: '000 000 0002', subrol })).valor
  const despacho = await central('despacho')
  const caja = await central('caja')
  const registrar = async (usuario: string, datos: object) => {
    const id = (await llamar<string>(pg, null, 'registrar_cuenta', { usuario, clave: CLAVE, datos: { nombre: usuario, correo: `${usuario}@demo.invalid`, telefono: '000 000 0010', ...datos } })).valor
    await llamar(pg, admin, 'ejecutar', { id: crypto.randomUUID(), tipo: 'cambiarEstadoCuenta', datos: { usuarioId: id, estado: 'aprobada', motivo: '' } })
    return id
  }
  const vence = Date.now() + 90 * DIA
  const negocios = [await registrar('postres', { rol: 'emprendimiento', negocio: 'Postres Luna', punto: PUNTOS.centro }), await registrar('tejidos', { rol: 'emprendimiento', negocio: 'Tejidos', punto: PUNTOS.occidente })]
  const invitado = (await llamar<string>(pg, null, 'registrar_invitado', { usuario: 'invitado-0123456789abcdef', clave: 'x'.repeat(32), datos: { nombre: 'Rosa', telefono: '000 000 0020', punto: PUNTOS.sur } })).valor
  const moviles: string[] = []
  for (const n of [1, 2, 3]) moviles.push(await registrar(`movil${n}`, { rol: 'movil', identificacion: `ID${n}`, placa: `abc0${n}`, licencia: { numero: 'L', vence }, soat: { numero: 'S', vence } }))
  return { pg, leer, admin, despacho, caja, negocios, invitado, moviles }
}
