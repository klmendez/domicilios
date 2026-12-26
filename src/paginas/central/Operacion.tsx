import { Route, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { ESTADOS_ACTIVOS_MOVIL, estadoMovil, impedimentoMovil, paradas, serviciosActivos, type EstadoMovil } from '../../dominio/consultas'
import type { EstadoDomicilio, Movil } from '../../dominio/tipos'
import { useCuenta } from '../../datos/sesion'
import { Mapa } from '../../mapa/Mapa'
import { useRutasServicios } from '../../mapa/servicios'
import { marcaMovil, type Marca } from '../../mapa/tipos'
import type { Accion } from '../../ui/acciones'
import { BotonIcono, Datos, EstadoDeMovil, Incrustado, Nota, Segmentos, Telefono, Vacio, useEscritorio } from '../../ui/base'
import { Ficha, useMapaServicio } from '../../ui/Ficha'
import { hace } from '../../ui/formato'
import { Hoja, type Nivel } from '../../ui/Hoja'
import { ICONO } from '../../ui/iconos'
import { FilaServicio } from '../../ui/ListaDomicilios'

// Primero lo que bloquea a una persona en la calle.
export const POR_ATENDER: EstadoDomicilio[] = ['novedad', 'solicitado', 'aceptado', 'rechazado', 'cotizado']
type Vista = 'atender' | 'curso' | 'moviles'
type Filtro = 'todos' | 'disponible' | 'servicio' | 'sin_senal'
type Seleccion = { tipo: 'domicilio'; id: string; accion?: Accion } | { tipo: 'movil'; id: string } | null

export function Operacion() {
  const { db, ahora } = useCuenta()
  const escritorio = useEscritorio()
  const [vista, setVista] = useState<Vista>('atender')
  const [filtro, setFiltro] = useState<Filtro>('todos')
  const [sel, setSel] = useState<Seleccion>(null)
  const [verRutas, setVerRutas] = useState(false)
  const [nivel, setNivel] = useState<Nivel>('medio')
  const [altura, setAltura] = useState(0)

  const atender = db.domicilios.filter((d) => POR_ATENDER.includes(d.estado)).sort((a, b) => POR_ATENDER.indexOf(a.estado) - POR_ATENDER.indexOf(b.estado) || a.creado - b.creado)
  const curso = db.domicilios.filter((d) => ESTADOS_ACTIVOS_MOVIL.includes(d.estado) && d.estado !== 'novedad')
  const orden: EstadoMovil[] = ['disponible', 'ocupado', 'sin_senal', 'desconectado']
  const moviles = db.moviles
    .filter((m) => db.usuarios.find((u) => u.id === m.id)?.estado === 'aprobada')
    .map((m) => ({ m, estado: estadoMovil(db, m, ahora), activos: serviciosActivos(db, m.id).length }))
    .filter((x) => filtro === 'todos' || (filtro === 'servicio' ? x.activos > 0 : x.estado === filtro && (filtro !== 'disponible' || !x.activos)))
    .sort((a, b) => orden.indexOf(a.estado) - orden.indexOf(b.estado))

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
  const elegir = (s: Seleccion) => { setSel(s); setNivel(s?.tipo === 'domicilio' && s.accion ? 'alto' : 'medio') }

  const mapa = (
    <div className="relative h-full min-w-0 flex-1">
      <Mapa etiqueta="Mapa de la operación" className="h-full" marcas={marcas} rutas={domicilio ? servicio.rutas : varias.rutas} elegido={sel?.tipo === 'movil' ? sel.id : null} creditosArriba={!escritorio}
        encuadre={`${sel?.id ?? ''}${filtro}${domicilio?.estado ?? ''}`} margen={escritorio ? {} : { bottom: altura }} seguible={movil?.id}
        alElegir={(id) => { if (db.moviles.some((m) => m.id === id)) elegir({ tipo: 'movil', id }) }} />
      {!sel && curso.length > 0 && (
        <button type="button" aria-pressed={verRutas} onClick={() => setVerRutas(!verRutas)}
          className={`absolute left-3 z-10 flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-semibold shadow-flota transition-colors max-lg:top-14 lg:top-3 lg:min-h-10 ${verRutas ? 'bg-azul text-white' : 'bg-white hover:bg-azul-claro'}`}><Route size={18} strokeWidth={1.9} aria-hidden />Recorridos</button>
      )}
    </div>
  )
  const segmentos = <Segmentos etiqueta="Qué ver" valor={vista} alCambiar={(v) => { setVista(v); if (nivel === 'bajo') setNivel('medio') }}
    opciones={[{ v: 'atender', t: 'Por atender', n: atender.length }, { v: 'curso', t: 'En curso', n: curso.length }, { v: 'moviles', t: 'Móviles' }]} />
  const lista: ReactNode = vista === 'moviles' ? (
    <>
      <div className="flex gap-2 overflow-x-auto px-4 pb-3 pt-1 lg:flex-wrap" role="group" aria-label="Filtrar móviles">
        {([['todos', 'Todos'], ['disponible', 'Disponibles'], ['servicio', 'En servicio'], ['sin_senal', 'Sin señal']] as [Filtro, string][]).map(([v, t]) => (
          <button key={v} type="button" aria-pressed={filtro === v} onClick={() => setFiltro(v)} className={`min-h-11 shrink-0 rounded-full border px-3 text-sm font-medium transition-colors lg:min-h-8 ${filtro === v ? 'border-azul bg-azul-claro text-azul' : 'border-borde bg-white hover:border-control'}`}>{t}</button>
        ))}
      </div>
      {!moviles.length && <Vacio icono={ICONO.moviles}>Ningún móvil con ese filtro.</Vacio>}
      <ul className="border-t border-borde">
        {moviles.map(({ m, estado, activos }) => (
          <li key={m.id}>
            <button type="button" aria-pressed={sel?.id === m.id} onClick={() => elegir({ tipo: 'movil', id: m.id })} className={`flex w-full items-center justify-between gap-3 border-b border-borde px-4 py-3 text-left transition-colors focus-visible:-outline-offset-2 ${sel?.id === m.id ? 'bg-azul-claro' : 'hover:bg-fondo'}`}>
              <span className="min-w-0"><span className="font-semibold">Móvil {m.codigo}</span><span className="block truncate text-sm text-suave">{activos} de {db.configuracion.limitePorMovil} servicios · {m.ubicacion ? hace(m.ubicacion.capturada, ahora) : 'sin ubicación'}</span></span>
              <EstadoDeMovil de={estado} activos={activos} />
            </button>
          </li>
        ))}
      </ul>
    </>
  ) : (vista === 'atender' ? atender : curso).length ? (
    <ul className="border-t border-borde">{(vista === 'atender' ? atender : curso).map((d) => <FilaServicio key={d.id} d={d} elegido={sel?.id === d.id} alElegir={(accion) => elegir({ tipo: 'domicilio', id: d.id, accion })} />)}</ul>
  ) : <Vacio icono={ICONO.solicitudes}>{vista === 'atender' ? 'Nada por atender. Las solicitudes nuevas aparecen aquí.' : 'Ningún móvil tiene servicios en curso.'}</Vacio>

  const cerrar = () => { setSel(null); setNivel('medio') }
  const panel = sel && (
    <Incrustado value={true}>
      {domicilio && <Ficha key={`${domicilio.id}${sel.tipo === 'domicilio' ? sel.accion : ''}`} d={domicilio} accionInicial={sel.tipo === 'domicilio' ? sel.accion : null} alCerrar={cerrar} />}
      {movil && <FichaMovil m={movil} alCerrar={cerrar} alAbrir={(id) => elegir({ tipo: 'domicilio', id })} />}
    </Incrustado>
  )

  if (escritorio)
    return (
      <div className="flex h-full">
        <section aria-label="Servicios y móviles" className={`flex w-[22.5rem] shrink-0 flex-col border-r border-borde bg-white ${sel ? 'max-xl:hidden' : ''}`}>
          <div className="px-4 pb-3 pt-5"><h1 className="mb-3 text-[1.75rem] font-semibold leading-9">Operación</h1>{segmentos}</div>
          <div className="min-h-0 flex-1 overflow-y-auto">{lista}</div>
        </section>
        {mapa}
        {panel && <aside aria-label="Detalle" className="w-[24rem] shrink-0 animate-panel overflow-y-auto border-borde bg-white max-xl:order-first max-xl:w-[22.5rem] max-xl:border-r xl:border-l">{panel}</aside>}
      </div>
    )
  return (
    <div className="relative h-full">
      <h1 className="sr-only">Operación</h1>
      {mapa}
      <Hoja etiqueta={sel ? 'Detalle' : 'Servicios y móviles'} nivel={nivel} setNivel={setNivel} alAltura={setAltura} cabecera={!sel && <div className="px-4 pb-3">{segmentos}</div>}>{panel ?? lista}</Hoja>
    </div>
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
    <article className="animate-vista pb-6">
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
      {servicios.length ? <ul className="border-t border-borde">{servicios.map((d) => <FilaServicio key={d.id} d={d} alElegir={() => alAbrir(d.id)} />)}</ul> : <p className="px-4 text-sm text-suave">Ninguno por ahora.</p>}
    </article>
  )
}
