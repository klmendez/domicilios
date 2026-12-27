import { ArrowUp, ListOrdered } from 'lucide-react'
import { Link } from 'react-router-dom'
import { paradas, saldoDestinatario } from '../../dominio/consultas'
import { useCuenta } from '../../datos/sesion'
import { Mapa } from '../../mapa/Mapa'
import { useRutaParadas } from '../../mapa/servicios'
import { marcaMovil, type Marca } from '../../mapa/tipos'
import { BotonIcono, Nota, Vacio, claseBoton, useEscritorio } from '../../ui/base'
import { Cabecera } from '../../ui/cabecera'
import { hace, pesos } from '../../ui/formato'
import { ICONO } from '../../ui/iconos'
import { Fila, Paginas, Pantalla } from '../../ui/pantalla'
import { useGps } from './gps'
import { AvisoMarcha, ProximaParada, VERBO } from './piezas'

function useRuta() {
  const { db, usuario, ahora } = useCuenta()
  const { primero } = useGps()
  const m = db.moviles.find((x) => x.id === usuario.id)!
  const lista = paradas(db, usuario.id, primero)
  const { rutas, inmediato } = useRutaParadas(lista, m.ubicacion)
  const yo = marcaMovil(db, m, ahora)
  const marcas: Marca[] = [
    ...(yo ? [yo] : []),
    ...lista.map((p, i): Marca => ({ id: p.id, tipo: 'parada', numero: i + 1, siguiente: i === 0, lat: p.punto.lat, lng: p.punto.lng, rotulo: `${VERBO[p.tipo]} ${p.domicilio.codigo.replace('DOM-', '')}`, texto: `Parada ${i + 1}: ${VERBO[p.tipo].toLowerCase()} ${p.domicilio.codigo}` })),
  ]
  return { m, lista, rutas, inmediato, yo, marcas, ahora }
}

/** El mapa casi completo y abajo solo la próxima parada. */
export function Ruta() {
  const { m, lista, rutas, inmediato, yo, marcas, ahora } = useRuta()
  const { enMarcha, modo } = useGps()
  const escritorio = useEscritorio()
  const mapa = <Mapa etiqueta="Tu ruta" className="absolute! inset-0" marcas={marcas} rutas={rutas} seguible={m.id} encuadre={lista.map((p) => p.id).join()} />
  const panel = (
    <div className="grid gap-3">
      {enMarcha && <AvisoMarcha />}
      {lista[0] ? <ProximaParada p={lista[0]} /> : <Vacio icono={ICONO.recorridos} accion={<Link to="/disponibles" className={claseBoton()}>Ver servicios disponibles</Link>}>Sin paradas por ahora.</Vacio>}
      {inmediato === 'sin' && lista.length > 0 && <Nota tono="ambar">El recorrido no está disponible ahora. Las paradas sí están en su lugar.</Nota>}
      {yo?.estado === 'desactualizado' && <Nota tono="ambar">Tu última ubicación es de {hace(m.ubicacion!.capturada, ahora)}.{modo === 'apagado' && <> <Link to="/disponibilidad" className="font-semibold underline underline-offset-4">Compartir ubicación</Link></>}</Nota>}
    </div>
  )
  if (escritorio) return (
    <div className="flex h-full"><section className="plana flex w-[25rem] shrink-0 flex-col gap-4 border-r border-borde bg-white p-5"><Cabecera titulo="Ruta" />{panel}<ListaParadas /></section><div className="relative flex-1">{mapa}</div></div>
  )
  return (
    <Pantalla titulo="Ruta">
      <div className="relative -mx-4 -mt-3 min-h-44 grow basis-0">{mapa}{lista.length > 1 && <Link to="/ruta/paradas" className={`${claseBoton('secundario')} absolute! left-3 top-3 z-10 shadow-flota`}><ListOrdered size={18} aria-hidden />{lista.length} paradas</Link>}</div>
      {panel}
    </Pantalla>
  )
}

function ListaParadas() {
  const { db } = useCuenta()
  const { lista } = useRuta()
  const { setPrimero, enMarcha } = useGps()
  return (
    <Paginas items={lista} etiqueta="Paradas" icono={ICONO.recorridos} vacio="Sin paradas por ahora." llave={(p) => p.id}>
      {(p) => {
        const i = lista.indexOf(p)
        return (
          <div className="flex items-center gap-1">
            <Fila a={`/domicilio/${p.domicilio.id}`} antes={<span aria-hidden className={`grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold ${i ? 'bg-azul-claro text-azul' : 'bg-naranja text-noche'}`}>{i + 1}</span>}
              titulo={`${VERBO[p.tipo]} ${p.domicilio.codigo}`} detalle={p.punto.direccion} despues={p.tipo === 'entrega' && <span className="font-semibold tabular-nums">{pesos(saldoDestinatario(db, p.domicilio.id))}</span>} />
            {p.lista && p.domicilio.id !== lista[0].domicilio.id && <BotonIcono icono={ArrowUp} disabled={enMarcha} onClick={() => setPrimero(p.domicilio.id)} texto={`Ir primero a ${VERBO[p.tipo].toLowerCase()} ${p.domicilio.codigo}`} className="text-azul" />}
          </div>
        )
      }}
    </Paginas>
  )
}
export const Paradas = () => <Pantalla titulo="Orden de paradas" volver="/ruta"><p className="text-sm text-suave">Toca la flecha para atender una parada primero.</p><ListaParadas /></Pantalla>
