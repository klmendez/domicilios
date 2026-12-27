import { ChevronRight, Phone, Route, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ESTADOS_ACTIVOS_MOVIL, estadoMovil, impedimentoMovil, paradas, serviciosActivos, type EstadoMovil } from '../../dominio/consultas'
import type { EstadoDomicilio, Movil } from '../../dominio/tipos'
import { useCuenta } from '../../datos/sesion'
import { Mapa } from '../../mapa/Mapa'
import { useRutasServicios } from '../../mapa/servicios'
import { marcaMovil, type Marca } from '../../mapa/tipos'
import { DialogoAccion, type Accion } from '../../ui/acciones'
import { BotonIcono, Datos, EstadoDeMovil, Incrustado, Nota, Segmentos, Telefono, claseBoton } from '../../ui/base'
import { Cabecera } from '../../ui/cabecera'
import { Ficha, useMapaServicio } from '../../ui/Ficha'
import { diaLocal, hace, inicioDia } from '../../ui/formato'
import { ICONO } from '../../ui/iconos'
import { FilaServicio, Filtrar } from '../../ui/ListaDomicilios'
import { Paginas, Pantalla, Seccion } from '../../ui/pantalla'

// Primero lo que bloquea a una persona en la calle.
export const POR_ATENDER: EstadoDomicilio[] = ['novedad', 'solicitado', 'aceptado', 'rechazado', 'cotizado']
type Vista = 'atender' | 'curso' | 'moviles'
type Filtro = 'todos' | 'disponible' | 'servicio' | 'sin_senal'
const FILTROS: [Filtro, string][] = [['todos', 'Todos'], ['disponible', 'Disponibles'], ['servicio', 'En servicio'], ['sin_senal', 'Sin señal']]
type Seleccion = { tipo: 'domicilio'; id: string; accion?: Accion } | { tipo: 'movil'; id: string } | null

function useOperacion(filtro: Filtro) {
  const { db, ahora } = useCuenta()
  const orden: EstadoMovil[] = ['disponible', 'ocupado', 'sin_senal', 'desconectado']
  const flota = db.moviles.filter((m) => db.usuarios.find((u) => u.id === m.id)?.estado === 'aprobada').map((m) => ({ m, estado: estadoMovil(db, m, ahora), activos: serviciosActivos(db, m.id).length }))
  const pasa = (x: (typeof flota)[number], f: Filtro) => f === 'todos' || (f === 'servicio' ? x.activos > 0 : x.estado === f && (f !== 'disponible' || !x.activos))
  return {
    atender: db.domicilios.filter((d) => POR_ATENDER.includes(d.estado)).sort((a, b) => POR_ATENDER.indexOf(a.estado) - POR_ATENDER.indexOf(b.estado) || a.creado - b.creado),
    curso: db.domicilios.filter((d) => ESTADOS_ACTIVOS_MOVIL.includes(d.estado) && d.estado !== 'novedad'),
    moviles: flota.filter((x) => pasa(x, filtro)).sort((a, b) => orden.indexOf(a.estado) - orden.indexOf(b.estado)),
    cuantos: (f: Filtro) => flota.filter((x) => pasa(x, f)).length,
  }
}

