import { ArrowUp, ListOrdered, Satellite } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { porSitio, ubicacionVigente } from '../../dominio/consultas'
import { mismoSitio } from '../../dominio/recorrido'
import { useCuenta } from '../../datos/sesion'
import { Mapa } from '../../mapa/Mapa'
import { marcasSitios, useRutaParadas } from '../../mapa/servicios'
import { type Marca } from '../../mapa/tipos'
import { BotonIcono, Nota, Vacio, claseBoton, useEscritorio } from '../../ui/base'
import { Cabecera } from '../../ui/cabecera'
import { hace, pesos } from '../../ui/formato'
import { ICONO } from '../../ui/iconos'
import { Paginas, Pantalla } from '../../ui/pantalla'
import { useGps } from './gps'
import { AvisoMarcha, ProximaParada, Tareas, VERBO, cobroDe } from './piezas'

function useRuta() {
  const { db, usuario, ahora } = useCuenta()
  const { lista } = useGps()
  const sitios = porSitio(lista)
  const m = db.moviles.find((x) => x.id === usuario.id)!
  const vigente = ubicacionVigente(m.ubicacion, ahora)
  const u = vigente ? m.ubicacion : undefined
  const { rutas, inmediato } = useRutaParadas(sitios.map((s) => s[0]), u)
  const yo: Marca | null = u ? { id: m.id, tipo: 'yo', lat: u.lat, lng: u.lng, rumbo: u.rumbo, texto: u.simulada ? 'Mi ubicación simulada' : 'Mi ubicación', rotulo: u.simulada ? 'Ubicación simulada' : 'Mi ubicación', capturada: u.capturada } : null
  const completadas: Marca[] = lista.filter((p) => p.tipo === 'entrega' && p.domicilio.estado === 'recogido' && !sitios.some((s) => mismoSitio(s[0].punto, p.domicilio.recogida))).map((p) => ({ id: `${p.id}-completada`, tipo: 'parada', completada: true, lat: p.domicilio.recogida.lat, lng: p.domicilio.recogida.lng, texto: `Recogida completada ${p.domicilio.codigo}`, rotulo: `Recogida completada ${p.domicilio.codigo}` }))
  const marcas: Marca[] = [...completadas, ...(yo ? [yo] : []), ...marcasSitios(sitios, {}, true)]
  return { m, sitios, rutas, inmediato, yo, marcas, ahora }
}

