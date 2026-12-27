import { beforeAll, describe, expect, it } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { notasDeVoz } from '../src/dominio/consultas'
import { PUNTOS } from '../src/dominio/semilla'
import type { Comandos, TipoComando } from '../src/dominio/tipos'
import { Escenario } from './ayudas'
import { escenario, llamar } from './servidor'

const AUDIO = 'data:audio/webm;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECGFOAZwH='

describe('notas de voz en la demo', () => {
  it('el móvil la envía sobre su servicio y solo despacho la marca como oída', () => {
    const e = new Escenario()
    const id = e.aceptado()
    expect(() => e.hacer('m-012', 'enviarNota', { domicilioId: id, segundos: 5, audio: AUDIO })).toThrow('ya no está asignado')
    e.asignar(id)
    const nota = e.hacer('m-012', 'enviarNota', { domicilioId: id, segundos: 5, audio: AUDIO })!
    expect(e.db.notificaciones.at(-1)).toMatchObject({ para: 'central', domicilioId: id, texto: `Nota de voz de Móvil 012 · ${e.dom(id).codigo}` })
    expect(() => e.hacer('e-postres', 'enviarNota', { segundos: 5, audio: AUDIO })).toThrow('permiso')
    expect(() => e.hacer('c-caja', 'oirNota', { notaId: nota })).toThrow('permiso')
    e.hacer('c-despacho', 'oirNota', { notaId: nota })
    const ver = (u: string) => notasDeVoz(e.db, e.db.usuarios.find((x) => x.id === u)!)
    expect(ver('c-despacho')[0].oida).toBeTypeOf('number')
    expect([ver('m-012').length, ver('m-023').length, ver('c-caja').length, ver('e-postres').length]).toEqual([1, 0, 0, 0])
  })
  it('rechaza lo que no es una nota corta de audio', () => {
    const e = new Escenario(), enviar = (x: Partial<Comandos['enviarNota']>) => () => e.hacer('m-012', 'enviarNota', { segundos: 5, audio: AUDIO, ...x })
    for (const segundos of [0, 61, 2.5]) expect(enviar({ segundos })).toThrow('entre 1 segundo y 1 minuto')
    for (const audio of ['', 'data:text/html;base64,PGI+', 'https://ejemplo.invalid/a.mp3', `data:audio/webm;base64,${'A'.repeat(1_500_000)}`]) expect(enviar({ audio })).toThrow('No se pudo leer')
    for (let i = 0; i < 30; i++) enviar({})()
    expect(enviar({})).toThrow('muchas notas')
  })
})

describe('notas de voz en el servidor', () => {
  let pg: PGlite, s: Awaited<ReturnType<typeof escenario>>
  const hacer = async <K extends TipoComando>(actor: string, tipo: K, datos: Comandos[K]) => (await llamar<string>(pg, actor, 'ejecutar', { id: crypto.randomUUID(), tipo, datos })).valor
  const oir = async (actor: string | null, nota: string) => (await llamar<string | null>(pg, actor, 'ver_nota', { nota })).valor
  beforeAll(async () => { s = await escenario(); pg = s.pg })

  it('entrega el audio solo a la central y a quien lo envió', async () => {
    const [m, otro] = s.moviles
    const nota = await hacer(m, 'enviarNota', { segundos: 12, audio: AUDIO })
    for (const quien of [s.admin, s.despacho, m]) expect(await oir(quien, nota)).toBe(AUDIO)
    for (const quien of [s.caja, otro, s.negocios[0], s.invitado]) {
      expect(await oir(quien, nota)).toBeNull()
      expect((await s.leer(quien)).notas).toEqual([])
    }
    await expect(oir(null, nota)).rejects.toThrow()
    const [vista] = (await s.leer(s.despacho)).notas!
    expect(vista).toMatchObject({ id: nota, movilId: m, segundos: 12 })
    expect(vista).not.toHaveProperty('audio')
    await expect(hacer(m, 'oirNota', { notaId: nota })).rejects.toThrow('permiso')
    await hacer(s.despacho, 'oirNota', { notaId: nota })
    expect((await s.leer(m)).notas![0].oida).toBeTypeOf('number')
    await expect(pg.transaction(async (t) => { await t.exec('set local role authenticated'); await t.query('select * from public.notas_voz') })).rejects.toThrow('permission denied')
  })
  it('valida igual que la demo y borra las de más de 30 días', async () => {
    const m = s.moviles[1]
    await expect(hacer(m, 'enviarNota', { segundos: 61, audio: AUDIO })).rejects.toThrow('entre 1 segundo y 1 minuto')
    await expect(hacer(m, 'enviarNota', { segundos: 2.5, audio: AUDIO })).rejects.toThrow('entre 1 segundo y 1 minuto')
    await expect(hacer(m, 'enviarNota', { segundos: 5, audio: 'data:text/html;base64,PGI+' })).rejects.toThrow('No se pudo leer')
    await expect(hacer(s.negocios[0], 'enviarNota', { segundos: 5, audio: AUDIO })).rejects.toThrow('permiso')
    const ajeno = await hacer(s.negocios[0], 'crearDomicilio', { emprendimientoId: s.negocios[0], recogida: PUNTOS.centro, entrega: PUNTOS.norte, referencia: '', producto: 'Torta', valorProducto: 0, destinatario: { nombre: 'Ana', telefono: '0000001' }, indicaciones: '', quienPaga: 'destinatario' } as Comandos['crearDomicilio'])
    await expect(hacer(m, 'enviarNota', { domicilioId: ajeno, segundos: 5, audio: AUDIO })).rejects.toThrow('ya no está asignado')
    const vieja = await hacer(m, 'enviarNota', { segundos: 5, audio: AUDIO })
    await pg.query("update public.notas_voz set fecha = now() - interval '31 days' where id = $1", [vieja])
    expect((await s.leer(m)).notas).toEqual([])
    await hacer(m, 'enviarNota', { segundos: 5, audio: AUDIO })
    expect((await pg.query('select 1 from public.notas_voz where id = $1', [vieja])).rows).toHaveLength(0)
    const grande = `data:audio/mp4;base64,${'A'.repeat(400_000)}`
    expect(await oir(s.despacho, await hacer(m, 'enviarNota', { segundos: 60, audio: grande }))).toHaveLength(grande.length)
  })
})