/** Computador: solicitudes, mapa y detalle a la vez, sin salir de la pantalla. */
export function Operacion() {
  const { db, ahora } = useCuenta()
  const [vista, setVista] = useState<Vista>('atender')
  const [filtro, setFiltro] = useState<Filtro>('todos')
  const [sel, setSel] = useState<Seleccion>(null)
  const [verRutas, setVerRutas] = useState(false)
  const { atender, curso, moviles } = useOperacion(filtro)

  const domicilio = sel?.tipo === 'domicilio' ? db.domicilios.find((d) => d.id === sel.id) : undefined
  const movil = sel?.tipo === 'movil' ? db.moviles.find((m) => m.id === sel.id) : undefined
  const servicio = useMapaServicio(domicilio)
  const enRuta = movil ? serviciosActivos(db, movil.id) : verRutas && !domicilio ? curso : []
  const varias = useRutasServicios(enRuta.map((d) => ({ d, ubicacion: db.moviles.find((m) => db.asignaciones.some((a) => a.domicilioId === d.id && a.movilId === m.id && !a.cerrada))?.ubicacion })))

  const flota = moviles.map(({ m }) => marcaMovil(db, m, ahora)).filter((x): x is Marca => !!x)
  let marcas = flota
  if (domicilio) marcas = domicilio.estado === 'aceptado' ? [...servicio.marcas, ...flota.filter((x) => x.estado !== 'desconectado')] : servicio.marcas
  if (movil) marcas = [
    ...[marcaMovil(db, movil, ahora)].filter((x): x is Marca => !!x),
    ...paradas(db, movil.id).map((p, i): Marca => ({ id: p.id, tipo: 'parada', numero: i + 1, siguiente: i === 0, lat: p.punto.lat, lng: p.punto.lng, texto: `Parada ${i + 1}: ${p.tipo} de ${p.domicilio.codigo}` })),
  ]
  const elegir = (s: Seleccion) => setSel(s)

  const mapa = (
    <div className="relative h-full min-w-0 flex-1">
      <Mapa etiqueta="Mapa de la operación" className="h-full" marcas={marcas} rutas={domicilio ? servicio.rutas : varias.rutas} elegido={sel?.tipo === 'movil' ? sel.id : null}
        encuadre={`${sel?.id ?? ''}${filtro}${domicilio?.estado ?? ''}`} seguible={movil?.id}
        alElegir={(id) => { if (db.moviles.some((m) => m.id === id)) elegir({ tipo: 'movil', id }) }} />
      {!sel && curso.length > 0 && (
        <button type="button" aria-pressed={verRutas} onClick={() => setVerRutas(!verRutas)}
          className={`absolute left-3 z-10 flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-semibold shadow-flota transition-colors top-3 ${verRutas ? 'bg-azul text-white' : 'bg-white hover:bg-azul-claro'}`}><Route size={18} strokeWidth={1.9} aria-hidden />Recorridos</button>
      )}
    </div>
  )
  const lista: ReactNode = vista === 'moviles' ? (
    <>
      <div className="flex flex-wrap gap-2 px-4 pb-3" role="group" aria-label="Filtrar móviles">
        {FILTROS.map(([v, t]) => <button key={v} type="button" aria-pressed={filtro === v} onClick={() => setFiltro(v)} className={`min-h-8 rounded-full border px-3 text-sm font-medium transition-colors ${filtro === v ? 'border-azul bg-azul-claro text-azul' : 'border-borde bg-white hover:border-control'}`}>{t}</button>)}
      </div>
      <Paginas items={moviles} alto={4} clave={filtro} etiqueta="Móviles" icono={ICONO.moviles} vacio="Ningún móvil con ese filtro." llave={(x) => x.m.id}>{(x) => <FilaMovil {...x} elegido={sel?.id === x.m.id} alElegir={() => elegir({ tipo: 'movil', id: x.m.id })} />}</Paginas>
    </>
  ) : (
    <Paginas items={vista === 'atender' ? atender : curso} alto={5.25} clave={vista} etiqueta={vista === 'atender' ? 'Por atender' : 'En curso'} icono={ICONO.solicitudes} vacio={vista === 'atender' ? 'Nada por atender. Las solicitudes nuevas aparecen aquí.' : 'Ningún móvil tiene servicios en curso.'} llave={(d) => d.id}>
      {(d) => <FilaServicio d={d} elegido={sel?.id === d.id} alElegir={(accion) => elegir({ tipo: 'domicilio', id: d.id, accion })} />}
    </Paginas>
  )
  const cerrar = () => setSel(null)
  return (
    <div className="flex h-full">
      <Cabecera titulo="Inicio" />
      <section aria-label="Servicios y móviles" className={`flex w-[22.5rem] shrink-0 flex-col border-r border-borde bg-white ${sel ? 'max-xl:hidden' : ''}`}>
        <div className="px-4 py-3">
          <Segmentos etiqueta="Qué ver" valor={vista} alCambiar={setVista} opciones={[{ v: 'atender', t: 'Por atender', n: atender.length }, { v: 'curso', t: 'En curso', n: curso.length }, { v: 'moviles', t: 'Móviles' }]} /></div>
        <div className="flex min-h-0 flex-1 flex-col plana overflow-y-auto border-t border-borde [&_nav]:px-4">{lista}</div>
      </section>
      {mapa}
      {sel && (domicilio || movil) && (
        <aside aria-label="Detalle" className="plana w-[24rem] shrink-0 animate-panel overflow-y-auto border-borde bg-white max-xl:order-first max-xl:w-[22.5rem] max-xl:border-r xl:border-l">
          <Incrustado value={true}>
            {domicilio && <Ficha key={`${domicilio.id}${sel.tipo === 'domicilio' ? sel.accion : ''}`} d={domicilio} accionInicial={sel.tipo === 'domicilio' ? sel.accion : null} alCerrar={cerrar} />}
            {movil && <FichaMovil m={movil} alCerrar={cerrar} alAbrir={(id) => elegir({ tipo: 'domicilio', id })} />}
          </Incrustado>
        </aside>
      )}
    </div>
  )
}