/** El mapa casi completo y abajo solo la próxima parada. */
export function Ruta() {
  const { m, sitios, rutas, inmediato, yo, marcas, ahora } = useRuta()
  const { enMarcha, permitido, actualizar, error } = useGps()
  const [elegido, setElegido] = useState<string | null>(null)
  const escritorio = useEscritorio()
  const aviso = !yo || !!error
  const mapa = <Mapa etiqueta="Tu ruta" className="absolute! inset-0" marcas={marcas} rutas={rutas} seguible={m.id} encuadre={sitios.flat().map((p) => p.id).join() + !!yo} navegacion elegido={elegido} alElegir={(id) => setElegido((actual) => actual === id ? null : id)} alUbicar={actualizar} margen={{ top: aviso ? 80 : 0 }} />
  const estadoGps = aviso && <div role="status" className="absolute left-3 right-17 top-3 z-10 flex items-center gap-2 rounded-xl border border-ambar/20 bg-white px-3 py-2 shadow-flota"><Satellite size={19} className="shrink-0 text-ambar-texto" /><div className="min-w-0 flex-1"><p className="text-xs font-bold text-ambar-texto">{error ? 'GPS sin señal o permiso' : m.ubicacion ? 'Ubicación desactualizada' : 'Buscando ubicación'}</p><p className="text-xs text-suave">{m.ubicacion ? `Último registro ${hace(m.ubicacion.capturada, ahora)}` : 'Esperando señal GPS'}</p>{permitido ? <button onClick={actualizar} className="min-h-8 text-xs font-semibold text-azul">Actualizar ubicación</button> : <Link to="/disponibilidad" className="inline-flex min-h-8 items-center text-xs font-semibold text-azul">Activar disponibilidad</Link>}</div></div>
  const panel = (
    <div className="grid gap-3">
      {enMarcha && <AvisoMarcha />}
      {sitios[0] ? <ProximaParada sitio={sitios[0]} total={sitios.length} /> : <Vacio icono={ICONO.recorridos} accion={<Link to="/disponibles" className={claseBoton()}>Ver servicios disponibles</Link>}>Sin paradas por ahora.</Vacio>}
      {inmediato === 'sin' && sitios.length > 0 && <Nota tono="ambar">El recorrido no está disponible ahora. Las paradas sí están en su lugar.</Nota>}
    </div>
  )
  if (escritorio) return (
    <div className="flex h-full"><section className="plana flex w-[25rem] shrink-0 flex-col gap-4 border-r border-borde bg-white p-5"><Cabecera titulo="Ruta" />{panel}<ListaParadas /></section><div className="relative flex-1">{mapa}{estadoGps}</div></div>
  )
  return (
    <div className="flex h-full min-h-0 flex-col bg-[#e0e7e3]">
      <Cabecera titulo="Ruta" />
      <div className="relative min-h-0 flex-1">{mapa}{estadoGps}</div>
      <section className="relative z-10 -mt-3 max-h-[66%] shrink-0 overflow-auto rounded-t-[24px] bg-white px-5 pb-4 pt-3 shadow-hoja">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-control/50" />
        {panel}
        {sitios.length > 1 && <Link to="/ruta/paradas" className="mt-2 flex min-h-9 items-center justify-center gap-2 text-sm font-semibold text-azul"><ListOrdered size={17} />Ver orden de paradas</Link>}
      </section>
    </div>
  )
}

function ListaParadas() {
  const { db } = useCuenta()
  const { lista, setPrimero, enMarcha } = useGps()
  const sitios = porSitio(lista)
  return (
    <Paginas items={sitios} alto={5} etiqueta="Paradas" icono={ICONO.recorridos} vacio="Sin paradas por ahora." llave={(s) => s[0].id}>
      {(s) => {
        const i = sitios.indexOf(s)
        const cobro = s.reduce((t, p) => t + cobroDe(db, p), 0)
        // Solo se adelanta lo que ya se puede hacer: no se entrega lo que falta recoger.
        const adelantar = i > 0 && s.find((p) => p.lista)
        return (
          <div className="flex items-center gap-2">
            <Link to={`/domicilio/${s[0].domicilio.id}`} className="flex min-w-0 flex-1 items-center gap-3 self-stretch focus-visible:-outline-offset-2">
              <span aria-hidden className={`grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold ${i ? 'bg-azul-claro text-azul' : 'bg-naranja text-noche'}`}>{i + 1}</span>
              <span className="grid min-w-0 flex-1 gap-1"><Tareas sitio={s} /><span className="truncate text-sm text-suave">{s[0].punto.direccion}</span></span>
              {cobro > 0 && <span className="shrink-0 text-right"><span className="block font-semibold tabular-nums">{pesos(cobro)}</span><span className="block text-xs text-suave">cobras</span></span>}
            </Link>
            {adelantar && <BotonIcono icono={ArrowUp} disabled={enMarcha} onClick={() => setPrimero(adelantar.id)} texto={`Ir primero a ${VERBO[adelantar.tipo].toLowerCase()} ${adelantar.domicilio.codigo}`} className="-mr-2 text-azul" />}
          </div>
        )
      }}
    </Paginas>
  )
}
export const Paradas = () => <Pantalla titulo="Orden de paradas" volver="/ruta"><p className="text-sm text-suave">Es el orden más corto. Toca la flecha para atender una primero.</p><ListaParadas /></Pantalla>
