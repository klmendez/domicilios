import { ArrowUp, ListOrdered } from 'lucide-react'
import { Link } from 'react-router-dom'
import { porSitio, saldoDestinatario } from '../../dominio/consultas'
import { useCuenta } from '../../datos/sesion'
import { Mapa } from '../../mapa/Mapa'
import { marcasSitios, useRutaParadas } from '../../mapa/servicios'
import { marcaMovil, type Marca } from '../../mapa/tipos'
import { BotonIcono, Nota, Vacio, claseBoton, useEscritorio } from '../../ui/base'
import { Cabecera } from '../../ui/cabecera'
import { hace, pesos } from '../../ui/formato'
import { ICONO } from '../../ui/iconos'
import { Paginas, Pantalla } from '../../ui/pantalla'
import { useGps } from './gps'
import { coloresPedidos } from '../../ui/pedido'
import { AvisoMarcha, ProximaParada, Tareas, VERBO } from './piezas'

function useRuta() {
  const { db, usuario, ahora } = useCuenta()
  const { lista } = useGps()
  const sitios = porSitio(lista)
  const m = db.moviles.find((x) => x.id === usuario.id)!
  const { rutas, inmediato } = useRutaParadas(sitios.map((s) => s[0]), m.ubicacion)
  const yo = marcaMovil(db, m, ahora)
  const marcas: Marca[] = [...(yo ? [yo] : []), ...marcasSitios(sitios, coloresPedidos(db, usuario.id))]
  return { m, sitios, rutas, inmediato, yo, marcas, ahora }
}

/** El mapa casi completo y abajo solo la próxima parada. */
export function Ruta() {
  const { m, sitios, rutas, inmediato, yo, marcas, ahora } = useRuta()
  const { enMarcha, modo } = useGps()
  const escritorio = useEscritorio()
  const mapa = <Mapa etiqueta="Tu ruta" className="absolute! inset-0" marcas={marcas} rutas={rutas} seguible={m.id} encuadre={sitios.flat().map((p) => p.id).join()} />
  const panel = (
    <div className="grid gap-3">
      {enMarcha && <AvisoMarcha />}
      {sitios[0] ? <ProximaParada sitio={sitios[0]} /> : <Vacio icono={ICONO.recorridos} accion={<Link to="/disponibles" className={claseBoton()}>Ver servicios disponibles</Link>}>Sin paradas por ahora.</Vacio>}
      {inmediato === 'sin' && sitios.length > 0 && <Nota tono="ambar">El recorrido no está disponible ahora. Las paradas sí están en su lugar.</Nota>}
      {yo?.estado === 'desactualizado' && <Nota tono="ambar">Tu última ubicación es de {hace(m.ubicacion!.capturada, ahora)}.{modo === 'apagado' && <> <Link to="/disponibilidad" className="font-semibold underline underline-offset-4">Compartir ubicación</Link></>}</Nota>}
    </div>
  )
  if (escritorio) return (
    <div className="flex h-full"><section className="plana flex w-[25rem] shrink-0 flex-col gap-4 border-r border-borde bg-white p-5"><Cabecera titulo="Ruta" />{panel}<ListaParadas /></section><div className="relative flex-1">{mapa}</div></div>
  )
  return (
    <Pantalla titulo="Ruta">
      <div className="relative -mx-4 -mt-3 min-h-44 grow basis-0">{mapa}{sitios.length > 1 && <Link to="/ruta/paradas" className={`${claseBoton('secundario')} absolute! left-3 top-3 z-10 shadow-flota`}><ListOrdered size={18} aria-hidden />{sitios.length} paradas</Link>}</div>
      {panel}
    </Pantalla>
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
        const cobro = s.filter((p) => p.tipo === 'entrega').reduce((t, p) => t + saldoDestinatario(db, p.domicilio.id), 0)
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