export function FilaMovil({ m, estado, activos, elegido, alElegir }: { m: Movil; estado: EstadoMovil; activos: number; elegido?: boolean; alElegir: () => void }) {
  const { db, ahora } = useCuenta()
  return (
    <button type="button" aria-pressed={!!elegido} onClick={alElegir} className={`flex w-full items-center justify-between gap-3 px-4 text-left transition-colors focus-visible:-outline-offset-2 ${elegido ? 'bg-azul-claro' : 'hover:bg-fondo'}`}>
      <span className="min-w-0"><span className="font-semibold">Móvil {m.codigo}</span><span className="block truncate text-sm text-suave">{activos} de {db.configuracion.limitePorMovil} servicios · {m.ubicacion ? hace(m.ubicacion.capturada, ahora) : 'sin ubicación'}</span></span>
      <EstadoDeMovil de={estado} activos={activos} />
    </button>
  )
}

/** Celular: cómo va el día y qué espera una respuesta. */
export function InicioCentral() {
  const { db, ahora } = useCuenta()
  const { atender, curso, cuantos } = useOperacion('todos')
  const [abierta, setAbierta] = useState<{ id: string; accion: Accion } | null>(null)
  const navegar = useNavigate()
  const elegido = abierta && db.domicilios.find((d) => d.id === abierta.id)
  const hoy = inicioDia(diaLocal(ahora))
  const cifras: [string, number, string][] = [
    ['Por atender', atender.length, '/solicitudes'], ['En curso', curso.length, '/solicitudes?ver=asignado'],
    ['Listos hoy', db.domicilios.filter((d) => d.estado === 'entregado' && (d.cerrado ?? 0) >= hoy).length, '/solicitudes?ver=entregado'], ['Libres', cuantos('disponible'), '/mapa'],
  ]
  return (
    <Pantalla titulo="Inicio">
      <div className="grid grid-cols-4 divide-x divide-borde overflow-hidden rounded-lg border border-borde bg-white">
        {cifras.map(([t, n, a]) => <Link key={t} to={a} className="grid min-h-18 content-center justify-items-center gap-0.5 px-1 text-center active:bg-azul-claro"><span className={`importe text-2xl leading-7 ${t === 'Por atender' && n ? 'text-naranja-texto' : n ? 'text-azul' : 'text-suave'}`}>{n}</span><span className="text-xs leading-4 text-suave">{t}</span></Link>)}
      </div>
      <Seccion titulo="Por atender" n={atender.length} a="/solicitudes" enlace="Ver todas" />
      <div className="-mt-2 flex grow flex-col">
        <Paginas items={atender} alto={5.25} minimo={1} etiqueta="Por atender" icono={ICONO.solicitudes} vacio="Nada por atender. Las solicitudes nuevas aparecen aquí." llave={(d) => d.id}>{(d) => <FilaServicio d={d} alElegir={(accion) => (accion ? setAbierta({ id: d.id, accion }) : navegar(`/domicilio/${d.id}`))} />}</Paginas>
      </div>
      {abierta && elegido && <DialogoAccion accion={abierta.accion} d={elegido} alCerrar={() => setAbierta(null)} />}
    </Pantalla>
  )
}

/** Celular: la flota en el mapa. Al tocar un móvil, su resumen sube desde abajo. */
export function MapaCentral() {
  const { db, ahora } = useCuenta()
  const [filtro, setFiltro] = useState<Filtro>('todos')
  const [id, setId] = useState<string | null>(null)
  const { moviles, cuantos } = useOperacion(filtro)
  const x = moviles.find((y) => y.m.id === id)
  const servicios = x ? serviciosActivos(db, x.m.id) : []
  const { rutas } = useRutasServicios(servicios.map((d) => ({ d, ubicacion: x?.m.ubicacion })))
  const marcas = x ? [marcaMovil(db, x.m, ahora), ...paradas(db, x.m.id).map((p, i): Marca => ({ id: p.id, tipo: 'parada', numero: i + 1, siguiente: i === 0, lat: p.punto.lat, lng: p.punto.lng, texto: `Parada ${i + 1}: ${p.tipo} de ${p.domicilio.codigo}` }))] : moviles.map(({ m }) => marcaMovil(db, m, ahora))
  return (
    <Pantalla titulo="Mapa">
      <div className="relative -mx-4 -my-3 min-h-60 grow">
        <div className="absolute left-3 top-3 z-10 rounded-md shadow-flota"><Filtrar etiqueta="Filtrar móviles" className="w-36" valor={filtro} alCambiar={(f) => { setFiltro(f); setId(null) }} opciones={FILTROS.map(([v, t]): [string, string] => [v, `${t} (${cuantos(v)})`]) as [Filtro, string][]} /></div>
        <Mapa creditosArriba etiqueta="Móviles en el mapa" className="absolute! inset-0" marcas={marcas.filter((y): y is Marca => !!y)} rutas={rutas} elegido={id} seguible={x?.m.id} encuadre={`${filtro}${id ?? ''}`} margen={{ bottom: x ? 150 : 0 }} alElegir={(v) => { if (db.moviles.some((m) => m.id === v)) setId(v === id ? null : v) }} />
        {x && (
          <section aria-label={`Móvil ${x.m.codigo}`} className="absolute inset-x-3 bottom-8 z-10 animate-hoja rounded-lg bg-white p-3 shadow-flota">
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1"><p className="flex items-center gap-2 font-bold">Móvil {x.m.codigo}<EstadoDeMovil de={x.estado} activos={x.activos} /></p>
                <p className={`truncate text-sm ${x.estado === 'sin_senal' ? 'font-medium text-ambar-texto' : 'text-suave'}`}>{x.m.ubicacion ? `${hace(x.m.ubicacion.capturada, ahora)} · ±${Math.round(x.m.ubicacion.precision)} m` : 'Sin ubicación'} · {x.activos} de {db.configuracion.limitePorMovil} servicios</p></div>
              <BotonIcono icono={X} texto="Cerrar" onClick={() => setId(null)} />
            </div>
            <div className="mt-2 flex gap-2 *:flex-1"><a href={`tel:${db.usuarios.find((u) => u.id === x.m.id)!.telefono.replace(/\s/g, '')}`} className={claseBoton('secundario')}><Phone size={17} aria-hidden />Llamar</a><Link to={`/moviles/${x.m.id}`} className={claseBoton('accion')}>Ver móvil<ChevronRight size={17} aria-hidden /></Link></div>
          </section>
        )}
      </div>
    </Pantalla>
  )
}

function FichaMovil({ m, alCerrar, alAbrir }: { m: Movil; alCerrar: () => void; alAbrir: (id: string) => void }) {
  const { db, ahora } = useCuenta()
  const u = db.usuarios.find((x) => x.id === m.id)!
  const estado = estadoMovil(db, m, ahora)
  const impedimento = impedimentoMovil(db, m, ahora)
  const servicios = serviciosActivos(db, m.id)
  const p = m.ubicacion
  return (
    <article className="plana animate-vista pb-6">
      <header className="flex items-start justify-between gap-3 px-4 py-3">
        <div><h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold">Móvil {m.codigo}<EstadoDeMovil de={estado} activos={servicios.length} /></h2><p className="text-sm text-suave">{u.nombre} · placa {m.placa}</p></div>
        <BotonIcono icono={X} texto="Cerrar el detalle" onClick={alCerrar} className="-mr-2" />
      </header>
      <div className="grid gap-4 px-4 text-sm">
        {estado === 'sin_senal' && <Nota tono="ambar">El mapa muestra la última posición recibida, no dónde está ahora.</Nota>}
        {impedimento && estado !== 'desconectado' && <Nota tono="ambar">No puede recibir servicios: {impedimento.toLowerCase()}.</Nota>}
        <Datos filas={[
          ['Teléfono', <Telefono n={u.telefono} />],
          ['Ubicación', p ? `${hace(p.capturada, ahora)}${p.simulada ? ' (simulada)' : ''}` : 'No la comparte'],
          ...(p ? [['Precisión', `${Math.round(p.precision)} metros`] as [string, string]] : []),
          ['Ocupación', `${servicios.length} de ${db.configuracion.limitePorMovil} servicios`],
        ]} />
      </div>
      <h3 className="px-4 pb-2 pt-5 text-sm font-semibold">Servicios asignados</h3>
      {servicios.length ? <ul className="lista filas">{servicios.map((d) => <li key={d.id} className="grid min-h-20"><FilaServicio d={d} alElegir={() => alAbrir(d.id)} /></li>)}</ul> : <p className="px-4 text-sm text-suave">Ninguno por ahora.</p>}
    </article>
  )
}
